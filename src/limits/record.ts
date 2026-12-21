// Recording plan-limit usage from Claude Code's status line.
//
// Claude Code doesn't write plan limits to disk; the only place they appear is
// the JSON its status line command receives (`rate_limits`, Pro/Max/Ultra
// only). Penny's status line already runs on every refresh, so it notes them
// here next to what the session has cost at API prices. Later, Penny learns
// from these pairs how much of your limit a dollar of usage takes, and shows
// estimates as "% of your 5-hour window" instead of dollars.
//
// Local only, one small line per change, never the prompt or any text.

import fs from "node:fs";
import path from "node:path";
import { PENNY_DIR } from "../config/paths.js";

export interface LimitWindow {
  /** 0–100, from Claude Code. */
  pct: number;
  /** Unix seconds when the window resets. */
  resetsAt: number;
}

export interface LimitSample {
  /** ms */
  ts: number;
  session: string;
  model: string;
  /** This session's cost so far at API prices: Penny's reading, and Claude Code's own. */
  sessionUsd: number;
  ccSessionUsd?: number;
  fiveHour?: LimitWindow;
  sevenDay?: LimitWindow;
}

export const LIMITS_FILE = () => path.join(PENNY_DIR, "limits.jsonl");
const LAST_FILE = () => path.join(PENNY_DIR, "limits-last.json");
/** Stop growing past this; a year of heavy use is far below it. */
const MAX_BYTES = 20 * 1024 * 1024;
/** Write at least this often while the session is active, even with no change. */
const HEARTBEAT_MS = 15 * 60_000;

function win(o: unknown): LimitWindow | undefined {
  const w = o as { used_percentage?: unknown; resets_at?: unknown } | undefined;
  if (typeof w?.used_percentage !== "number" || !Number.isFinite(w.used_percentage)) return undefined;
  return { pct: w.used_percentage, resetsAt: typeof w.resets_at === "number" ? w.resets_at : 0 };
}

/** The sample in a status line input, or undefined when it carries no limits (API-key users). */
export function limitSample(input: Record<string, any>, sessionUsd: number, now = Date.now()): LimitSample | undefined {
  const rl = input?.rate_limits;
  const fiveHour = win(rl?.five_hour);
  const sevenDay = win(rl?.seven_day);
  if (!fiveHour && !sevenDay) return undefined;
  const cc = input?.cost?.total_cost_usd;
  return {
    ts: now,
    session: String(input.session_id ?? input.transcript_path ?? ""),
    model: String(input.model?.id ?? ""),
    sessionUsd: Math.round(sessionUsd * 1e6) / 1e6,
    ...(typeof cc === "number" && { ccSessionUsd: Math.round(cc * 1e6) / 1e6 }),
    ...(fiveHour && { fiveHour }),
    ...(sevenDay && { sevenDay }),
  };
}

/** Worth a new line: a limit or the session's cost moved, or it's been a while. */
export function changed(prev: LimitSample | undefined, s: LimitSample): boolean {
  if (!prev || prev.session !== s.session) return true;
  if (prev.fiveHour?.pct !== s.fiveHour?.pct || prev.sevenDay?.pct !== s.sevenDay?.pct) return true;
  if (prev.fiveHour?.resetsAt !== s.fiveHour?.resetsAt) return true;
  if (Math.abs(prev.sessionUsd - s.sessionUsd) >= 0.01) return true;
  return s.ts - prev.ts >= HEARTBEAT_MS;
}

/** Append the sample if it says something new. Never throws. */
export function recordLimit(s: LimitSample | undefined): void {
  if (!s) return;
  try {
    let prev: LimitSample | undefined;
    try {
      prev = JSON.parse(fs.readFileSync(LAST_FILE(), "utf8"));
    } catch {
      // first sample
    }
    if (!changed(prev, s)) return;
    fs.mkdirSync(PENNY_DIR, { recursive: true });
    const size = fs.existsSync(LIMITS_FILE()) ? fs.statSync(LIMITS_FILE()).size : 0;
    if (size < MAX_BYTES) fs.appendFileSync(LIMITS_FILE(), JSON.stringify(s) + "\n");
    fs.writeFileSync(LAST_FILE(), JSON.stringify(s));
  } catch {
    // recording is a bonus; the status line must not fail over it
  }
}

/** Every recorded sample, oldest first; skips torn or foreign lines. */
export function readLimitSamples(file = LIMITS_FILE(), opts: { tailBytes?: number } = {}): LimitSample[] {
  let text = "";
  try {
    if (opts.tailBytes) {
      // the status line only needs the last few days; don't read a year of lines
      const fd = fs.openSync(file, "r");
      try {
        const size = fs.fstatSync(fd).size;
        const len = Math.min(size, opts.tailBytes);
        const buf = Buffer.alloc(len);
        fs.readSync(fd, buf, 0, len, size - len);
        text = buf.toString("utf8"); // a cut first line fails to parse and is skipped
      } finally {
        fs.closeSync(fd);
      }
    } else text = fs.readFileSync(file, "utf8");
  } catch {
    return [];
  }
  const out: LimitSample[] = [];
  for (const line of text.split("\n")) {
    if (!line) continue;
    try {
      const s = JSON.parse(line);
      if (typeof s?.ts === "number" && typeof s?.sessionUsd === "number") out.push(s);
    } catch {
      // torn line
    }
  }
  return out;
}
