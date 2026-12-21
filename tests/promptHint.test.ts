import { describe, expect, it } from "vitest";
import { buildTable, contextPrice, type Turn } from "../src/forecast/forecast.js";
import { promptHint, textTokens } from "../src/forecast/promptHint.js";

const OPUS = "claude-opus-5-5";
const NOW = 10 * 3600_000;
const turns: Turn[] = Array.from({ length: 30 }, (_, i) => ({ ts: i, repo: "r", model: OPUS, ctx: 100_000, cold: false, cost: contextPrice(OPUS, 100_000) * (5 + i) }));
const firsts: Turn[] = Array.from({ length: 30 }, (_, i) => ({ ts: i, repo: "r", model: OPUS, ctx: 0, cold: false, cost: 0.2 + i / 100 }));
const table = buildTable([...turns, ...firsts]);
const base = { model: OPUS, ctx: 100_000, lastReplyMs: NOW - 60_000, cacheTtlMin: 60, table, now: NOW };

describe("promptHint", () => {
  it("says nothing for an empty prompt or a local command", () => {
    expect(promptHint({ ...base, text: "  " })).toBeUndefined();
    expect(promptHint({ ...base, text: "/budget 5" })).toBeUndefined();
  });
  it("shows a likely cost and a range", () => {
    expect(promptHint({ ...base, text: "fix the login test" })!.text).toMatch(/^≈ \$\d+\.\d\d · \$\d+\.\d\d–\$\d+\.\d\d$/);
  });
  it("uses first-prompt history before anything is loaded", () => {
    expect(promptHint({ ...base, ctx: 0, lastReplyMs: NaN, text: "hi" })!.text).toContain("$0.2");
  });
  it("grows when a big paste lands", () => {
    const small = promptHint({ ...base, text: "explain this" })!.text;
    const big = promptHint({ ...base, text: "x".repeat(400_000) })!.text;
    expect(textTokens("x".repeat(400_000))).toBe(100_000);
    expect(big).not.toBe(small);
  });
  it("flags an expired cache and a budget it may pass", () => {
    const cold = promptHint({ ...base, lastReplyMs: NOW - 2 * 3600_000, text: "go on" })!;
    expect(cold.text).toContain("cache expired");
    expect(cold.warn).toBe(true);
    const tight = promptHint({ ...base, text: "go on", budgetLeftUsd: 0.05 })!;
    expect(tight.text).toContain("may pass the $0.05 left");
    expect(promptHint({ ...base, text: "go on", budgetLeftUsd: 100 })!.warn).toBe(false);
  });
  it("still shows the certain minimum without history", () => {
    expect(promptHint({ ...base, table: undefined, text: "go on" })!.text).toMatch(/^≥ \$/);
  });
  it("stays quiet for a model it can't price", () => {
    expect(promptHint({ ...base, model: "mystery-1", text: "go on" })).toBeUndefined();
  });
});
