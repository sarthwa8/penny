import { describe, expect, it } from "vitest";
import { replay, score } from "../src/forecast/accuracy.js";
import type { Turn } from "../src/forecast/forecast.js";

const OPUS = "claude-opus-5-5";

describe("score", () => {
  it("counts in range, over, the minimum and the typical miss", () => {
    const r = (actual: number) => ({ actual, low: 1, likely: 2, high: 4, floor: 0.5, ts: 0, model: OPUS });
    const s = score([r(2), r(3), r(8), r(0.4)])!;
    expect(s.inRange).toBe(0.5);
    expect(s.over).toBe(0.25);
    expect(s.floorHeld).toBe(0.75);
    expect(s.typicalMiss).toBeCloseTo(4, 9); // misses 1, 1.5, 4, 5 → the upper middle
  });
});

describe("replay", () => {
  it("estimates each message only from the ones before it", () => {
    // steady costs: once there's history, every estimate should be right on
    const turns: Turn[] = Array.from({ length: 60 }, (_, i) => ({ ts: i * 1000, repo: "r", model: OPUS, ctx: 100_000, cold: false, cost: 0.5 }));
    const a = replay(turns, 60_000)!;
    expect(a.skipped).toBe(20); // the first 20 have too little before them
    expect(a.plain.n).toBe(40);
    expect(a.plain.inRange).toBe(1);
    expect(a.plain.typicalMiss).toBeCloseTo(1, 9);
  });

  it("is nothing without enough history", () => {
    expect(replay([])).toBeUndefined();
  });
});
