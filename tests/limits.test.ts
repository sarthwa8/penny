import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { changed, limitSample, readLimitSamples } from "../src/limits/record.js";

const input = {
  session_id: "s1",
  model: { id: "claude-opus-5-5" },
  cost: { total_cost_usd: 1.234567891 },
  rate_limits: { five_hour: { used_percentage: 23.5, resets_at: 1738425600 }, seven_day: { used_percentage: 41.2, resets_at: 1738857600 } },
};

describe("limit samples", () => {
  it("reads both windows and the session's cost", () => {
    const s = limitSample(input, 1.5, 1000)!;
    expect(s).toEqual({
      ts: 1000,
      session: "s1",
      model: "claude-opus-5-5",
      sessionUsd: 1.5,
      ccSessionUsd: 1.234568,
      fiveHour: { pct: 23.5, resetsAt: 1738425600 },
      sevenDay: { pct: 41.2, resetsAt: 1738857600 },
    });
  });

  it("is nothing for API-key users, who get no rate_limits", () => {
    expect(limitSample({ session_id: "s1" }, 3)).toBeUndefined();
    expect(limitSample({ rate_limits: { five_hour: { used_percentage: "x" } } }, 3)).toBeUndefined();
  });

  it("keeps only lines that say something new", () => {
    const a = limitSample(input, 1.5, 0)!;
    expect(changed(undefined, a)).toBe(true);
    expect(changed(a, { ...a, ts: 60_000 })).toBe(false);
    expect(changed(a, { ...a, ts: 60_000, sessionUsd: 1.6 })).toBe(true);
    expect(changed(a, { ...a, fiveHour: { pct: 24, resetsAt: a.fiveHour!.resetsAt } })).toBe(true);
    expect(changed(a, { ...a, ts: 16 * 60_000 })).toBe(true);
  });

  it("reads back what was written, skipping torn lines", () => {
    const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "penny-")), "limits.jsonl");
    fs.writeFileSync(f, JSON.stringify(limitSample(input, 1, 5)) + "\n{torn\n");
    expect(readLimitSamples(f)).toHaveLength(1);
  });
});
