// `penny cost`, `penny estimate` and the status line readout.

import fs from "node:fs";
import path from "node:path";
import { summarizeTranscript } from "../claudecode/transcript.js";
import { forecast, type Band, type Forecast, type SessionState } from "./forecast.js";
import { latestTranscriptFor, loadTable, readSessionState } from "./history.js";

export function money(n: number): string {
  if (!Number.isFinite(n)) return "?";
  if (n > 0 && n < 0.01) return "<$0.01";
  return n < 10 ? `$${n.toFixed(2)}` : `$${n.toFixed(0)}`;
}

export function tokens(n: number): string {
  return n >= 1000 ? `${Math.round(n / 1000)}k` : String(n);
}

function duration(min: number): string {
  if (min < 60) return `${Math.round(min)} min`;
  const h = Math.floor(min / 60);
  if (h < 48) return `${h}h ${Math.round(min - h * 60)}m`;
  return `${Math.floor(h / 24)} days`;
}

const band = (b: Band) => `likely ${money(b.typical)} · range ${money(b.low)}–${money(b.high)}`;

interface Target {
  transcript?: string;
  state?: SessionState;
}

function target(cwd: string, session?: string): Target {
  const transcript = session ?? latestTranscriptFor(cwd);
  if (!transcript || !fs.existsSync(transcript)) return {};
  return { transcript, state: readSessionState(transcript) };
}

function cacheLine(f: Forecast, s: SessionState, now: number): string {
  if (f.cold) return `cold for ${duration((now - s.lastReplyMs) / 60_000 - s.cacheTtlMin)}: the next message re-loads all ${tokens(s.ctx)} tokens`;
  return f.minutesLeft !== undefined ? `warm, ${duration(f.minutesLeft)} left` : "warm";
}

export interface CostOpts {
  cwd: string;
  session?: string;
  json?: boolean;
}

export function runCost(opts: CostOpts): number {
  const { transcript, state } = target(opts.cwd, opts.session);
  if (!transcript || !state) {
    console.log("No Claude Code session found for this folder.");
    console.log("Run this inside a project where you've used Claude Code, or pass --session <transcript.jsonl>.");
    return 0;
  }
  const now = Date.now();
  const f = forecast(state, undefined, now);
  const spent = summarizeTranscript(fs.readFileSync(transcript, "utf8")).costUsd;
  if (opts.json) {
    console.log(JSON.stringify({ transcript, model: state.model, contextTokens: state.ctx, spentUsd: spent, cold: f.cold, cacheMinutesLeft: f.minutesLeft ?? null, nextAtLeastUsd: f.floor }, null, 2));
    return 0;
  }
  console.log(`Claude Code · ${path.basename(opts.cwd)} · ${state.model}`);
  console.log(`  Loaded now      ${tokens(state.ctx)} tokens`);
  console.log(`  Spent so far    ${money(spent)} at API prices`);
  console.log(`  Cache           ${cacheLine(f, state, now)}`);
  console.log(`  Next message    at least ${money(f.floor)}`);
  if (f.cold && state.ctx > 50_000) {
    console.log(`\n  This session's cache has expired. A fresh session skips re-loading ${tokens(state.ctx)} tokens.`);
    console.log(`  To keep the thread: penny handoff, then start a new session and run penny pickup.`);
  } else if (!f.cold && f.minutesLeft !== undefined && f.minutesLeft <= 10 && state.ctx > 50_000) {
    console.log(`\n  The cache expires in ${duration(f.minutesLeft)}. After that, the next message costs ~${money(forecast(state, undefined, state.lastReplyMs + state.cacheTtlMin * 60_000).floor)} just to re-load.`);
  }
  console.log(`\n  What the next message will likely cost: penny estimate`);
  return 0;
}

export interface EstimateOpts extends CostOpts {
  refresh?: boolean;
}

export function runForecast(opts: EstimateOpts): number {
  const { state } = target(opts.cwd, opts.session);
  const table = loadTable({ refresh: opts.refresh });
  const now = Date.now();
  const f = forecast(state, table, now);
  if (opts.json) {
    console.log(JSON.stringify({ model: state?.model ?? null, contextTokens: state?.ctx ?? 0, cold: f.cold, atLeastUsd: f.floor, next: f.next ?? null, freshSession: f.fresh ?? null, learnedFrom: table.turns }, null, 2));
    return 0;
  }
  if (table.turns === 0) {
    console.log("No Claude Code history on this machine yet, so there's nothing to learn from.");
    console.log("Use Claude Code for a while and run this again.");
    return 0;
  }
  if (state) {
    console.log(`Next message in this session (${state.model}, ${tokens(state.ctx)} tokens loaded, cache ${f.cold ? "cold" : "warm"})`);
    if (f.next) {
      console.log(`  ${band(f.next)}`);
      console.log(`  never less than ${money(f.floor)} (re-sending what's loaded)`);
      console.log(`  from ${f.next.basis}; the range covers 8 in 10 of them`);
    } else {
      console.log(`  never less than ${money(f.floor)}; not enough history on this model for a range yet`);
    }
    console.log("");
  } else {
    console.log("No Claude Code session in this folder yet.\n");
  }
  if (f.fresh) {
    console.log(`A fresh session's first message`);
    console.log(`  ${band(f.fresh)}`);
    console.log(`  from ${f.fresh.basis}`);
  }
  console.log(`\nWhat you type barely changes this. The model and how much the session has loaded drive the cost.`);
  return 0;
}

export interface StatusForecast {
  cold: boolean;
  minutesLeft?: number;
  floor: number;
  likely?: number;
}

/** The forecast bits for Claude Code's status line (see claudecode/guard.ts). */
export function statusForecast(transcript: string, now = Date.now()): StatusForecast | undefined {
  const state = readSessionState(transcript);
  if (!state) return undefined;
  // A day-old table is fine here; the status line must stay fast.
  const f = forecast(state, loadTable({ maxAgeMs: 24 * 3600_000 }), now);
  return { cold: f.cold, minutesLeft: f.minutesLeft, floor: f.floor, likely: f.next?.typical };
}
