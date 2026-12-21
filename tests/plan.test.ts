import { describe, expect, it } from "vitest";
import { pctPerUsd, planView, points, runsOutAt } from "../src/limits/plan.js";
import { renderStatusLine } from "../src/claudecode/guard.js";
import type { LimitSample } from "../src/limits/record.js";

const RESET = 2_000_000_000; // unix seconds, far ahead
const sample = (min: number, usd: number, pct: number, session = "a", resetsAt = RESET): LimitSample => ({
  ts: min * 60_000,
  session,
  model: "claude-opus-5-5",
  sessionUsd: usd,
  fiveHour: { pct, resetsAt },
});

describe("pctPerUsd", () => {
  it("learns points of the window per dollar", () => {
    // 2 points per $1, in steps of $1.5 → 3 points
    const s = Array.from({ length: 8 }, (_, i) => sample(i * 5, i * 1.5, i * 3));
    const r = pctPerUsd(s)!;
    expect(r.n).toBe(7);
    expect(r.p50).toBeCloseTo(2, 9);
  });

  it("starts over at a reset and a cleared session", () => {
    const s = [sample(0, 0, 0), sample(5, 1, 50, "a", RESET + 1), sample(10, 0.5, 51, "a", RESET + 1)];
    expect(pctPerUsd(s)).toBeUndefined();
  });
});

describe("runsOutAt", () => {
  it("projects the pace forward", () => {
    // 1 point a minute for 30 minutes, at 40% → 60 minutes left
    const s = [sample(0, 0, 10), sample(30, 1, 40)];
    expect(runsOutAt(s, { pct: 40, resetsAt: RESET }, 30 * 60_000)).toBe(90 * 60_000);
  });

  it("says nothing when the window resets first", () => {
    const s = [sample(0, 0, 10), sample(30, 1, 11)];
    expect(runsOutAt(s, { pct: 11, resetsAt: 3600 }, 30 * 60_000)).toBeUndefined();
  });
});

describe("planView and the status line", () => {
  it("shows this message in points once the rate is known", () => {
    const s = Array.from({ length: 8 }, (_, i) => sample(i * 5, i * 1.5, i * 3));
    const v = planView({ fiveHour: { pct: 21, resetsAt: RESET } }, s, 40 * 60_000, { low: 0.2, likely: 0.5, high: 2 })!;
    expect(v.next!.likely).toBeCloseTo(1, 9);
    const line = renderStatusLine({ costUsd: 3, contextTokens: 90_000, unpricedModels: [] }, undefined, { color: false, plan: v, nowMs: 40 * 60_000 });
    expect(line).toContain("21% of 5h");
    expect(line).toContain("next ~1%");
    expect(line).not.toContain("$3"); // nobody on a plan is billed that
  });

  it("falls back to API dollars before it has learned a rate", () => {
    const v = planView({ fiveHour: { pct: 5, resetsAt: RESET } }, [], 0)!;
    const line = renderStatusLine({ costUsd: 0, contextTokens: 1, unpricedModels: [] }, undefined, { color: false, plan: v, forecast: { cold: false, floor: 0.1, likely: 0.4 } });
    expect(line).toContain("next likely $0.40 at API prices");
  });

  it("reads a window past its reset as empty", () => {
    const v = planView({ fiveHour: { pct: 80, resetsAt: 10 } }, [], 60_000)!;
    expect(v.fiveHour!.pct).toBe(0);
  });

  it("formats points", () => {
    expect([points(0.04), points(0.42), points(3.4)]).toEqual(["<0.1%", "0.4%", "3%"]);
  });
});

import { newer } from "../src/update.js";
describe("update check", () => {
  it("compares plain versions only", () => {
    expect(newer("0.2.1", "0.2.0")).toBe(true);
    expect(newer("0.10.0", "0.9.9")).toBe(true);
    expect(newer("0.2.0", "0.2.0")).toBe(false);
    expect(newer("0.3.0-beta.1", "0.2.0")).toBe(false);
  });
});
