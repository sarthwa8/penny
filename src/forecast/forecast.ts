// What will the next message cost? Pure logic, no file access.
//
// Two parts, kept separate on purpose:
//  - the floor: what you are certain to pay, because every message re-sends
//    the context already loaded. Exact, from the transcript.
//  - the range: what prompts like this usually cost, learned from your own
//    history *per model* (models differ a lot: in our backtest Opus 5.5
//    prompts cost ~25x their context price, Sonnet 4.6 ~3x). Never a single
//    number: the same request can cost 30x more on one run than another.
//
// The range is "context price × your usual multiple", where context price =
// tokens loaded × the model's cache-read rate. Backtested on ~600 real prompts:
// rank correlation ~0.52, ~74% of prompts inside the p10–p90 range.
//
// Given the prompt's text, the multiple also follows its wording (words.ts):
// past multiples are divided by their own prompts' word factors, and the range
// is those leftovers × this prompt's factor. On SWE-chat users the model never
// saw: same 78% in range, ~20% narrower, rank correlation 0.67 → 0.71.

import { resolveRate } from "../cost/pricing.js";
import type { HourTable } from "./nextHour.js";
import { wordFactor } from "./words.js";

export interface Turn {
  ts: number;
  repo: string;
  model: string;
  /** Context tokens already loaded when the prompt was sent (0 = first prompt). */
  ctx: number;
  /** True when the prompt arrived after the prompt cache had expired. */
  cold: boolean;
  cost: number;
  /** wordFactor() of the prompt; the text itself is never kept. */
  words?: number;
}

export interface Quantiles {
  n: number;
  p10: number;
  p50: number;
  p90: number;
}

export interface ForecastTable {
  version: 3;
  builtAt: string;
  turns: number;
  /** Cost multiples for follow-up prompts, by model then warm/cold, plus pooled "*". */
  multiples: Record<string, { warm?: Quantiles; cold?: Quantiles }>;
  /** The same, each divided by its prompt's word factor (for forecasts given the prompt). */
  wordMultiples?: Record<string, { warm?: Quantiles; cold?: Quantiles }>;
  /** Cost of a session's first prompt, by repo, plus pooled "*". */
  firstPrompt: Record<string, Quantiles>;
  /** Multiples for an hour of steady work (nextHour.ts). */
  hour?: HourTable;
}

export interface SessionState {
  model: string;
  repo: string;
  /** Tokens loaded after the agent's last reply. */
  ctx: number;
  /** When the agent last replied (ms), NaN if never. */
  lastReplyMs: number;
  /** How long this session's prompt cache lives, in minutes (Claude Code mostly uses 60). */
  cacheTtlMin: number;
}

export interface Band {
  low: number;
  typical: number;
  high: number;
  n: number;
  /** What the range was learned from, e.g. "155 past prompts on claude-opus-5-5". */
  basis: string;
  /** When the prompt was given: how its wording moved the estimate (×1 = your usual). */
  words?: number;
}

export interface Forecast {
  cold: boolean;
  /** Minutes until the cache expires; undefined when already cold or unknown. */
  minutesLeft?: number;
  /** Minimum the next message can cost: re-reading the context. Holds even
   * after a break, because the cache sometimes survives one. */
  floor: number;
  /** After a break: what re-loading the whole context costs (the likely minimum). */
  reload?: number;
  next?: Band;
  fresh?: Band;
}

export const MIN_SAMPLES = 20;

export function quantile(sorted: number[], q: number): number {
  if (!sorted.length) return NaN;
  const i = (sorted.length - 1) * q;
  const lo = Math.floor(i);
  return sorted[lo] + (sorted[Math.ceil(i)] - sorted[lo]) * (i - lo);
}

export function quantilesOf(xs: number[]): Quantiles | undefined {
  if (xs.length < MIN_SAMPLES) return undefined;
  const s = [...xs].sort((a, b) => a - b);
  return { n: s.length, p10: quantile(s, 0.1), p50: quantile(s, 0.5), p90: quantile(s, 0.9) };
}

/** Tokens loaded × cache-read rate: the price of re-sending the context once. */
export function contextPrice(model: string, ctx: number): number {
  return (ctx * (resolveRate(model)?.cacheRead ?? 0)) / 1e6;
}

type Pools = Record<string, { warm: number[]; cold: number[] }>;
function quantileTable(pools: Pools): ForecastTable["multiples"] {
  const out: ForecastTable["multiples"] = {};
  for (const [k, v] of Object.entries(pools)) {
    const warm = quantilesOf(v.warm);
    const cold = quantilesOf(v.cold);
    if (warm || cold) out[k] = { ...(warm && { warm }), ...(cold && { cold }) };
  }
  return out;
}

export function buildTable(turns: Turn[], now = new Date()): ForecastTable {
  const mult: Pools = {};
  const byWords: Pools = {};
  const first: Record<string, number[]> = {};
  for (const t of turns) {
    if (t.ctx === 0) {
      (first[t.repo] ??= []).push(t.cost);
      (first["*"] ??= []).push(t.cost);
      continue;
    }
    const price = contextPrice(t.model, t.ctx);
    if (price <= 0) continue;
    const r = t.cost / price;
    const side = t.cold ? "cold" : "warm";
    for (const key of [t.model, "*"]) {
      (mult[key] ??= { warm: [], cold: [] })[side].push(r);
      if (t.words) (byWords[key] ??= { warm: [], cold: [] })[side].push(r / t.words);
    }
  }
  const multiples = quantileTable(mult);
  const wordMultiples = quantileTable(byWords);
  const firstPrompt: ForecastTable["firstPrompt"] = {};
  for (const [k, v] of Object.entries(first)) {
    const q = quantilesOf(v);
    if (q) firstPrompt[k] = q;
  }
  return {
    version: 3,
    builtAt: now.toISOString(),
    turns: turns.length,
    multiples,
    ...(Object.keys(wordMultiples).length && { wordMultiples }),
    firstPrompt,
  };
}

export function isCold(state: SessionState, nowMs: number): boolean {
  return Number.isFinite(state.lastReplyMs) && nowMs - state.lastReplyMs >= state.cacheTtlMin * 60_000;
}

/** The least the next message can cost: re-reading the cache, or re-writing it once it has expired. */
export function floorCost(state: SessionState, cold: boolean): number {
  const r = resolveRate(state.model);
  if (!r || state.ctx === 0) return 0;
  const write = state.cacheTtlMin > 5 ? (r.cacheWrite1h ?? r.in * 2) : r.cacheWrite;
  return (state.ctx * (cold ? write : r.cacheRead)) / 1e6;
}

function freshBand(table: ForecastTable, repo: string): Band | undefined {
  const own = repo === "*" ? undefined : table.firstPrompt[repo];
  const q = own ?? table.firstPrompt["*"];
  if (!q) return undefined;
  return { low: q.p10, typical: q.p50, high: q.p90, n: q.n, basis: `${q.n} first prompts ${own ? "in this repo" : "across your repos"}` };
}

/**
 * The next message's cost. With `prompt`, the range follows its wording too;
 * without, it's what your prompts in this spot usually cost.
 */
export function forecast(
  state: SessionState | undefined,
  table: ForecastTable | undefined,
  nowMs = Date.now(),
  prompt?: string,
  /** The prompt's word factor when it's known but the text isn't (replaying history). */
  words?: number,
): Forecast {
  if (!state) return { cold: false, floor: 0, fresh: table && freshBand(table, "*") };
  const cold = isCold(state, nowMs);
  // The guaranteed minimum is a cache read even when cold: on real sessions
  // (SWE-chat backtest) about 1 in 5 messages after an hour-long break still
  // hit the cache, e.g. kept warm by another session with the same context.
  const floor = floorCost(state, false);
  const reloadCost = cold ? floorCost(state, true) : undefined;
  const minutesLeft =
    !cold && Number.isFinite(state.lastReplyMs) ? Math.max(0, Math.floor(state.cacheTtlMin - (nowMs - state.lastReplyMs) / 60_000)) : undefined;
  const out: Forecast = { cold, minutesLeft, floor, reload: reloadCost };
  if (!table) return out;
  out.fresh = freshBand(table, state.repo);
  if (state.ctx === 0) {
    out.next = out.fresh;
    return out;
  }
  // Prefer this model, and history from the same cache state. A cold message
  // is a warm one plus re-loading the context, so warm history can stand in
  // for missing cold history once that re-load cost is added.
  const reload = cold ? (reloadCost ?? 0) - floor : 0;
  const k = !table.wordMultiples ? undefined : words ?? (prompt?.trim() ? wordFactor(prompt) : undefined);
  const m = k ? table.wordMultiples! : table.multiples;
  const options: [Quantiles | undefined, boolean, number][] = [
    [m[state.model]?.[cold ? "cold" : "warm"], true, 0],
    [cold ? m[state.model]?.warm : undefined, true, reload],
    [m["*"]?.[cold ? "cold" : "warm"], false, 0],
    [cold ? m["*"]?.warm : undefined, false, reload],
  ];
  const pick = options.find(([q]) => q);
  if (!pick) return out;
  const [q, own, extra] = pick as [Quantiles, boolean, number];
  const price = contextPrice(state.model, state.ctx) * (k ?? 1);
  const at = (m: number) => Math.max(m * price + extra, floor);
  const after = cold && extra === 0 ? " after a break" : "";
  out.next = {
    // standing in warm history for cold: the low end is the cache surviving
    low: extra > 0 ? Math.max(q.p10 * price, floor) : at(q.p10),
    typical: at(q.p50),
    high: at(q.p90),
    n: q.n,
    basis: own ? `${q.n} past prompts on ${state.model}${after}` : `${q.n} past prompts across your models${after}`,
    ...(k && { words: k }),
  };
  return out;
}
