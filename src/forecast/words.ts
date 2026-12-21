// How a prompt's wording moves its cost, relative to your usual prompt in the
// same session. Pure, and a port of feats()/terms() in
// scripts/backtest-external/promptwords.py; tests/words.test.ts checks this
// against vectors the script wrote, so the two can't drift apart.
//
// The model is small on purpose: which words appear (500 of them, and word
// pairs like "run them"), plus a few shapes: length, a greeting or a "go on",
// a question, file paths, code, a numbered list. On SWE-chat users it never
// saw, it explains ~7% of what's left after the session and your habits are
// known. Not much, but it narrowed the range by ~20% at the same honesty.

import { WORD_MODEL } from "./wordModel.js";

const MAXLEN = 2000;
const W = (...ws: string[]) => new RegExp(`\\b(?:${ws.join("|")})\\b`, "i");
const ACK = /^\s*(?:thanks?|thank you|thx|ok(?:ay)?|cool|great|nice|perfect|got it|lgtm|sounds good|hi|hello|hey)\b[\s.!]*$/i;
const GO = /^\s*(?:yes|yep|yeah|y|sure|go|go ahead|continue|proceed|do it|keep going|carry on|next|please do|ok,? (?:go|do it|continue))\b[\s.!]*$/i;
const QUESTION = /^\s*(?:what|why|how|where|when|which|who|is|are|does|do|can|could|should|would|explain)\b/i;
const BUILD = W("implement", "build", "create", "add", "write", "make", "generate", "scaffold", "set ?up", "migrate", "port", "convert", "refactor", "rewrite", "redesign");
const FIX = W("fix", "debug", "resolve", "failing", "fails", "broken", "error", "bug", "crash");
const RUN = W("run", "test", "tests", "build", "deploy", "lint", "typecheck", "compile");
const SCOPE = W("all", "every", "everything", "entire", "whole", "each", "across", "codebase", "repo", "project", "end[- ]to[- ]end", "comprehensive", "thorough(?:ly)?", "complete(?:ly)?");
const SMALL = W("just", "only", "quick(?:ly)?", "small", "tiny", "simple", "typo", "rename", "one line");
const READ = W("explain", "summari[sz]e", "review", "look at", "read", "check", "show me", "tell me", "list");
const PATH = /(?:[\w.-]+\/)+[\w.-]+|\b[\w-]+\.(?:ts|tsx|js|jsx|py|go|rs|java|rb|md|json|ya?ml|css|html|sql|sh|toml)\b/g;
const STACK = /^[ \t]+at .+\(.+:\d+/m;
const LIST = /^[ \t]*(?:\d+[.)]|[-*])[ \t]/gm;
const TOKEN = /[a-z][a-z0-9_']+/g;

/** First 2,000 characters (code points, as Python counts them). */
function clip(s: string): string {
  const cps = Array.from(s);
  return cps.length > MAXLEN ? cps.slice(0, MAXLEN).join("") : s;
}
const len = (s: string) => Array.from(s).length;
const has = (re: RegExp, s: string) => (re.test(s) ? 1 : 0);
const count = (re: RegExp, s: string) => s.match(re)?.length ?? 0;

export const FEATURES = ["len", "ack", "go", "question", "build", "fix", "run", "scope", "small", "read", "paths", "code", "listy"] as const;

export function features(text: string): number[] {
  const s = clip(text);
  return [
    Math.log10(1 + len(s)),
    has(ACK, s),
    has(GO, s),
    QUESTION.test(s) || s.trimEnd().endsWith("?") ? 1 : 0,
    has(BUILD, s),
    has(FIX, s),
    has(RUN, s),
    has(SCOPE, s),
    has(SMALL, s),
    has(READ, s),
    Math.min(count(PATH, s), 5) / 5,
    s.includes("```") || s.includes("Traceback") || STACK.test(s) ? 1 : 0,
    count(LIST, s) >= 3 ? 1 : 0,
  ];
}

/** Lowercase words and adjacent word pairs. */
export function terms(text: string): Set<string> {
  const t = clip(text).toLowerCase().match(TOKEN) ?? [];
  const out = new Set(t);
  for (let i = 1; i < t.length; i++) out.add(`${t[i - 1]} ${t[i]}`);
  return out;
}

const TERMS: Readonly<Record<string, number>> = WORD_MODEL.terms;
const FEATURE_W: Readonly<Record<string, number>> = WORD_MODEL.features;

/**
 * How much this prompt's wording moves the cost against your usual prompt:
 * ×1 is typical, ×0.6 a quick question, ×3 a sweeping change. Always > 0.
 */
export function wordFactor(text: string): number {
  let z = WORD_MODEL.intercept;
  const hit = [...terms(text)].filter((w) => w in TERMS);
  for (const w of hit) z += TERMS[w] / Math.sqrt(hit.length);
  features(text).forEach((v, i) => (z += v * FEATURE_W[FEATURES[i]]));
  return Math.exp(z);
}
