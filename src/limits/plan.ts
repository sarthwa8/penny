// Plan limits, in the units people on a plan think in. Pure.
//
// Most Claude Code users pay a plan, not per token, so "likely $0.85" means
// little to them; "5-hour window 23%, this message about +2%" does. Three
// numbers, each shown only when there's enough behind it:
//  - now: the window's used %, straight from Claude Code (exact);
//  - runway: when the window runs out at this pace, from how fast the % has
//    been rising (needs no conversion, so it works from the first hour);
//  - this message: the dollar estimate × your own % per dollar, learned from
//    the samples record.ts keeps. On public Codex logs, tokens × your own rate
//    cut the miss on a 5-hour window from 12 to 5 points
//    (scripts/backtest-external/limits_codex.py).

import type { LimitSample, LimitWindow } from "./record.js";

export interface Rate {
  n: number;
  p10: number;
  p50: number;
  p90: number;
}

/** Chunks of usage need at least this many points to read whole-point %. */
const MIN_POINTS = 2;
const MIN_CHUNKS = 5;

/**
 * Percentage points of the 5-hour window per dollar (API prices) of usage,
 * from consecutive samples of one session inside one window. The % also moves
 * with other sessions and claude.ai, so the rate leans high; the range says so.
 */
export function pctPerUsd(samples: LimitSample[]): Rate | undefined {
  const bySession = new Map<string, LimitSample[]>();
  for (const s of samples) if (s.fiveHour) (bySession.get(s.session) ?? bySession.set(s.session, []).get(s.session)!).push(s);
  const rates: number[] = [];
  for (const list of bySession.values()) {
    list.sort((a, b) => a.ts - b.ts);
    let start = list[0];
    for (const s of list.slice(1)) {
      if (s.fiveHour!.resetsAt !== start.fiveHour!.resetsAt || s.sessionUsd < start.sessionUsd) {
        start = s; // new window, or the session was cleared
        continue;
      }
      const dp = s.fiveHour!.pct - start.fiveHour!.pct;
      const du = s.sessionUsd - start.sessionUsd;
      if (dp >= MIN_POINTS && du > 0.05) {
        rates.push(dp / du);
        start = s;
      }
    }
  }
  if (rates.length < MIN_CHUNKS) return undefined;
  rates.sort((a, b) => a - b);
  const q = (p: number) => rates[Math.min(rates.length - 1, Math.floor(p * rates.length))];
  return { n: rates.length, p10: q(0.1), p50: q(0.5), p90: q(0.9) };
}

/**
 * When the window reaches 100% at the pace of the last `lookbackMin`, as ms;
 * undefined when the pace is too slow to tell or it resets first.
 */
export function runsOutAt(samples: LimitSample[], current: LimitWindow, nowMs: number, lookbackMin = 90): number | undefined {
  const inWindow = samples
    .filter((s) => s.fiveHour && s.fiveHour.resetsAt === current.resetsAt && nowMs - s.ts <= lookbackMin * 60_000)
    .sort((a, b) => a.ts - b.ts);
  if (!inWindow.length) return undefined;
  const first = inWindow[0];
  const spanMin = (nowMs - first.ts) / 60_000;
  const dp = current.pct - first.fiveHour!.pct;
  if (spanMin < 15 || dp < 1) return undefined;
  const at = nowMs + ((100 - current.pct) / (dp / spanMin)) * 60_000;
  return current.resetsAt && at >= current.resetsAt * 1000 ? undefined : at;
}

export interface PlanView {
  fiveHour?: LimitWindow;
  sevenDay?: LimitWindow;
  runsOutAt?: number;
  /** This message, in points of the 5-hour window. */
  next?: { low: number; likely: number; high: number };
  rate?: Rate;
}

/** The plan view for a session, given its live windows and the dollar estimate. */
export function planView(
  live: { fiveHour?: LimitWindow; sevenDay?: LimitWindow },
  samples: LimitSample[],
  nowMs: number,
  usd?: { low: number; likely: number; high: number },
): PlanView | undefined {
  // a window past its reset has started over
  const fresh = (w?: LimitWindow) => (w && w.resetsAt && w.resetsAt * 1000 <= nowMs ? { pct: 0, resetsAt: 0 } : w);
  const fiveHour = fresh(live.fiveHour);
  const sevenDay = fresh(live.sevenDay);
  if (!fiveHour && !sevenDay) return undefined;
  const rate = pctPerUsd(samples);
  const view: PlanView = { fiveHour, sevenDay, ...(rate && { rate }) };
  if (fiveHour && fiveHour.resetsAt) view.runsOutAt = runsOutAt(samples, fiveHour, nowMs);
  if (rate && usd) view.next = { low: usd.low * rate.p10, likely: usd.likely * rate.p50, high: usd.high * rate.p90 };
  return view;
}

/** The newest sample's windows, if recent enough to trust (default: 6 hours). */
export function latestWindows(samples: LimitSample[], nowMs: number, maxAgeMs = 6 * 3600_000) {
  const last = samples.reduce<LimitSample | undefined>((a, s) => (!a || s.ts > a.ts ? s : a), undefined);
  if (!last || nowMs - last.ts > maxAgeMs) return undefined;
  return { fiveHour: last.fiveHour, sevenDay: last.sevenDay };
}

/** "+2%", "+0.4%", "<0.1%": a few points of a window. */
export function points(p: number): string {
  if (p < 0.1) return "<0.1%";
  return p < 1 ? `${p.toFixed(1)}%` : `${Math.round(p)}%`;
}

/** "3:40pm" in local time. */
export function clock(ms: number): string {
  const d = new Date(ms);
  const h = d.getHours();
  return `${h % 12 || 12}:${String(d.getMinutes()).padStart(2, "0")}${h < 12 ? "am" : "pm"}`;
}
