// How right have Penny's estimates been for you? Replays your own history in
// time order: every past message is estimated from only the messages before
// it, exactly as `penny estimate` would have then, and scored against what it
// actually cost. Pure: the caller supplies the turns.

import { buildTable, forecast, type ForecastTable, type SessionState, type Turn } from "./forecast.js";

export interface Score {
  n: number;
  /** Share of messages whose cost landed inside the low–high range. */
  inRange: number;
  /** Share that cost more than the high end. */
  over: number;
  /** Median of max(actual/likely, likely/actual): ×1.5 means usually within 50%. */
  typicalMiss: number;
  /** Share where the "never less than" minimum held. */
  floorHeld: number;
}

export interface Accuracy {
  /** Scored with the wording of each prompt, as `penny estimate "<prompt>"` does. */
  withWords: Score;
  /** Scored as plain `penny estimate`, without the prompt. */
  plain: Score;
  recent?: Score;
  byModel: Record<string, Score>;
  /** Messages too early in your history to estimate (fewer than 20 before them). */
  skipped: number;
}

interface Row {
  actual: number;
  low: number;
  likely: number;
  high: number;
  floor: number;
  ts: number;
  model: string;
}

export function score(rows: Row[]): Score | undefined {
  if (!rows.length) return undefined;
  const misses = rows
    .filter((r) => r.actual > 0 && r.likely > 0)
    .map((r) => Math.max(r.actual / r.likely, r.likely / r.actual))
    .sort((a, b) => a - b);
  const share = (f: (r: Row) => boolean) => rows.filter(f).length / rows.length;
  return {
    n: rows.length,
    inRange: share((r) => r.actual >= r.low && r.actual <= r.high),
    over: share((r) => r.actual > r.high),
    typicalMiss: misses.length ? misses[Math.floor(misses.length / 2)] : NaN,
    floorHeld: share((r) => r.actual >= r.floor * 0.999),
  };
}

/** Replay `turns` (any order). `now` only decides what counts as recent (last 30 days). */
export function replay(turns: Turn[], now = Date.now()): Accuracy | undefined {
  const sorted = [...turns].sort((a, b) => a.ts - b.ts);
  const plain: Row[] = [];
  const worded: Row[] = [];
  let table: ForecastTable | undefined;
  let builtAt = -1;
  let skipped = 0;
  for (let i = 0; i < sorted.length; i++) {
    const t = sorted[i];
    if (t.ctx === 0) continue; // first messages: a separate, simpler estimate
    // rebuilding for every message is O(n²); every 1% of history is plenty
    if (!table || i - builtAt >= Math.max(1, Math.floor(i / 100))) {
      table = buildTable(sorted.slice(0, i));
      builtAt = i;
    }
    const state: SessionState = {
      model: t.model,
      repo: t.repo,
      ctx: t.ctx,
      lastReplyMs: t.cold ? t.ts - 2 * 3600_000 : t.ts - 60_000,
      cacheTtlMin: 60,
    };
    const a = forecast(state, table, t.ts);
    if (!a.next) {
      skipped++;
      continue;
    }
    const row = (b: NonNullable<typeof a.next>) => ({ actual: t.cost, low: b.low, likely: b.typical, high: b.high, floor: a.floor, ts: t.ts, model: t.model });
    plain.push(row(a.next));
    const w = t.words ? forecast(state, table, t.ts, undefined, t.words).next : undefined;
    worded.push(row(w ?? a.next));
  }
  const p = score(plain);
  const w = score(worded);
  if (!p || !w) return undefined;
  const byModel: Record<string, Score> = {};
  for (const m of new Set(worded.map((r) => r.model))) {
    const s = score(worded.filter((r) => r.model === m));
    if (s && s.n >= 20) byModel[m] = s;
  }
  const recentRows = worded.filter((r) => now - r.ts <= 30 * 24 * 3600_000);
  const recent = recentRows.length >= 20 ? score(recentRows) : undefined;
  return { withWords: w, plain: p, ...(recent && { recent }), byModel, skipped };
}
