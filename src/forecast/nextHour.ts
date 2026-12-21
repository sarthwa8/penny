// What will this session cost if you keep working for another hour?
// Pure logic, no file access.
//
// An hour does not scale with the context the way one message does: people with
// big sessions send fewer, longer messages. In the SWE-chat backtest
// (scripts/backtest-external/nexthour.py) hourly cost grew with roughly the
// square root of the context price, sharpened by what the last hour cost:
//
//   hour ≈ √(context price) × (last hour's spend)^¼ × your usual multiple
//
// "Keep working" means: still active after 60 minutes, no pause over 30. The
// range only describes hours like that, so always say so next to the number.

import { contextPrice, type Band } from "./forecast.js";

const HOUR = 3600_000;
const MAX_PAUSE = 30 * 60_000;
/** Below this much session, "the last hour" is too short to mean anything. */
const MIN_AGE = 15 * 60_000;

/** One session's spending over time. ctx is 0 for subagent calls (cost only). */
export interface SessionLog {
  calls: { ts: number; cost: number; ctx: number; model: string }[];
  prompts: number[];
}

type Kind = "paced" | "plain";
export interface HourSample {
  kind: Kind;
  /** ln(actual hour ÷ scale) */
  r: number;
}
export interface HourQuantiles {
  n: number;
  p10: number;
  p50: number;
  p90: number;
}
export type HourTable = Record<Kind, HourQuantiles>;

// Starting point for people without history: 20 evenly spaced quantiles
// (2.5%–97.5%) of other developers' multiples, worth 50 of your own samples.
const PRIOR_WEIGHT = 50;
const PRIOR: Record<Kind, number[]> = {
  paced: [1.183, 1.638, 1.892, 2.112, 2.219, 2.372, 2.463, 2.573, 2.654, 2.726, 2.829, 2.902, 2.986, 3.089, 3.197, 3.329, 3.431, 3.577, 3.786, 3.995],
  plain: [1.215, 1.844, 2.151, 2.356, 2.557, 2.669, 2.796, 2.892, 2.975, 3.072, 3.189, 3.266, 3.363, 3.458, 3.548, 3.68, 3.798, 3.921, 4.123, 4.636],
};

/** Spend per hour over the last hour, or undefined if the session is too young or was idle. */
export function lastHourSpend(log: SessionLog, now: number): number | undefined {
  const first = Math.min(log.calls[0]?.ts ?? Infinity, log.prompts[0] ?? Infinity);
  const age = now - first;
  if (!(age >= MIN_AGE)) return undefined;
  const spent = log.calls.reduce((s, c) => (c.ts > now - HOUR && c.ts <= now ? s + c.cost : s), 0);
  return spent > 0 ? (spent / Math.min(age, HOUR)) * HOUR : undefined;
}

const plainScale = (price: number) => Math.sqrt(price);
const pacedScale = (price: number, last: number) => Math.sqrt(price) * last ** 0.25;

/** Every finished hour of steady work in a session, one per prompt that started it. */
export function hourSamples(log: SessionLog): HourSample[] {
  const calls = [...log.calls].sort((a, b) => a.ts - b.ts);
  const prompts = [...log.prompts].sort((a, b) => a - b);
  const events = [...calls.map((c) => c.ts), ...prompts].sort((a, b) => a - b);
  const sorted = { calls, prompts };
  const out: HourSample[] = [];
  for (const t of prompts) {
    const before = calls.filter((c) => c.ts <= t && c.ctx > 0).at(-1);
    if (!before) continue;
    const price = contextPrice(before.model, before.ctx);
    if (price <= 0) continue;
    const after = events.filter((e) => e >= t);
    const end = after.findIndex((e) => e > t + HOUR);
    if (end < 0) continue; // stopped within the hour
    if (after.slice(1, end + 1).some((e, i) => e - after[i] > MAX_PAUSE)) continue;
    const cost = calls.reduce((s, c) => (c.ts > t && c.ts <= t + HOUR ? s + c.cost : s), 0);
    if (cost <= 0) continue;
    out.push({ kind: "plain", r: Math.log(cost / plainScale(price)) });
    const last = lastHourSpend(sorted, t);
    if (last) out.push({ kind: "paced", r: Math.log(cost / pacedScale(price, last)) });
  }
  return out;
}

function weightedQuantile(xs: { r: number; w: number }[], q: number): number {
  const s = [...xs].sort((a, b) => a.r - b.r);
  const total = s.reduce((a, x) => a + x.w, 0);
  let acc = 0;
  let prev: { at: number; r: number } | undefined;
  for (const x of s) {
    acc += x.w;
    const at = (acc - x.w / 2) / total;
    if (at >= q) return prev ? prev.r + ((x.r - prev.r) * (q - prev.at)) / (at - prev.at) : x.r;
    prev = { at, r: x.r };
  }
  return s.at(-1)!.r;
}

export function buildHourTable(samples: HourSample[]): HourTable {
  const table = (kind: Kind): HourQuantiles => {
    const own = samples.filter((s) => s.kind === kind);
    const xs = [...own.map((s) => ({ r: s.r, w: 1 })), ...PRIOR[kind].map((r) => ({ r, w: PRIOR_WEIGHT / PRIOR[kind].length }))];
    return { n: own.length, p10: weightedQuantile(xs, 0.1), p50: weightedQuantile(xs, 0.5), p90: weightedQuantile(xs, 0.9) };
  };
  return { paced: table("paced"), plain: table("plain") };
}

/** The next hour of steady work in this session, or undefined with nothing loaded yet. */
export function nextHour(model: string, ctx: number, last: number | undefined, table: HourTable): Band | undefined {
  const price = contextPrice(model, ctx);
  if (price <= 0) return undefined;
  const q = last ? table.paced : table.plain;
  const scale = last ? pacedScale(price, last) : plainScale(price);
  const at = (r: number) => Math.max(Math.exp(r) * scale, price);
  const basis = q.n === 0 ? "other developers' sessions, until you have your own" : `${q.n} past ${q.n === 1 ? "prompt" : "prompts"} of yours${q.n < PRIOR_WEIGHT * 3 ? " and other developers' sessions" : ""}`;
  return { low: at(q.p10), typical: at(q.p50), high: at(q.p90), n: q.n, basis };
}
