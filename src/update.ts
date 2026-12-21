// Making sure updates reach people.
//
// Neither npm nor Claude Code tells anyone a new Penny is out: a global npm
// install stays where it was, and Claude Code doesn't refresh third-party
// plugin marketplaces by itself. So Penny checks npm at most once a day, in a
// detached process that never slows a command or the status line, and says so
// in one short line. `penny update` then updates whatever is installed.
//
// The check sends nothing about you: it's a plain GET for the package's
// public version. PENNY_NO_UPDATE_CHECK=1 (or NO_UPDATE_NOTIFIER) turns it off.

import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { PENNY_DIR } from "./config/paths.js";
import { PENNY_VERSION } from "./version.js";

const CACHE = () => path.join(PENNY_DIR, "update.json");
const DAY_MS = 24 * 3600_000;
const REGISTRY = "https://registry.npmjs.org/penny-code/latest";

interface Cache {
  checkedAt: number;
  latest?: string;
}

/** a > b for plain x.y.z versions; anything else (pre-releases) never counts as newer. */
export function newer(a: string, b: string): boolean {
  const pa = /^(\d+)\.(\d+)\.(\d+)$/.exec(a);
  const pb = /^(\d+)\.(\d+)\.(\d+)/.exec(b);
  if (!pa || !pb) return false;
  for (let i = 1; i <= 3; i++) {
    if (Number(pa[i]) !== Number(pb[i])) return Number(pa[i]) > Number(pb[i]);
  }
  return false;
}

const disabled = () => Boolean(process.env.PENNY_NO_UPDATE_CHECK || process.env.NO_UPDATE_NOTIFIER || process.env.CI || process.env.VITEST);

function readCache(): Cache | undefined {
  try {
    const c = JSON.parse(fs.readFileSync(CACHE(), "utf8"));
    return typeof c?.checkedAt === "number" ? c : undefined;
  } catch {
    return undefined;
  }
}

/** The newer version npm has, from the last check; starts a fresh check in the background when it's a day old. Never throws. */
export function availableUpdate(): string | undefined {
  if (disabled()) return undefined;
  try {
    const c = readCache();
    if (!c || Date.now() - c.checkedAt > DAY_MS) refreshInBackground();
    return c?.latest && newer(c.latest, PENNY_VERSION) ? c.latest : undefined;
  } catch {
    return undefined;
  }
}

function refreshInBackground(): void {
  // mark the attempt first, so a slow network doesn't start one per status refresh
  const prev = readCache();
  fs.mkdirSync(PENNY_DIR, { recursive: true });
  fs.writeFileSync(CACHE(), JSON.stringify({ checkedAt: Date.now(), latest: prev?.latest }));
  const script = `
    fetch(${JSON.stringify(REGISTRY)}, { signal: AbortSignal.timeout(5000) })
      .then((r) => r.json())
      .then((j) => { if (typeof j.version === "string") require("fs").writeFileSync(${JSON.stringify(CACHE())}, JSON.stringify({ checkedAt: Date.now(), latest: j.version })); })
      .catch(() => {});`;
  const child = spawn(process.execPath, ["-e", script], { detached: true, stdio: "ignore" });
  child.unref();
}

/** One line for a command's output, or nothing. */
export function updateNotice(): string | undefined {
  const v = availableUpdate();
  return v ? `Penny ${v} is out (you have ${PENNY_VERSION}). Update: penny update` : undefined;
}

/** Where Penny is installed, so `penny update` updates the right things. */
export function installs(): { npmGlobal: boolean; plugin?: string } {
  let npmGlobal = false;
  try {
    // the running file lives under npm's global prefix when installed with -g
    const root = spawnSync("npm", ["root", "-g"], { encoding: "utf8", timeout: 10_000 }).stdout?.trim();
    npmGlobal = Boolean(root && fs.realpathSync(process.argv[1] ?? "").startsWith(fs.realpathSync(root)));
  } catch {
    // not npm, or no npm on PATH
  }
  let plugin: string | undefined;
  try {
    const dir = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), ".claude");
    const d = JSON.parse(fs.readFileSync(path.join(dir, "plugins", "installed_plugins.json"), "utf8"));
    plugin = d?.plugins?.["penny@penny"]?.[0]?.version;
  } catch {
    // no Claude Code plugin
  }
  return { npmGlobal, ...(plugin && { plugin }) };
}

/** `penny update`: update the npm package and the Claude Code plugin, whichever are installed. */
export function runUpdate(): number {
  const where = installs();
  let ok = true;
  const run = (cmd: string, args: string[]) => {
    console.log(`$ ${cmd} ${args.join(" ")}`);
    const r = spawnSync(cmd, args, { stdio: "inherit", timeout: 300_000 });
    if (r.status !== 0) ok = false;
    return r.status === 0;
  };
  if (where.npmGlobal) run("npm", ["install", "-g", "penny-code@latest"]);
  else console.log("Penny isn't a global npm install here (npx always fetches the version it needs).");
  if (where.plugin) {
    const claude = spawnSync("claude", ["--version"], { encoding: "utf8" }).status === 0;
    if (claude) {
      run("claude", ["plugin", "marketplace", "update", "penny"]) && run("claude", ["plugin", "update", "penny@penny"]);
      console.log("Restart Claude Code to load the new plugin.");
    } else {
      console.log(`\nThe Claude Code plugin is on ${where.plugin}. In Claude Code, run:`);
      console.log("  /plugin marketplace update penny");
      console.log("then update penny from /plugin, and restart Claude Code.");
    }
  }
  try {
    fs.rmSync(CACHE(), { force: true }); // check again next time
  } catch {
    // fine
  }
  return ok ? 0 : 1;
}
