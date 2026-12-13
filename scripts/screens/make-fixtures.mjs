// Builds a synthetic sample project for the website screenshots: a fake HOME
// with Claude Code transcripts and a Codex rollout, and a "shop-api" project
// with a file the agents edited. Nothing here comes from a real session.
//
//   node scripts/screens/make-fixtures.mjs <root>
//
// Writes <root>/home (use as HOME and CODEX_HOME=<root>/home/.codex) and
// <root>/shop-api (cd here before running penny). Times are relative to now,
// so the "this week" and "cache warm" parts always look current.

import fs from "node:fs";
import path from "node:path";

const root = path.resolve(process.argv[2] ?? "");
if (!process.argv[2]) throw new Error("usage: make-fixtures.mjs <root>");
fs.rmSync(root, { recursive: true, force: true });
const home = path.join(root, "home");
const cwd = path.join(root, "shop-api");
const key = cwd.replace(/[^a-zA-Z0-9]/g, "-");
const projDir = path.join(home, ".claude", "projects", key);
fs.mkdirSync(projDir, { recursive: true });
fs.mkdirSync(path.join(cwd, "src"), { recursive: true });

// deterministic "random" so re-recording gives the same pictures
let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const between = (a, b) => Math.round(a + rnd() * (b - a));

const NOW = Date.now();
const MIN = 60_000;
const DAY = 86_400_000;
const iso = (ms) => new Date(ms).toISOString();
// a real transcript's modified time is its last write; usage windows use it
const touch = (f, ms) => fs.utimesSync(f, new Date(ms), new Date(ms));

// ---- the file the agents edited ----------------------------------------
const PAGINATION = [
  "  const limit = Math.min(Number(req.query.limit) || 20, 100);",
  "  const cursor = req.query.cursor ? String(req.query.cursor) : undefined;",
  "  const page = await db.orders.list({ userId: req.user.id, limit, cursor });",
  "  res.json({ orders: page.items, next: page.nextCursor });",
];
const CANCEL = [
  "export async function cancelOrder(req: Request, res: Response) {",
  "  const order = await db.orders.get(req.params.id);",
  "  if (!order || order.userId !== req.user.id) return res.status(404).end();",
  '  if (order.status === "shipped") return res.status(409).json({ error: "already shipped" });',
  '  await db.orders.update(order.id, { status: "cancelled" });',
  "  await payments.refund(order.paymentId, order.total);",
  '  res.json({ ok: true, status: "cancelled" });',
  "}",
];
const REFUND = "  await db.refunds.create({ orderId: order.id, amount: order.total });";
const file = [
  'import type { Request, Response } from "express";',
  'import { db, payments } from "./db";',
  "",
  "export async function listOrders(req: Request, res: Response) {",
  ...PAGINATION,
  "}",
  "",
  ...CANCEL.slice(0, 6),
  REFUND,
  ...CANCEL.slice(6),
];
fs.writeFileSync(path.join(cwd, "src", "orders.ts"), file.join("\n") + "\n");

// ---- Claude Code transcripts --------------------------------------------
function session({ id, start, model, prompts, ctx0 = 18_000, edits = {} }) {
  const lines = [];
  let t = start;
  let ctx = ctx0;
  prompts.forEach((prompt, pi) => {
    lines.push({ type: "user", timestamp: iso(t), cwd, sessionId: id, message: { role: "user", content: prompt } });
    const calls = between(2, 6);
    for (let c = 0; c < calls; c++) {
      t += between(8, 40) * 1000;
      const write = between(1_200, 6_500);
      const content = c === calls - 1 && edits[pi] ? edits[pi] : [];
      lines.push({
        type: "assistant",
        timestamp: iso(t),
        cwd,
        sessionId: id,
        message: {
          id: `${id}-${pi}-${c}`,
          model,
          usage: {
            input_tokens: 6,
            output_tokens: between(250, 2_600),
            cache_read_input_tokens: ctx,
            cache_creation_input_tokens: write,
            cache_creation: { ephemeral_1h_input_tokens: write },
          },
          content,
        },
      });
      ctx += write;
    }
    t += between(2, 12) * MIN;
  });
  const f = path.join(projDir, `${id}.jsonl`);
  fs.writeFileSync(f, lines.map((l) => JSON.stringify(l)).join("\n") + "\n");
  touch(f, Date.parse(lines[lines.length - 1].timestamp));
  return t;
}

const TASKS = [
  "fix the failing checkout test",
  "add input validation to the signup route",
  "why is the orders query slow?",
  "rename userId to customerId in the API types",
  "write tests for the discount code logic",
  "move the email templates into their own folder",
  "add rate limiting to the login endpoint",
  "update the README for the new env vars",
];
const followUps = ["looks good, now handle the edge case", "run the tests again", "can you simplify that?", "commit this"];
const promptsFor = (n) => [TASKS[between(0, TASKS.length - 1)], ...Array.from({ length: n - 1 }, () => followUps[between(0, followUps.length - 1)])];

// older history (8 to 30 days ago): what the forecast learns from
for (let i = 0; i < 26; i++) {
  const model = i % 4 === 3 ? "claude-sonnet-5-5" : "claude-opus-5-5";
  session({ id: `old${String(i).padStart(2, "0")}`, start: NOW - between(8, 30) * DAY, model, prompts: promptsFor(between(4, 9)) });
}

const editTool = (lines) => [{ type: "tool_use", id: "t", name: "Edit", input: { file_path: path.join(cwd, "src", "orders.ts"), old_string: "", new_string: lines.join("\n") } }];

// this week: five finished sessions, two of which wrote src/orders.ts
session({ id: "w1", start: NOW - 5 * DAY, model: "claude-opus-5-5", prompts: ["add pagination to the orders endpoint", "use a cursor instead of an offset"], edits: { 0: editTool(PAGINATION) } });
session({ id: "w2", start: NOW - 4 * DAY, model: "claude-sonnet-5-5", prompts: promptsFor(5) });
session({ id: "w3", start: NOW - 3 * DAY, model: "claude-opus-5-5", prompts: promptsFor(6) });
session({ id: "w4", start: NOW - 2 * DAY, model: "claude-opus-5-5", prompts: promptsFor(4) });
session({ id: "w5", start: NOW - 1 * DAY, model: "claude-sonnet-5-5", prompts: promptsFor(5) });

// the open session: big context, last reply 13 minutes ago (cache warm)
const cancelPrompts = ["let users cancel an order before it ships, with a refund", ...promptsFor(10).slice(1)];
const end = session({ id: "current", start: NOW - 3 * 3600_000, model: "claude-opus-5-5", ctx0: 40_000, prompts: cancelPrompts, edits: { 0: editTool(CANCEL) } });
// shift it so its last reply lands 13 minutes ago
const curFile = path.join(projDir, "current.jsonl");
const shift = NOW - 13 * MIN - end + between(2, 12) * MIN;
const shifted = fs
  .readFileSync(curFile, "utf8")
  .trim()
  .split("\n")
  .map((l) => {
    const o = JSON.parse(l);
    o.timestamp = iso(Date.parse(o.timestamp) + shift);
    return JSON.stringify(o);
  });
fs.writeFileSync(curFile, shifted.join("\n") + "\n");
touch(curFile, Date.parse(JSON.parse(shifted[shifted.length - 1]).timestamp));

// ---- Codex rollout -------------------------------------------------------
const cStart = NOW - 2 * 3600_000;
const d = new Date(cStart);
const codexDir = path.join(home, ".codex", "sessions", String(d.getFullYear()), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0"));
fs.mkdirSync(codexDir, { recursive: true });
const nowS = Math.floor(NOW / 1000);
const codex = [
  { timestamp: iso(cStart), type: "session_meta", payload: { id: "codex-1", cwd } },
  { timestamp: iso(cStart), type: "turn_context", payload: { model: "gpt-5.5-codex", cwd } },
  { timestamp: iso(cStart + 1000), type: "event_msg", payload: { type: "user_message", message: "create a refund record when an order is cancelled" } },
  {
    timestamp: iso(cStart + 60_000),
    type: "response_item",
    payload: { type: "custom_tool_call", name: "apply_patch", input: `*** Begin Patch\n*** Update File: src/orders.ts\n@@\n+${REFUND}\n*** End Patch` },
  },
  {
    timestamp: iso(cStart + 90_000),
    type: "event_msg",
    payload: {
      type: "token_count",
      info: { total_token_usage: { input_tokens: 182_400, cached_input_tokens: 151_000, output_tokens: 8_900 } },
      rate_limits: {
        plan_type: "plus",
        primary: { used_percent: 64, window_minutes: 300, resets_at: nowS + 2 * 3600 + 8 * 60 },
        secondary: { used_percent: 23, window_minutes: 10080, resets_at: nowS + 4 * 86400 },
      },
    },
  },
];
fs.writeFileSync(path.join(codexDir, "rollout-codex-1.jsonl"), codex.map((l) => JSON.stringify(l)).join("\n") + "\n");

console.log(`fixtures in ${root}`);
