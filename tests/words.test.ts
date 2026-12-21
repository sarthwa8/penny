import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { features, wordFactor } from "../src/forecast/words.js";

// Written by scripts/backtest-external/promptwords.py --export, from synthetic strings.
const vectors: { text: string; factor: number; feats: number[] }[] = JSON.parse(
  readFileSync(new URL("./fixtures/wordModel.json", import.meta.url), "utf8"),
);

describe("wordFactor", () => {
  it("matches the Python model it was ported from", () => {
    for (const v of vectors) {
      expect(features(v.text), v.text).toEqual(v.feats.map((x) => expect.closeTo(x, 9)));
      // the TS model's weights are rounded to 5 significant digits
      expect(wordFactor(v.text) / v.factor, v.text).toBeCloseTo(1, 3);
    }
  });

  it("prices a sweeping change above a greeting", () => {
    const hello = wordFactor("Hello, Claude");
    const big = wordFactor("implement auth across the whole codebase, with tests, and run them");
    expect(big / hello).toBeGreaterThan(2.5);
    expect(wordFactor("what does this function do?")).toBeLessThan(1);
  });

  it("is always a positive finite number", () => {
    for (const t of ["", " ", "x".repeat(50_000), "🙂".repeat(3000), "\n\n\n"]) {
      const f = wordFactor(t);
      expect(Number.isFinite(f) && f > 0).toBe(true);
    }
  });
});
