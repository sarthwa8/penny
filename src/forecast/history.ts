// Reading Claude Code transcripts for the forecast: past turns (to learn from)
// and the live session's state (to forecast for). Local files only.

import fs from "node:fs";
import path from "node:path";
import { claudeDir } from "../agents/claude.js";
import { costUSD, resolveRate, usageFromApi } from "../cost/pricing.js";
import { PENNY_DIR } from "../config/paths.js";
import { buildTable, type ForecastTable, type SessionState, type Turn } from "./forecast.js";
import { wordFactor } from "./words.js";
import { buildHourTable, hourSamples, type HourSample, type SessionLog } from "./nextHour.js";

const DEFAULT_TTL_MIN = 60;

function promptText(content: unknown): string | undefined {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return undefined;
  if (content.some((b) => b?.type === "tool_result")) return undefined;
  const t = content
    .filter((b) => b?.type === "text")
    .map((b) => b.text ?? "")
    .join("\n");
  return t || undefined;
}
const isRealPrompt = (t: string) => t.trim().length > 0 && !t.trimStart().startsWith("<") && !t.startsWith("Caveat:");

type Rec = Record<string, any>;
function* records(text: string): Generator<Rec> {
  for (const line of text.split("\n")) {
    // cheap pre-filter; tolerant of spaced JSON ("type": "user") as well as Claude Code's compact form
    if (!line.includes('"assistant"') && !line.includes('"user"')) continue;
    try {
      yield JSON.parse(line);
    } catch {
      // torn last line while Claude Code is still writing
    }
  }
}

/** 60 if the call wrote to the 1-hour cache, 5 if to the 5-minute one, undefined if it wrote nothing. */
function ttlOf(u: Rec): number | undefined {
  const cc = u.cache_creation ?? {};
  if ((cc.ephemeral_1h_input_tokens ?? 0) > 0) return 60;
  if ((cc.ephemeral_5m_input_tokens ?? 0) > 0) return 5;
  if ((u.cache_creation_input_tokens ?? 0) > 0) return 5;
  return undefined;
}

/**
 * Split one session into turns: a real prompt plus everything until the next
 * one. Subagent spend is added to whichever turn was running when it happened.
 */
export function turnsFromSession(text: string, repo: string, subagentTexts: string[] = []): Turn[] {
  const turns: Turn[] = [];
  const seen = new Set<string>();
  let cur: Turn | undefined;
  let ctx = 0;
  let lastReply = NaN;
  let ttl = DEFAULT_TTL_MIN;

  for (const o of records(text)) {
    const msg = o.message;
    if (!msg || o.isSidechain) continue;
    const ts = Date.parse(o.timestamp ?? "");
    if (o.type === "user" && !o.isMeta) {
      const p = promptText(msg.content);
      if (!p || !isRealPrompt(p)) continue;
      const cold = Number.isFinite(lastReply) && ts - lastReply >= ttl * 60_000;
      cur = { ts, repo, model: "", ctx, cold, cost: 0, words: wordFactor(p) };
      turns.push(cur);
      continue;
    }
    if (o.type !== "assistant" || !msg.usage || !cur) continue;
    if (msg.id) {
      if (seen.has(msg.id)) continue;
      seen.add(msg.id);
    }
    const model = String(msg.model ?? "");
    if (!resolveRate(model)) continue;
    const u = usageFromApi(msg.usage);
    cur.model ||= model;
    cur.cost += costUSD(model, u);
    ctx = u.inputTokens + (u.cacheReadTokens ?? 0) + (u.cacheWriteTokens ?? 0);
    ttl = ttlOf(msg.usage) ?? ttl;
    lastReply = ts;
  }

  for (const sub of subagentTexts) {
    const sseen = new Set<string>();
    for (const o of records(sub)) {
      const msg = o.message;
      if (o.type !== "assistant" || !msg?.usage) continue;
      if (msg.id) {
        if (sseen.has(msg.id)) continue;
        sseen.add(msg.id);
      }
      const model = String(msg.model ?? "");
      if (!resolveRate(model)) continue;
      const ts = Date.parse(o.timestamp ?? "");
      let owner: Turn | undefined;
      for (const t of turns) if (t.ts <= ts) owner = t;
      if (owner) owner.cost += costUSD(model, usageFromApi(msg.usage));
    }
  }
  return turns.filter((t) => t.model && t.cost > 0);
}

/** When a session spent what: every model call and real prompt, with subagent calls as cost only. */
export function logFromSession(text: string, subagentTexts: string[] = []): SessionLog {
  const log: SessionLog = { calls: [], prompts: [] };
  const read = (t: string, sub: boolean) => {
    const seen = new Set<string>();
    for (const o of records(t)) {
      const msg = o.message;
      const ts = Date.parse(o.timestamp ?? "");
      if (!msg || !Number.isFinite(ts) || (o.isSidechain && !sub)) continue;
      if (o.type === "user") {
        const p = sub || o.isMeta ? undefined : promptText(msg.content);
        if (p && isRealPrompt(p)) log.prompts.push(ts);
        continue;
      }
      if (o.type !== "assistant" || !msg.usage) continue;
      if (msg.id) {
        if (seen.has(msg.id)) continue;
        seen.add(msg.id);
      }
      const model = String(msg.model ?? "");
      if (!resolveRate(model)) continue;
      const u = usageFromApi(msg.usage);
      const ctx = sub ? 0 : u.inputTokens + (u.cacheReadTokens ?? 0) + (u.cacheWriteTokens ?? 0);
      log.calls.push({ ts, cost: costUSD(model, u), ctx, model });
    }
  };
  read(text, false);
  for (const t of subagentTexts) read(t, true);
  log.calls.sort((a, b) => a.ts - b.ts);
  return log;
}

/** The live session's state from its transcript (only the tail is needed). */
export function sessionStateFromText(text: string, repo: string): SessionState | undefined {
  let model = "";
  let ctx = 0;
  let lastReplyMs = NaN;
  let ttl: number | undefined;
  for (const o of records(text)) {
    const msg = o.message;
    if (o.type !== "assistant" || !msg?.usage || o.isSidechain) continue;
    const u = usageFromApi(msg.usage);
    const total = u.inputTokens + (u.cacheReadTokens ?? 0) + (u.cacheWriteTokens ?? 0);
    if (total === 0) continue; // synthetic entries
    model = String(msg.model ?? model);
    ctx = total;
    lastReplyMs = Date.parse(o.timestamp ?? "") || lastReplyMs;
    ttl = ttlOf(msg.usage) ?? ttl;
  }
  if (!model) return undefined;
  return { model, repo, ctx, lastReplyMs, cacheTtlMin: ttl ?? DEFAULT_TTL_MIN };
}

/** Claude Code's project folder name for a working directory. */
export function projectKey(cwd: string): string {
  return cwd.replace(/[^a-zA-Z0-9]/g, "-");
}

function readTail(file: string, bytes = 512 * 1024): string {
  const fd = fs.openSync(file, "r");
  try {
    const size = fs.fstatSync(fd).size;
    const start = Math.max(0, size - bytes);
    const buf = Buffer.alloc(size - start);
    fs.readSync(fd, buf, 0, buf.length, start);
    const s = buf.toString("utf8");
    return start === 0 ? s : s.slice(s.indexOf("\n") + 1);
  } finally {
    fs.closeSync(fd);
  }
}

/** The most recently active main transcript for a folder, if any. */
export function latestTranscriptFor(cwd: string): string | undefined {
  const dir = path.join(claudeDir(), "projects", projectKey(cwd));
  let best: { f: string; m: number } | undefined;
  try {
    for (const name of fs.readdirSync(dir)) {
      if (!name.endsWith(".jsonl")) continue;
      const f = path.join(dir, name);
      const m = fs.statSync(f).mtimeMs;
      if (!best || m > best.m) best = { f, m };
    }
  } catch {
    return undefined;
  }
  return best?.f;
}

export function readSessionState(transcript: string): SessionState | undefined {
  try {
    // Tail first; a very long final reply could push the last usage out of it.
    const repo = path.basename(path.dirname(transcript));
    return sessionStateFromText(readTail(transcript), repo) ?? sessionStateFromText(fs.readFileSync(transcript, "utf8"), repo);
  } catch {
    return undefined;
  }
}

function subagentTexts(transcript: string): string[] {
  const dir = path.join(path.dirname(transcript), path.basename(transcript, ".jsonl"), "subagents");
  try {
    return fs
      .readdirSync(dir)
      .filter((n) => n.endsWith(".jsonl"))
      .map((n) => fs.readFileSync(path.join(dir, n), "utf8"));
  } catch {
    return []; // no subagents
  }
}

export function readSessionLog(transcript: string): SessionLog | undefined {
  try {
    return logFromSession(fs.readFileSync(transcript, "utf8"), subagentTexts(transcript));
  } catch {
    return undefined;
  }
}

/** Every past turn and hour of work on this machine; turns oldest first. */
export function loadHistory(): { turns: Turn[]; hours: HourSample[] } {
  const root = path.join(claudeDir(), "projects");
  const out: Turn[] = [];
  const hours: HourSample[] = [];
  let projects: string[] = [];
  try {
    projects = fs.readdirSync(root);
  } catch {
    return { turns: out, hours };
  }
  for (const proj of projects) {
    const dir = path.join(root, proj);
    let names: string[];
    try {
      names = fs.readdirSync(dir).filter((n) => n.endsWith(".jsonl"));
    } catch {
      continue;
    }
    for (const name of names) {
      try {
        const file = path.join(dir, name);
        const text = fs.readFileSync(file, "utf8");
        const subs = subagentTexts(file);
        out.push(...turnsFromSession(text, proj, subs));
        hours.push(...hourSamples(logFromSession(text, subs)));
      } catch {
        // unreadable transcript: skip
      }
    }
  }
  return { turns: out.sort((a, b) => a.ts - b.ts), hours };
}

const TABLE_FILE = () => path.join(PENNY_DIR, "forecast.json");
const MAX_AGE_MS = 3600_000;

/** The learned table, rebuilt from transcripts when missing, stale, or on request. */
export function loadTable(opts: { refresh?: boolean; maxAgeMs?: number } = {}): ForecastTable {
  if (!opts.refresh) {
    try {
      const t = JSON.parse(fs.readFileSync(TABLE_FILE(), "utf8")) as ForecastTable;
      // An empty table is never trusted: the user may have used Claude Code since it was built.
      if (t.version === 3 && t.turns > 0 && Date.now() - Date.parse(t.builtAt) < (opts.maxAgeMs ?? MAX_AGE_MS)) return t;
    } catch {
      // missing or unreadable: rebuild
    }
  }
  const { turns, hours } = loadHistory();
  const table: ForecastTable = { ...buildTable(turns), hour: buildHourTable(hours) };
  try {
    fs.mkdirSync(PENNY_DIR, { recursive: true });
    fs.writeFileSync(TABLE_FILE(), JSON.stringify(table));
  } catch {
    // read-only home: still return the table
  }
  return table;
}
