// `penny cost`, `penny estimate` and the status line readout.

import fs from "node:fs";
import path from "node:path";
import { summarizeTranscript } from "../claudecode/transcript.js";
import { forecast, type Band, type Forecast, type SessionState } from "./forecast.js";
import { latestTranscriptFor, loadHistory, loadTable, readSessionLog, readSessionState } from "./history.js";
import { replay } from "./accuracy.js";
import { latestWindows, planView, points, clock } from "../limits/plan.js";
import { readLimitSamples } from "../limits/record.js";
import { lastHourSpend, nextHour } from "./nextHour.js";

const tty = () => Boolean(process.stdout.isTTY);
const dim = (s: string) => (tty() ? `\x1b[2m${s}\x1b[0m` : s);
const bold = (s: string) => (tty() ? `\x1b[1m${s}\x1b[0m` : s);
const warn = (s: string) => (tty() ? `\x1b[33m${s}\x1b[0m` : s);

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

const band = (b: Band) =>
  money(b.low) === money(b.high) ? `about ${money(b.typical)}` : `likely ${money(b.typical)} · range ${money(b.low)}–${money(b.high)}`;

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
  if (f.cold) return `cold for ${duration((now - s.lastReplyMs) / 60_000 - s.cacheTtlMin)}: the next message will likely re-load all ${tokens(s.ctx)} tokens`;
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
    console.log(JSON.stringify({ transcript, model: state.model, contextTokens: state.ctx, spentUsd: spent, cold: f.cold, cacheMinutesLeft: f.minutesLeft ?? null, nextAtLeastUsd: f.floor, reloadUsd: f.reload ?? null }, null, 2));
    return 0;
  }
  console.log("");
  console.log(bold(`This Claude Code session`) + dim(` · ${path.basename(opts.cwd)} · ${state.model}`));
  console.log(`  Loaded now      ${tokens(state.ctx)} tokens`);
  console.log(`  Spent so far    ${money(spent)} ${dim("at API prices")}`);
  console.log(`  Cache           ${f.cold ? warn(cacheLine(f, state, now)) : cacheLine(f, state, now)}`);
  if (f.reload !== undefined) console.log(`  Next message    ${bold(`about ${money(f.reload)} to re-load`)} ${dim(`(at least ${money(f.floor)} if the cache survived)`)}`);
  else console.log(`  Next message    ${bold(`at least ${money(f.floor)}`)}`);
  if (f.cold && state.ctx > 50_000) {
    console.log(warn(`\n  The cache has expired. A fresh session skips re-loading ${tokens(state.ctx)} tokens.`));
    console.log(dim(`  To keep the thread: penny handoff, then start a new session and run penny pickup.`));
  } else if (!f.cold && f.minutesLeft !== undefined && f.minutesLeft <= 10 && state.ctx > 50_000) {
    const later = forecast(state, undefined, state.lastReplyMs + state.cacheTtlMin * 60_000).reload ?? f.floor;
    console.log(warn(`\n  The cache expires in ${duration(f.minutesLeft)}. After that, the next message costs ${money(later)} just to re-load.`));
  }
  console.log(dim(`\nWhat the next message will likely cost: penny estimate`));
  return 0;
}

export interface EstimateOpts extends CostOpts {
  refresh?: boolean;
  /** The message about to be sent: its wording moves the range too. */
  prompt?: string;
}

/** "×2.1 your usual prompt" in words a person reads. */
export function wordingNote(k: number): string {
  if (k >= 1.15) return `worded like a bigger job than your usual prompt (×${k.toFixed(1)})`;
  if (k <= 0.87) return `worded like a smaller job than your usual prompt (×${k.toFixed(1)})`;
  return "worded like your usual prompt";
}

export function runForecast(opts: EstimateOpts): number {
  const { transcript, state } = target(opts.cwd, opts.session);
  const table = loadTable({ refresh: opts.refresh });
  const now = Date.now();
  const prompt = opts.prompt?.trim() || undefined;
  const f = forecast(state, table, now, prompt);
  const log = transcript ? readSessionLog(transcript) : undefined;
  const hour = state && log && table.hour ? nextHour(state.model, state.ctx, lastHourSpend(log, now), table.hour) : undefined;
  // on a Pro/Max plan, the same estimate in points of the 5-hour window
  const samples = readLimitSamples(undefined, { tailBytes: 2_000_000 });
  const live = latestWindows(samples, Date.now());
  const plan = live ? planView(live, samples, Date.now(), f.next && { low: f.next.low, likely: f.next.typical, high: f.next.high }) : undefined;
  if (opts.json) {
    console.log(JSON.stringify({ plan: plan ?? null, model: state?.model ?? null, contextTokens: state?.ctx ?? 0, cold: f.cold, atLeastUsd: f.floor, reloadUsd: f.reload ?? null, next: f.next ?? null, nextHour: hour ?? null, freshSession: f.fresh ?? null, learnedFrom: table.turns }, null, 2));
    return 0;
  }
  if (table.turns === 0) {
    console.log("No Claude Code history on this machine yet, so there's nothing to learn from.");
    console.log("Use Claude Code for a while and run this again.");
    return 0;
  }
  console.log("");
  if (state) {
    console.log(bold(prompt ? "This message in this session" : "Next message in this session") + dim(` · ${state.model} · ${tokens(state.ctx)} loaded · cache ${f.cold ? "cold" : "warm"}`));
    if (f.next) {
      if (plan?.next) {
        console.log(`  about ${bold(points(plan.next.likely))} of your 5-hour window ${dim(`(${points(plan.next.low)}–${points(plan.next.high)})`)}`);
        console.log(dim(`  ${band(f.next)} at API prices`));
      } else console.log(`  ${band(f.next)}`);
      if (f.reload !== undefined) console.log(`  re-loading what's loaded costs about ${money(f.reload)} ${dim(`(as little as ${money(f.floor)} if the cache survived)`)}`);
      else console.log(`  never less than ${money(f.floor)} ${dim("(re-sending what's loaded)")}`);
      if (f.next.words) console.log(`  ${wordingNote(f.next.words)}`);
      console.log(dim(`  from ${f.next.basis}; the range covers 8 in 10 of them`));
    } else {
      console.log(`  never less than ${money(f.floor)} ${dim("· not enough history on this model for a range yet")}`);
    }
    console.log("");
    if (hour) {
      console.log(bold("If you keep working here for another hour"));
      console.log(`  ${band(hour)} ${dim("in total")}`);
      console.log(dim(`  assumes no break over 30 min · from ${hour.basis}`));
      console.log("");
    }
  } else {
    console.log("No Claude Code session in this folder yet.\n");
  }
  if (f.fresh) {
    console.log(bold("A fresh session's first message"));
    console.log(`  ${band(f.fresh)}`);
    console.log(dim(`  from ${f.fresh.basis}`));
  }
  if (plan?.fiveHour) {
    const w = plan.fiveHour;
    console.log(bold("Your plan"));
    console.log(`  5-hour window ${Math.round(w.pct)}% used${w.resetsAt ? dim(` · resets ${clock(w.resetsAt * 1000)}`) : ""}${plan.sevenDay ? dim(` · week ${Math.round(plan.sevenDay.pct)}%`) : ""}`);
    if (plan.runsOutAt) console.log(`  at this pace it runs out about ${bold(clock(plan.runsOutAt))}`);
    if (!plan.rate) console.log(dim("  still learning how much of it a message takes; keep Penny's status line on for a few sessions"));
    console.log("");
  }
  if (!prompt && f.next) console.log(dim(`\nFor the message you're about to send: penny estimate "your prompt"`));
  return 0;
}

export interface StatusForecast {
  cold: boolean;
  minutesLeft?: number;
  floor: number;
  reload?: number;
  likely?: number;
  low?: number;
  high?: number;
}

/** The forecast bits for Claude Code's status line (see claudecode/guard.ts). */
export function statusForecast(transcript: string, now = Date.now()): StatusForecast | undefined {
  const state = readSessionState(transcript);
  if (!state) return undefined;
  // A day-old table is fine here; the status line must stay fast.
  const f = forecast(state, loadTable({ maxAgeMs: 24 * 3600_000 }), now);
  return { cold: f.cold, minutesLeft: f.minutesLeft, floor: f.floor, reload: f.reload, likely: f.next?.typical, low: f.next?.low, high: f.next?.high };
}

const pct = (x: number) => `${Math.round(x * 100)}%`;

/** `penny accuracy`: how right the estimates have been on your own history. */
export function runAccuracy(opts: { json?: boolean }): number {
  const { turns } = loadHistory();
  const a = replay(turns);
  if (opts.json) {
    console.log(JSON.stringify(a ?? null, null, 2));
    return 0;
  }
  if (!a) {
    console.log("Not enough Claude Code history yet: Penny needs about 20 past messages on a model before it estimates.");
    return 0;
  }
  const s = a.withWords;
  console.log("");
  console.log(bold("How right Penny's estimates have been for you"));
  console.log(dim("  each past message estimated from only the ones before it, then compared with what it cost\n"));
  console.log(`  ${bold(pct(s.inRange))} landed inside the range ${dim("(aim: 8 in 10)")}`);
  console.log(`  ${pct(s.over)} cost more than the high end`);
  console.log(`  usually within ×${s.typicalMiss.toFixed(1)} of the likely cost`);
  console.log(`  the "never less than" minimum held ${pct(s.floorHeld)} of the time`);
  console.log(dim(`  from ${s.n} messages${a.skipped ? `; ${a.skipped} came too early in your history to estimate` : ""}`));
  if (a.recent) console.log(`\n  last 30 days: ${pct(a.recent.inRange)} in range, usually within ×${a.recent.typicalMiss.toFixed(1)} ${dim(`(${a.recent.n} messages)`)}`);
  const models = Object.entries(a.byModel).sort((x, y) => y[1].n - x[1].n);
  if (models.length > 1) {
    console.log("");
    for (const [m, ms] of models.slice(0, 5)) console.log(`  ${m.padEnd(22)} ${pct(ms.inRange).padStart(4)} in range · ×${ms.typicalMiss.toFixed(1)} ${dim(`(${ms.n})`)}`);
  }
  const d = a.plain.typicalMiss - s.typicalMiss;
  console.log(
    dim(
      `\n  Giving Penny your prompt (penny estimate "…") ${d > 0.02 ? `tightened the miss from ×${a.plain.typicalMiss.toFixed(1)} to ×${s.typicalMiss.toFixed(1)}` : "made little difference on your history"}.`,
    ),
  );
  console.log(dim(`  Something look off? penny feedback`));
  return 0;
}
