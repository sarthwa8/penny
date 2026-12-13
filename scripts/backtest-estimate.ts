// Phase 0 backtest for a "what will this prompt cost?" forecast.
//
// Reads local Claude Code transcripts, splits them into turns (one real user
// prompt + everything the agent did until the next one, subagents included),
// then replays history in time order: each turn is "predicted" using only the
// turns before it, and we score how honest each predictor's range was.
//
// Prints aggregate numbers only, never prompt text.
//   npx tsx scripts/backtest-estimate.ts

import fs from "node:fs";
import path from "node:path";
import { claudeDir } from "../src/agents/claude.js";
import { costUSD, resolveRate, usageFromApi } from "../src/cost/pricing.js";

interface Turn {
  ts: number;
  repo: string;
  session: string;
  model: string;
  promptLen: number;
  verb: string;
  ctx: number; // context tokens already loaded when the prompt was sent
  idleMin: number; // minutes since the agent's last reply (Infinity for the first turn)
  cost: number;
  firstCallWrite: number; // cache-write tokens on the turn's first model call
  firstCallRead: number;
}

const VERBS: [string, RegExp][] = [
  ["explain", /^(why|what|how|explain|can you explain|is there|does|do you|tell me)/i],
  ["fix", /\b(fix|bug|error|broken|fails?|issue|crash)\b/i],
  ["build", /\b(build|create|make|add|implement|write|generate)\b/i],
  ["change", /\b(change|update|refactor|rename|move|remove|replace|improve|redesign)\b/i],
];
const verbOf = (p: string) => VERBS.find(([, re]) => re.test(p))?.[0] ?? "other";

function promptText(content: unknown): string | undefined {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return undefined;
  if (content.some((b) => b?.type === "tool_result")) return undefined;
  const t = content.filter((b) => b?.type === "text").map((b) => b.text ?? "").join("\n");
  return t || undefined;
}
const isRealPrompt = (t: string) => t.trim().length > 0 && !t.trimStart().startsWith("<") && !t.startsWith("Caveat:");

function* records(file: string): Generator<Record<string, any>> {
  for (const line of fs.readFileSync(file, "utf8").split("\n")) {
    if (!line.includes('"type":"assistant"') && !line.includes('"type":"user"')) continue;
    try {
      yield JSON.parse(line);
    } catch {}
  }
}

function usageCost(model: string, u: Record<string, number>) {
  return costUSD(model, usageFromApi(u));
}

function parseSession(file: string, repo: string, subFiles: string[]): Turn[] {
  const turns: Turn[] = [];
  const seen = new Set<string>();
  let cur: Turn | undefined;
  let lastCtx = 0;
  let lastReplyTs = NaN;
  let firstCallPending = false;
  const session = path.basename(file, ".jsonl");

  for (const o of records(file)) {
    const msg = o.message;
    if (!msg || o.isSidechain) continue;
    const ts = Date.parse(o.timestamp ?? "");
    if (o.type === "user" && !o.isMeta) {
      const p = promptText(msg.content);
      if (!p || !isRealPrompt(p)) continue;
      cur = {
        ts,
        repo,
        session,
        model: "",
        promptLen: p.length,
        verb: verbOf(p.trim()),
        ctx: lastCtx,
        idleMin: Number.isFinite(lastReplyTs) ? (ts - lastReplyTs) / 60000 : Infinity,
        cost: 0,
        firstCallWrite: 0,
        firstCallRead: 0,
      };
      turns.push(cur);
      firstCallPending = true;
      continue;
    }
    if (o.type !== "assistant" || !msg.usage || !cur) continue;
    if (msg.id && seen.has(msg.id)) continue;
    if (msg.id) seen.add(msg.id);
    const u = msg.usage;
    const model = String(msg.model ?? "");
    if (!resolveRate(model)) continue;
    cur.model ||= model;
    cur.cost += usageCost(model, u);
    if (firstCallPending) {
      cur.firstCallWrite = u.cache_creation_input_tokens ?? 0;
      cur.firstCallRead = u.cache_read_input_tokens ?? 0;
      firstCallPending = false;
    }
    lastCtx = (u.input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0);
    lastReplyTs = ts;
  }

  // Subagent spend belongs to whichever turn was running when it happened.
  for (const sf of subFiles) {
    const sseen = new Set<string>();
    for (const o of records(sf)) {
      const msg = o.message;
      if (o.type !== "assistant" || !msg?.usage) continue;
      if (msg.id && sseen.has(msg.id)) continue;
      if (msg.id) sseen.add(msg.id);
      const ts = Date.parse(o.timestamp ?? "");
      const t = [...turns].reverse().find((x) => x.ts <= ts);
      if (t && resolveRate(String(msg.model ?? ""))) t.cost += usageCost(String(msg.model), msg.usage);
    }
  }
  return turns.filter((t) => t.model && t.cost > 0);
}

function loadTurns(): Turn[] {
  const root = path.join(claudeDir(), "projects");
  const out: Turn[] = [];
  for (const proj of fs.readdirSync(root)) {
    const dir = path.join(root, proj);
    if (!fs.statSync(dir).isDirectory()) continue;
    for (const f of fs.readdirSync(dir)) {
      if (!f.endsWith(".jsonl")) continue;
      const subDir = path.join(dir, path.basename(f, ".jsonl"), "subagents");
      const subs = fs.existsSync(subDir) ? fs.readdirSync(subDir).filter((x) => x.endsWith(".jsonl")).map((x) => path.join(subDir, x)) : [];
      out.push(...parseSession(path.join(dir, f), proj, subs));
    }
  }
  return out.sort((a, b) => a.ts - b.ts);
}

// ---- stats helpers ----
const quantile = (xs: number[], q: number) => {
  const s = [...xs].sort((a, b) => a - b);
  const i = (s.length - 1) * q;
  const lo = Math.floor(i);
  return s[lo] + (s[Math.ceil(i)] - s[lo]) * (i - lo);
};
const median = (xs: number[]) => quantile(xs, 0.5);
function spearman(a: number[], b: number[]) {
  const rank = (xs: number[]) => {
    const idx = xs.map((x, i) => [x, i] as const).sort((p, q) => p[0] - q[0]);
    const r = new Array(xs.length);
    idx.forEach(([, i], k) => (r[i] = k));
    return r as number[];
  };
  const ra = rank(a), rb = rank(b);
  const n = a.length, ma = (n - 1) / 2;
  let num = 0, da = 0, db = 0;
  for (let i = 0; i < n; i++) {
    num += (ra[i] - ma) * (rb[i] - ma);
    da += (ra[i] - ma) ** 2;
    db += (rb[i] - ma) ** 2;
  }
  return num / Math.sqrt(da * db);
}

// The context you already carry, priced at the cache-read rate: the cheapest
// possible cost of sending one more turn in this session.
const ctxPrice = (t: Turn) => (t.ctx * (resolveRate(t.model)?.cacheRead ?? 0)) / 1e6;

const COLD_MIN = 60; // Claude Code's prompt cache lives ~1 hour (measured below)

type Pred = { p10: number; p50: number; p80: number; p90: number } | undefined;
const MIN = 20;
const fromSample = (xs: number[], scale = 1): Pred =>
  xs.length < MIN ? undefined : { p10: quantile(xs, 0.1) * scale, p50: median(xs) * scale, p80: quantile(xs, 0.8) * scale, p90: quantile(xs, 0.9) * scale };

const PREDICTORS: Record<string, (t: Turn, past: Turn[]) => Pred> = {
  "everything before (baseline)": (_t, past) => fromSample(past.map((p) => p.cost)),
  "same repo": (t, past) => {
    const r = past.filter((p) => p.repo === t.repo);
    return fromSample((r.length >= MIN ? r : past).map((p) => p.cost));
  },
  "similar prompts (repo, kind, size)": (t, past) => {
    const lenB = (n: number) => (n < 80 ? 0 : n < 400 ? 1 : 2);
    const ctxB = (n: number) => (n === 0 ? 0 : n < 60e3 ? 1 : 2);
    const tiers = [
      past.filter((p) => p.repo === t.repo && p.verb === t.verb && ctxB(p.ctx) === ctxB(t.ctx)),
      past.filter((p) => p.verb === t.verb && ctxB(p.ctx) === ctxB(t.ctx) && lenB(p.promptLen) === lenB(t.promptLen)),
      past.filter((p) => p.verb === t.verb && ctxB(p.ctx) === ctxB(t.ctx)),
      past.filter((p) => ctxB(p.ctx) === ctxB(t.ctx)),
      past,
    ];
    return fromSample((tiers.find((x) => x.length >= MIN) ?? past).map((p) => p.cost));
  },
  "context × multiple, aware of a cold cache": (t, past) => {
    if (t.ctx === 0) return fromSample(past.filter((p) => p.ctx === 0).map((p) => p.cost));
    const cold = (x: Turn) => x.idleMin >= COLD_MIN;
    let ref = past.filter((p) => p.ctx > 0 && cold(p) === cold(t));
    if (ref.length < MIN) ref = past.filter((p) => p.ctx > 0);
    return fromSample(ref.map((p) => p.cost / ctxPrice(p)), ctxPrice(t));
  },
  "…cold cache + same model": (t, past) => {
    if (t.ctx === 0) return fromSample(past.filter((p) => p.ctx === 0).map((p) => p.cost));
    const cold = (x: Turn) => x.idleMin >= COLD_MIN;
    const tiers = [
      past.filter((p) => p.ctx > 0 && cold(p) === cold(t) && p.model === t.model),
      past.filter((p) => p.ctx > 0 && cold(p) === cold(t)),
      past.filter((p) => p.ctx > 0),
    ];
    return fromSample((tiers.find((x) => x.length >= MIN) ?? tiers[2]).map((p) => p.cost / ctxPrice(p)), ctxPrice(t));
  },
  "…cold cache + same kind of prompt": (t, past) => {
    if (t.ctx === 0) return fromSample(past.filter((p) => p.ctx === 0).map((p) => p.cost));
    const cold = (x: Turn) => x.idleMin >= COLD_MIN;
    const tiers = [
      past.filter((p) => p.ctx > 0 && cold(p) === cold(t) && p.verb === t.verb),
      past.filter((p) => p.ctx > 0 && cold(p) === cold(t)),
      past.filter((p) => p.ctx > 0),
    ];
    return fromSample((tiers.find((x) => x.length >= MIN) ?? tiers[2]).map((p) => p.cost / ctxPrice(p)), ctxPrice(t));
  },
  "context × your usual multiple": (t, past) => {
    if (t.ctx === 0) return fromSample(past.filter((p) => p.ctx === 0).map((p) => p.cost));
    const ratios = past.filter((p) => p.ctx > 0).map((p) => p.cost / ctxPrice(p));
    return fromSample(ratios, ctxPrice(t));
  },
};

function main() {
  const turns = loadTurns();
  const total = turns.reduce((s, t) => s + t.cost, 0);
  const costs = turns.map((t) => t.cost);
  console.log(`\nTurns: ${turns.length} across ${new Set(turns.map((t) => t.session)).size} sessions, ${new Set(turns.map((t) => t.repo)).size} repos`);
  console.log(`Priced at API rates: total $${total.toFixed(2)}`);
  console.log(
    `Cost per prompt: median $${median(costs).toFixed(3)}, p80 $${quantile(costs, 0.8).toFixed(2)}, p95 $${quantile(costs, 0.95).toFixed(2)}, max $${Math.max(...costs).toFixed(2)}`,
  );
  const top = [...costs].sort((a, b) => b - a);
  const top10 = top.slice(0, Math.ceil(costs.length * 0.1)).reduce((s, x) => s + x, 0);
  console.log(`Most expensive 10% of prompts = ${((top10 / total) * 100).toFixed(0)}% of all spend`);

  const byModel: Record<string, number[]> = {};
  for (const t of turns.filter((x) => x.ctx > 0)) (byModel[t.model] ??= []).push(t.cost / ctxPrice(t));
  console.log(`\nCost multiple (prompt cost ÷ context price) by model:`);
  for (const [m, r] of Object.entries(byModel).sort((a, b) => b[1].length - a[1].length))
    if (r.length >= 10) console.log(`  ${m.padEnd(28)} n=${String(r.length).padStart(4)}  median ×${median(r).toFixed(1)}  p90/p50 ×${(quantile(r, 0.9) / median(r)).toFixed(1)}`);

  // --- the known floor ---
  const withCtx = turns.filter((t) => t.ctx > 0);
  const floorHeld = withCtx.filter((t) => t.cost >= ctxPrice(t) * 0.999).length;
  console.log(`\nKnown floor (context already loaded × cache-read price):`);
  console.log(`  actual ≥ floor on ${floorHeld}/${withCtx.length} follow-up prompts (${((floorHeld / withCtx.length) * 100).toFixed(0)}%)`);
  console.log(`  floor as a share of the prompt's actual cost: median ${(median(withCtx.map((t) => ctxPrice(t) / t.cost)) * 100).toFixed(0)}%`);

  // --- cold cache: does the first call after a pause re-write the context? ---
  console.log(`\nCache after a pause (share of context re-written on the first call):`);
  const buckets: [string, (m: number) => boolean][] = [
    ["< 5 min", (m) => m < 5],
    ["5–60 min", (m) => m >= 5 && m < 60],
    ["> 60 min", (m) => m >= 60 && Number.isFinite(m)],
  ];
  for (const [label, f] of buckets) {
    const b = withCtx.filter((t) => f(t.idleMin) && t.firstCallWrite + t.firstCallRead > 0);
    if (!b.length) continue;
    const share = median(b.map((t) => t.firstCallWrite / (t.firstCallWrite + t.firstCallRead)));
    const cost = median(b.map((t) => t.cost));
    console.log(`  ${label.padEnd(9)} n=${String(b.length).padStart(4)}  re-written ${(share * 100).toFixed(0).padStart(3)}%  median prompt $${cost.toFixed(3)}`);
  }

  const coldTurns = withCtx.filter((t) => t.idleMin >= COLD_MIN);
  const penalty = coldTurns.map((t) => (t.firstCallWrite * ((resolveRate(t.model)?.cacheWrite1h ?? 0) - (resolveRate(t.model)?.cacheRead ?? 0))) / 1e6);
  if (penalty.length)
    console.log(`  extra paid just to re-load context after >${COLD_MIN} min away: median $${median(penalty).toFixed(2)}, total $${penalty.reduce((a, b) => a + b, 0).toFixed(2)} (${((penalty.reduce((a, b) => a + b, 0) / total) * 100).toFixed(0)}% of all spend)`);

  // --- predictors ---
  console.log(`\nBacktest (each prompt predicted only from earlier ones; first ${MIN * 2} skipped):`);
  console.log(`  ${"predictor".padEnd(42)} ${"n".padStart(4)}  rank-corr  typical miss  in p10–p90  under p80  p80/p50`);
  for (const [name, fn] of Object.entries(PREDICTORS)) {
    const act: number[] = [], mid: number[] = [], miss: number[] = [], width: number[] = [];
    let inside = 0, under80 = 0;
    for (let i = MIN * 2; i < turns.length; i++) {
      const p = fn(turns[i], turns.slice(0, i));
      if (!p || p.p50 <= 0) continue;
      const a = turns[i].cost;
      act.push(a);
      mid.push(p.p50);
      miss.push(Math.exp(Math.abs(Math.log(a / p.p50))));
      width.push(p.p80 / p.p50);
      if (a >= p.p10 && a <= p.p90) inside++;
      if (a <= p.p80) under80++;
    }
    const n = act.length;
    console.log(
      `  ${name.padEnd(42)} ${String(n).padStart(4)}  ${spearman(mid, act).toFixed(2).padStart(9)}  ${("×" + median(miss).toFixed(1)).padStart(12)}  ${((inside / n) * 100).toFixed(0).padStart(9)}%  ${((under80 / n) * 100).toFixed(0).padStart(8)}%  ${("×" + median(width).toFixed(1)).padStart(7)}`,
    );
  }
  console.log(
    `\nGo/no-go: in p10–p90 ≥ 70% (an honest 80% range covers ~80%), and p80/p50 under ×5.\nrank-corr: how well the typical figure orders prompts by cost (the agent-self-estimate paper peaked at 0.39).`,
  );
}

main();
