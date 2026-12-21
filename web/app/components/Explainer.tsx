"use client";

// The five questions Penny answers, each with its real output as text (run
// on the synthetic sample project "shop-api"), so it stays sharp and readable
// on a phone. Output strings use <b> (bright), <i> (dim) and <em> (copper).

import type { ReactNode } from "react";

// `out` is the output as a terminal prints it; `narrow` is the same output laid
// out for a phone (at most 38 columns), so nothing scrolls sideways or crops.
const ANSWERS: { q: string; body: string; cmd: string; narrowCmd?: string; out: string; narrow: string }[] = [
  {
    q: "What will my next message cost?",
    body: "The least it can cost, from what the session has loaded, and a likely range learned from your own past prompts on the same model. On a Pro or Max plan, as a share of your limit.",
    cmd: "penny estimate",
    out: `<b>Next message in this session</b> <i>· claude-opus-5-5 · 175k loaded · cache warm</i>
  likely <em>$0.71</em> · range $0.35–$1.46
  never less than $0.04 <i>(re-sending what's loaded)</i>
  <i>from 128 past prompts on claude-opus-5-5; the range covers 8 in 10 of them</i>

<b>A fresh session's first message</b>
  likely $0.26 · range $0.13–$0.33
  <i>from 32 first prompts in this repo</i>`,
    narrow: `<b>Next message in this session</b>
<i>opus-5-5 · 175k loaded · cache warm</i>
  likely <em>$0.71</em> · $0.35–$1.46
  never less than $0.04
  <i>from 128 past prompts; the range</i>
  <i>covers 8 in 10 of them</i>

<b>A fresh session's first message</b>
  likely $0.26 · $0.13–$0.33`,
  },
  {
    q: "Which session wrote this code?",
    body: "Each AI-written line of a file, grouped by the session that wrote it, with the prompt behind it and what that session cost.",
    cmd: "penny blame src/orders.ts",
    out: `<b>src/orders.ts: 12 of 15 lines (80%) came from AI sessions</b>

  7 lines  Claude Code  Dec 13  "let users cancel an order before it ships"  <i>$2.73</i>
  4 lines  Claude Code  Dec 8   "add pagination to the orders endpoint"     <i>$0.59</i>
  1 line   Codex        Dec 13  "create a refund record on cancel"

<i>Line by line: penny blame src/orders.ts:1-40</i>`,
    narrow: `<b>src/orders.ts</b>
<b>12 of 15 lines (80%) from AI</b>

7 lines · Claude Code · Dec 13 <i>$2.73</i>
  "let users cancel an order
   before it ships, with a…"
4 lines · Claude Code · Dec 8 <i>$0.59</i>
  "add pagination to the orders
   endpoint"
1 line · Codex · Dec 13
  "create a refund record when
   an order is cancelled"

<i>Line by line:</i>
<i>penny blame src/orders.ts:1-40</i>`,
  },
  {
    q: "What did each agent use this week?",
    body: "Sessions, tokens and cost for Claude Code and Codex, and how close Codex is to its 5-hour and weekly limits.",
    cmd: "penny usage",
    out: `<b>Your coding agents, last 7 days</b>

  <b>Claude Code</b>   6 sessions · 7.9M tokens  <em>$6.78</em> at API prices
    last 5 hours: 3.8M tokens ($2.73)
    biggest session: "let users cancel an order before it ships"

  <b>Codex</b>   1 session · 191k tokens
    5-hour limit 64% used, resets in 2h 8m
    weekly limit 23% used, resets in 4 days`,
    narrow: `<b>Your coding agents, last 7 days</b>

<b>Claude Code</b>
  6 sessions · 7.9M tokens
  <em>$6.78</em> at API prices
  last 5 hours: 3.8M tokens ($2.73)

<b>Codex</b>
  1 session · 191k tokens
  5-hour limit 64%, resets in 2h 8m
  weekly limit 23%, resets in 4 days`,
  },
  {
    q: "How do I give every agent the same rules?",
    body: "Write a rule once. Penny adds it to CLAUDE.md, AGENTS.md and the other instruction files your agents read.",
    cmd: 'penny memory add "use pnpm, never npm"',
    narrowCmd: 'penny memory add \\\n    "use pnpm, never npm"',
    out: `Saved: use pnpm, never npm
  updated     CLAUDE.md        Claude Code
  updated     AGENTS.md        Codex, OpenCode, Cursor and more`,
    narrow: `Saved: use pnpm, never npm
  updated  CLAUDE.md
           <i>Claude Code</i>
  updated  AGENTS.md
           <i>Codex, OpenCode, Cursor…</i>`,
  },
  {
    q: "Where did the last session stop?",
    body: "This project at a glance: recent sessions, an open handoff for the next agent to pick up, and what to do next.",
    cmd: "penny",
    out: `<b>Penny</b> <i>v0.2.2 · know what your next message will cost before you send it</i>

<b>This week</b>
  Claude Code  6 sessions · 7.9M tokens · $6.78 at API prices
  Codex        1 session · 191k tokens · 5-hour limit 64% used, resets in 2h 8m

<b>This project (shop-api)</b>
  7 agent sessions here this week
  <i>no open handoff</i>
  <i>no shared memory yet · penny memory add "…"</i>

<b>Next steps</b>
  penny cc install       the estimate in Claude Code's status line
  penny blame <file>     which AI session wrote which lines
  penny usage            usage and limits for each agent`,
    narrow: `<b>Penny</b> <i>v0.2.2</i>

<b>This week</b>
  Claude Code  6 sessions · 7.9M
               $6.78 at API prices
  Codex        1 session · 191k
               5-hour limit 64% used

<b>This project (shop-api)</b>
  7 agent sessions this week
  <i>no open handoff</i>

<b>Next steps</b>
  penny cc install
    <i>status line for Claude Code</i>
  penny blame <file>
    <i>which session wrote each line</i>`,
  },
];

// <b>, <i> and <em> in the constant strings above become elements
function fmt(s: string): ReactNode[] {
  return s.split(/(<(?:b|i|em)>[\s\S]*?<\/(?:b|i|em)>)/g).map((part, k) => {
    const m = part.match(/^<(b|i|em)>([\s\S]*)<\/\1>$/);
    if (!m) return part;
    const Tag = m[1] as "b" | "i" | "em";
    return <Tag key={k}>{m[2]}</Tag>;
  });
}

export function Explainer() {
  return (
    <section className="explainer" aria-labelledby="ex-h">
      <h2 id="ex-h">Five questions, answered on your machine</h2>
      <p className="sub">Real output, run on a sample project.</p>
      <div
        className="plates"
        onPointerMove={(e) => {
          const el = (e.target as HTMLElement).closest<HTMLElement>(".plate");
          if (!el) return;
          const r = el.getBoundingClientRect();
          el.style.setProperty("--mx", `${e.clientX - r.left}px`);
          el.style.setProperty("--my", `${e.clientY - r.top}px`);
        }}
      >
        {ANSWERS.map((a) => (
          <article className="plate" key={a.cmd}>
            <div>
              <h3>{a.q}</h3>
              <p>{a.body}</p>
            </div>
            <pre className="wide" tabIndex={0} aria-label={`Output of ${a.cmd}`}>
              <span className="ps">$ </span>
              <b>{a.cmd}</b>
              {"\n\n"}
              {fmt(a.out)}
            </pre>
            <pre className="narrow" aria-label={`Output of ${a.cmd}`}>
              <span className="ps">$ </span>
              <b>{a.narrowCmd ?? a.cmd}</b>
              {"\n\n"}
              {fmt(a.narrow)}
            </pre>
          </article>
        ))}
      </div>
    </section>
  );
}
