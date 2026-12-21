import { describe, expect, it } from "vitest";
import { costUSD, usageFromApi } from "../src/cost/pricing.js";
import { buildTable, contextPrice, floorCost, forecast, isCold, MIN_SAMPLES, type SessionState, type Turn } from "../src/forecast/forecast.js";
import { projectKey, sessionStateFromText, turnsFromSession } from "../src/forecast/history.js";
import { money } from "../src/forecast/commands.js";
import { renderStatusLine } from "../src/claudecode/guard.js";

const OPUS = "claude-opus-5-5"; // $4 in, $20 out, $0.20 cache read, $5 5m write, $8 1h write
const SONNET = "claude-sonnet-5-5"; // $2 in, $0.10 cache read

describe("1-hour cache writes", () => {
  it("are priced at 2x input, 5-minute writes at 1.25x", () => {
    const fiveMin = costUSD(OPUS, { inputTokens: 0, outputTokens: 0, cacheWriteTokens: 1e6 });
    const oneHour = costUSD(OPUS, { inputTokens: 0, outputTokens: 0, cacheWriteTokens: 1e6, cacheWrite1hTokens: 1e6 });
    expect(fiveMin).toBeCloseTo(5, 9);
    expect(oneHour).toBeCloseTo(8, 9);
  });

  it("reads the split from Claude Code's usage object", () => {
    const u = usageFromApi({
      input_tokens: 10,
      output_tokens: 20,
      cache_read_input_tokens: 30,
      cache_creation_input_tokens: 100,
      cache_creation: { ephemeral_1h_input_tokens: 60, ephemeral_5m_input_tokens: 40 },
    });
    expect(u).toEqual({ inputTokens: 10, outputTokens: 20, cacheReadTokens: 30, cacheWriteTokens: 100, cacheWrite1hTokens: 60 });
  });
});

const turn = (over: Partial<Turn>): Turn => ({ ts: 0, repo: "r", model: OPUS, ctx: 100_000, cold: false, cost: 1, ...over });

describe("buildTable", () => {
  it("needs enough samples before it will learn a range", () => {
    const few = Array.from({ length: MIN_SAMPLES - 1 }, () => turn({}));
    expect(buildTable(few).multiples[OPUS]).toBeUndefined();
    const enough = Array.from({ length: MIN_SAMPLES }, () => turn({}));
    expect(buildTable(enough).multiples[OPUS]?.warm?.n).toBe(MIN_SAMPLES);
  });

  it("learns cost as a multiple of the context price, per model, warm and cold apart", () => {
    const price = contextPrice(OPUS, 100_000); // 100k × $0.20/M = $0.02
    const warm = Array.from({ length: 20 }, (_, i) => turn({ cost: price * (i + 1) }));
    const cold = Array.from({ length: 20 }, () => turn({ cold: true, cost: price * 50 }));
    const t = buildTable([...warm, ...cold]);
    expect(t.multiples[OPUS].warm!.p50).toBeCloseTo(10.5, 6);
    expect(t.multiples[OPUS].cold!.p50).toBeCloseTo(50, 6);
    expect(t.multiples["*"].warm!.n).toBe(20);
  });

  it("keeps first prompts separate, by repo and pooled", () => {
    const t = buildTable(Array.from({ length: 20 }, () => turn({ ctx: 0, cost: 3 })));
    expect(t.firstPrompt.r.p50).toBe(3);
    expect(t.firstPrompt["*"].n).toBe(20);
  });
});

describe("forecast", () => {
  const now = Date.parse("2026-12-13T12:00:00Z");
  const state = (over: Partial<SessionState> = {}): SessionState => ({
    model: OPUS,
    repo: "r",
    ctx: 200_000,
    lastReplyMs: now - 10 * 60_000,
    cacheTtlMin: 60,
    ...over,
  });

  it("knows when the cache has expired", () => {
    expect(isCold(state(), now)).toBe(false);
    expect(isCold(state({ lastReplyMs: now - 61 * 60_000 }), now)).toBe(true);
    expect(isCold(state({ cacheTtlMin: 5 }), now)).toBe(true);
  });

  it("floor is a cache read when warm and a full 1-hour re-write when cold", () => {
    expect(floorCost(state(), false)).toBeCloseTo(200_000 * 0.2e-6, 9);
    expect(floorCost(state(), true)).toBeCloseTo(200_000 * 8e-6, 9);
    expect(floorCost(state({ cacheTtlMin: 5 }), true)).toBeCloseTo(200_000 * 5e-6, 9);
  });

  it("reports minutes left on a warm cache", () => {
    expect(forecast(state(), undefined, now).minutesLeft).toBe(50);
    expect(forecast(state({ lastReplyMs: now - 2 * 3600_000 }), undefined, now).minutesLeft).toBeUndefined();
  });

  it("scales the model's own multiples by this session's context price", () => {
    const price100k = contextPrice(OPUS, 100_000);
    const table = buildTable(Array.from({ length: 20 }, () => turn({ cost: price100k * 10 })));
    const f = forecast(state(), table, now);
    expect(f.next!.typical).toBeCloseTo(contextPrice(OPUS, 200_000) * 10, 9);
    expect(f.next!.basis).toContain(OPUS);
  });

  it("never forecasts below the floor", () => {
    const table = buildTable(Array.from({ length: 20 }, () => turn({ cost: 1e-9 })));
    const f = forecast(state(), table, now);
    expect(f.next!.low).toBeCloseTo(f.floor, 12);
    expect(f.next!.typical).toBeCloseTo(f.floor, 12);
  });

  it("falls back to all models when this model has too little history", () => {
    const table = buildTable(Array.from({ length: 20 }, () => turn({ model: SONNET, cost: contextPrice(SONNET, 100_000) * 4 })));
    const f = forecast(state(), table, now);
    expect(f.next!.basis).toContain("across your models");
    expect(f.next!.typical).toBeCloseTo(contextPrice(OPUS, 200_000) * 4, 9);
  });

  it("after a break, the minimum stays a cache read and the re-load cost is reported apart", () => {
    const cold = state({ lastReplyMs: now - 3 * 3600_000 });
    const f = forecast(cold, undefined, now);
    expect(f.cold).toBe(true);
    expect(f.floor).toBeCloseTo(floorCost(cold, false), 12);
    expect(f.reload).toBeCloseTo(floorCost(cold, true), 12);
    expect(forecast(state(), undefined, now).reload).toBeUndefined();
  });

  it("after a break with only warm history, adds the re-load cost to the warm range", () => {
    const price100k = contextPrice(OPUS, 100_000);
    const table = buildTable(Array.from({ length: 20 }, (_, i) => turn({ cost: price100k * (5 + i) })));
    const cold = state({ lastReplyMs: now - 3 * 3600_000 });
    const f = forecast(cold, table, now);
    const reload = floorCost(cold, true) - floorCost(cold, false);
    expect(f.next!.typical).toBeCloseTo(table.multiples[OPUS].warm!.p50 * contextPrice(OPUS, 200_000) + reload, 9);
    expect(f.next!.high).toBeGreaterThan(f.next!.low);
    // the low end allows for the cache having survived the break
    expect(f.next!.low).toBeCloseTo(table.multiples[OPUS].warm!.p10 * contextPrice(OPUS, 200_000), 9);
    expect(f.next!.basis).toBe(`20 past prompts on ${OPUS}`);
  });

  it("uses first-prompt history for an empty session", () => {
    const table = buildTable(Array.from({ length: 20 }, () => turn({ ctx: 0, cost: 2 })));
    const f = forecast(state({ ctx: 0 }), table, now);
    expect(f.next?.typical).toBe(2);
    expect(f.floor).toBe(0);
  });
});

// A tiny Claude Code transcript: two prompts, a subagent call during the second.
const line = (o: object) => JSON.stringify(o);
const reply = (id: string, ts: string, u: object) =>
  line({ type: "assistant", timestamp: ts, message: { id, model: OPUS, usage: u, content: [] } });
const prompt = (ts: string, text: string) => line({ type: "user", timestamp: ts, message: { content: text } });
const TRANSCRIPT = [
  prompt("2026-12-13T10:00:00Z", "add a login page"),
  reply("a1", "2026-12-13T10:00:30Z", { input_tokens: 10, output_tokens: 1000, cache_read_input_tokens: 0, cache_creation_input_tokens: 50_000, cache_creation: { ephemeral_1h_input_tokens: 50_000 } }),
  reply("a1", "2026-12-13T10:00:30Z", { input_tokens: 10, output_tokens: 1000, cache_read_input_tokens: 0, cache_creation_input_tokens: 50_000, cache_creation: { ephemeral_1h_input_tokens: 50_000 } }), // streamed duplicate
  line({ type: "user", timestamp: "2026-12-13T10:01:00Z", message: { content: [{ type: "tool_result", content: "ok" }] } }),
  prompt("2026-12-13T12:00:00Z", "now fix the tests"),
  reply("a2", "2026-12-13T12:00:40Z", { input_tokens: 5, output_tokens: 500, cache_read_input_tokens: 0, cache_creation_input_tokens: 51_000, cache_creation: { ephemeral_1h_input_tokens: 51_000 } }),
].join("\n");
const SUBAGENT = reply("s1", "2026-12-13T12:00:20Z", { input_tokens: 1000, output_tokens: 1000, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 });

describe("turnsFromSession", () => {
  const turns = turnsFromSession(TRANSCRIPT, "r", [SUBAGENT]);

  it("splits on real prompts only, and counts a streamed reply once", () => {
    expect(turns).toHaveLength(2);
    const first = (10 * 4 + 1000 * 20 + 50_000 * 8) / 1e6;
    expect(turns[0].cost).toBeCloseTo(first, 9);
    expect(turns[0].ctx).toBe(0);
  });

  it("records the context carried into a follow-up and whether the cache had expired", () => {
    expect(turns[1].ctx).toBe(50_010);
    expect(turns[1].cold).toBe(true); // two hours after the last reply, on a 1-hour cache
  });

  it("adds subagent spend to the turn that was running", () => {
    const own = (5 * 4 + 500 * 20 + 51_000 * 8) / 1e6;
    const sub = (1000 * 4 + 1000 * 20) / 1e6;
    expect(turns[1].cost).toBeCloseTo(own + sub, 9);
  });
});

describe("sessionStateFromText", () => {
  it("takes the last reply's context, model and cache lifetime", () => {
    const s = sessionStateFromText(TRANSCRIPT, "r")!;
    expect(s).toMatchObject({ model: OPUS, ctx: 51_005, cacheTtlMin: 60 });
    expect(s.lastReplyMs).toBe(Date.parse("2026-12-13T12:00:40Z"));
  });

  it("reads spaced JSON as well as Claude Code's compact form", () => {
    const spaced = TRANSCRIPT.split("\n").map((l) => JSON.stringify(JSON.parse(l), null, 1).replace(/\n\s*/g, " ")).join("\n");
    expect(sessionStateFromText(spaced, "r")?.ctx).toBe(51_005);
  });

  it("is undefined when there are no replies yet", () => {
    expect(sessionStateFromText(prompt("2026-12-13T10:00:00Z", "hi"), "r")).toBeUndefined();
  });
});

describe("helpers", () => {
  it("matches Claude Code's project folder naming", () => {
    expect(projectKey("/Users/me/My App.v2")).toBe("-Users-me-My-App-v2");
  });

  it("formats money for a glance", () => {
    expect(money(0.004)).toBe("<$0.01");
    expect(money(0.853)).toBe("$0.85");
    expect(money(19.4)).toBe("$19");
  });
});

describe("status line", () => {
  const base = { costUsd: 12.4, contextTokens: 237_000, unpricedModels: [] };
  it("shows the floor, cache time left and the likely cost when warm", () => {
    const line = renderStatusLine(base, undefined, { color: false, forecast: { cold: false, minutesLeft: 48, floor: 0.047, likely: 0.85 } });
    expect(line).toBe("◆ penny · $12.40 session · ctx 237k · next ≥$0.05 · cache 48m · likely $0.85");
  });

  it("flags a cold cache", () => {
    const line = renderStatusLine(base, undefined, { color: false, forecast: { cold: true, floor: 0.05, reload: 1.9 } });
    expect(line).toContain("cache cold · re-load ~$1.90");
  });
});

describe("the prompt's wording", () => {
  const state: SessionState = { model: OPUS, repo: "r", ctx: 100_000, lastReplyMs: 0, cacheTtlMin: 60 };
  // 40 past prompts: what each cost, and how its wording read (×0.5 … ×2)
  const past = Array.from({ length: 40 }, (_, i) => {
    const words = [0.5, 1, 1, 2][i % 4];
    return turn({ cost: 0.5 * words * (1 + (i % 5) / 10), words });
  });
  const table = buildTable(past);

  it("learns a second table with the wording divided out", () => {
    expect(table.wordMultiples?.[OPUS]?.warm?.n).toBe(40);
    // what's left once the wording is known spreads less than the raw costs
    const raw = table.multiples[OPUS]!.warm!;
    const left = table.wordMultiples![OPUS]!.warm!;
    expect(left.p90 / left.p10).toBeLessThan(raw.p90 / raw.p10);
  });

  it("prices a sweeping change above a greeting, and keeps the same minimum", () => {
    const hello = forecast(state, table, 1000, "Hello, Claude");
    const big = forecast(state, table, 1000, "implement auth across the whole codebase, with tests, and run them");
    expect(big.next!.typical).toBeGreaterThan(hello.next!.typical * 2.5);
    expect(big.floor).toBe(hello.floor);
    expect(big.next!.words).toBeGreaterThan(1);
  });

  it("without a prompt is the usual forecast, and ignores whitespace", () => {
    const plain = forecast(state, table, 1000);
    expect(plain.next!.words).toBeUndefined();
    expect(forecast(state, table, 1000, "   ").next).toEqual(plain.next);
  });

  it("is ignored by a table learned before words were kept", () => {
    const { wordMultiples: _drop, ...old } = table;
    expect(forecast(state, old, 1000, "fix everything").next).toEqual(forecast(state, old, 1000).next);
  });
});
