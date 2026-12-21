import { describe, expect, it } from "vitest";
import { contextPrice } from "../src/forecast/forecast.js";
import { logFromSession } from "../src/forecast/history.js";
import { buildHourTable, hourSamples, lastHourSpend, nextHour, type HourSample, type SessionLog } from "../src/forecast/nextHour.js";

const OPUS = "claude-opus-5-5";
const MIN = 60_000;
const call = (min: number, cost = 1, ctx = 100_000) => ({ ts: min * MIN, cost, ctx, model: OPUS });
/** A call and a prompt every `step` minutes. */
const steady = (until: number, step = 10): SessionLog => {
  const at = Array.from({ length: Math.floor(until / step) + 1 }, (_, i) => i * step);
  return { prompts: at.map((m) => m * MIN), calls: at.map((m) => call(m + 1)) };
};

describe("hourSamples", () => {
  it("counts only prompts followed by a full hour of work", () => {
    // prompts at 0..120; the first has nothing loaded, and only those before
    // minute 61 still have activity more than an hour later
    const plain = hourSamples(steady(120)).filter((s) => s.kind === "plain");
    expect(plain).toHaveLength(6);
    // six $1 calls land in each hour
    expect(Math.exp(plain[0].r) * Math.sqrt(contextPrice(OPUS, 100_000))).toBeCloseTo(6);
  });
  it("skips hours with a pause over 30 minutes", () => {
    expect(hourSamples(steady(160, 40))).toHaveLength(0);
    expect(hourSamples(steady(160, 20)).length).toBeGreaterThan(0);
  });
  it("skips sessions that stopped within the hour", () => {
    expect(hourSamples(steady(50))).toHaveLength(0);
  });
});

describe("lastHourSpend", () => {
  it("scales a short session up to an hour, and ignores one that just started", () => {
    const log = { prompts: [0], calls: [call(1), call(20)] };
    expect(lastHourSpend(log, 30 * MIN)).toBeCloseTo(4);
    expect(lastHourSpend(log, 10 * MIN)).toBeUndefined();
  });
  it("is undefined after an idle hour", () => {
    expect(lastHourSpend({ prompts: [0], calls: [call(1)] }, 120 * MIN)).toBeUndefined();
  });
});

describe("nextHour", () => {
  const empty = buildHourTable([]);
  it("works with no history, and says whose sessions it learned from", () => {
    const b = nextHour(OPUS, 100_000, undefined, empty)!;
    expect(b.low).toBeLessThan(b.typical);
    expect(b.typical).toBeLessThan(b.high);
    expect(b.basis).toContain("other developers");
  });
  it("costs more with more loaded, but less than in proportion", () => {
    const small = nextHour(OPUS, 100_000, undefined, empty)!;
    const big = nextHour(OPUS, 400_000, undefined, empty)!;
    expect(big.typical / small.typical).toBeCloseTo(2);
  });
  it("moves toward your own hours as they add up", () => {
    const own = (n: number): HourSample[] => Array.from({ length: n }, () => ({ kind: "plain", r: 6 }));
    const at = (n: number) => buildHourTable(own(n)).plain.p50;
    expect(at(20)).toBeGreaterThan(at(0));
    expect(at(500)).toBeCloseTo(6);
  });
  it("never goes below re-sending the context once, and needs something loaded", () => {
    const cheap = buildHourTable(Array.from({ length: 5000 }, () => ({ kind: "plain" as const, r: -20 })));
    expect(nextHour(OPUS, 100_000, undefined, cheap)!.low).toBe(contextPrice(OPUS, 100_000));
    expect(nextHour(OPUS, 0, undefined, empty)).toBeUndefined();
  });
});

describe("logFromSession", () => {
  const line = (o: object) => JSON.stringify(o);
  const reply = (id: string, ts: string) =>
    line({ type: "assistant", timestamp: ts, message: { id, model: OPUS, usage: { input_tokens: 10, output_tokens: 5, cache_read_input_tokens: 1000 } } });
  it("counts each reply once and keeps subagent spend out of the context size", () => {
    const main = [
      line({ type: "user", timestamp: "2026-01-01T00:00:00Z", message: { content: "fix it" } }),
      reply("a", "2026-01-01T00:01:00Z"),
      reply("a", "2026-01-01T00:01:01Z"),
    ].join("\n");
    const log = logFromSession(main, [reply("s", "2026-01-01T00:00:30Z")]);
    expect(log.prompts).toHaveLength(1);
    expect(log.calls.map((c) => c.ctx)).toEqual([0, 1010]);
    expect(log.calls.every((c) => c.cost > 0)).toBe(true);
  });
});
