// The cost hint shown after the cursor while you type a prompt, like
// autocomplete ghost text. Pure: the caller supplies the learned table.
//
// The hint is `penny estimate "<what you typed>"`: the session's size and the
// model set the scale, your history the usual multiple, and the wording moves
// it (words.ts: a greeting or a question lower, a sweeping change higher).
// Plus what the typed text itself adds: it is written to the cache once,
// which is what makes a large paste visibly move the number.

import { resolveRate } from "../cost/pricing.js";
import { forecast, type ForecastTable, type SessionState } from "./forecast.js";

export interface HintInput {
  text: string;
  model: string;
  /** Tokens loaded after the last reply; 0 before the first message. */
  ctx: number;
  lastReplyMs: number;
  cacheTtlMin: number;
  table?: ForecastTable;
  /** Budget left this session, if one is set. */
  budgetLeftUsd?: number;
  now?: number;
}

export interface Hint {
  text: string;
  warn: boolean;
}

const money = (n: number) => (n < 0.01 ? "<$0.01" : n < 10 ? `$${n.toFixed(2)}` : `$${n.toFixed(0)}`);

/** Rough tokens in typed text: ~4 characters each. */
export const textTokens = (s: string) => Math.ceil(s.length / 4);

export function promptHint(h: HintInput): Hint | undefined {
  const text = h.text.trim();
  if (!text || text.startsWith("/")) return undefined; // commands run locally
  const rate = resolveRate(h.model);
  if (!rate) return undefined;
  const now = h.now ?? Date.now();
  const state: SessionState = { model: h.model, repo: "*", ctx: h.ctx, lastReplyMs: h.lastReplyMs, cacheTtlMin: h.cacheTtlMin };
  const f = forecast(state, h.table, now, text);
  const band = f.next ?? f.fresh;
  // what the text adds: written to the cache once
  const typed = (textTokens(text) * (h.cacheTtlMin > 5 ? (rate.cacheWrite1h ?? rate.in * 2) : rate.cacheWrite)) / 1e6;

  let out: string;
  let high: number;
  if (band) {
    const [lo, mid, hi] = [band.low, band.typical, band.high].map((x) => x + typed);
    out = money(lo) === money(hi) ? `≈ ${money(mid)}` : `≈ ${money(mid)} · ${money(lo)}–${money(hi)}`;
    high = hi;
  } else {
    // no history yet: only the certain part
    const least = (f.reload ?? f.floor) + typed;
    out = `≥ ${money(least)}`;
    high = least;
  }
  if (f.reload !== undefined) out += ` · cache expired, ${money(f.reload)} to re-load`;
  else if (f.minutesLeft !== undefined && f.minutesLeft <= 5 && h.ctx > 50_000) out += ` · cache ${f.minutesLeft}m left`;
  const over = h.budgetLeftUsd !== undefined && high > h.budgetLeftUsd;
  if (over) out += ` · may pass the ${money(h.budgetLeftUsd!)} left`;
  return { text: out, warn: over || f.reload !== undefined };
}
