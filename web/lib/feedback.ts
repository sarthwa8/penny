// Feedback from the website, turned into a GitHub issue. Pure functions so
// the route stays small and the rules are easy to test.

export const FEEDBACK_REPO = "sarthwa8/penny";
export const KINDS = ["bug", "idea", "other"] as const;
export type Kind = (typeof KINDS)[number];

export interface Feedback {
  kind: Kind;
  message: string;
  contact?: string;
  version?: string;
  from?: string;
}

export type Checked = { ok: true; value: Feedback } | { ok: false; error: string; spam?: boolean };

const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/**
 * Likely a bot rather than a person. Bots fill the hidden "website" field,
 * submit within a second or two of the page loading, or paste lots of links.
 * A spam verdict gets a fake success, so bots learn nothing.
 */
export function looksLikeSpam(body: Record<string, unknown>, message: string): boolean {
  if (str(body.website, 200)) return true;
  const elapsed = typeof body.elapsedMs === "number" ? body.elapsedMs : 0;
  if (elapsed < 2500) return true;
  const links = message.match(/https?:\/\//g)?.length ?? 0;
  return links > 3;
}

export function checkFeedback(input: unknown): Checked {
  if (!input || typeof input !== "object") return { ok: false, error: "Send the form as JSON." };
  const body = input as Record<string, unknown>;
  const message = str(body.message, 5000);
  if (message.length < 10) return { ok: false, error: "Write a little more: at least 10 characters." };
  if (message.length > 4000) return { ok: false, error: "That's over 4,000 characters. Trim it a little, or open a GitHub issue." };
  if (looksLikeSpam(body, message)) return { ok: false, error: "spam", spam: true };
  const kind = (KINDS as readonly string[]).includes(body.kind as string) ? (body.kind as Kind) : "other";
  const version = str(body.version, 20);
  return {
    ok: true,
    value: {
      kind,
      message,
      contact: str(body.contact, 120) || undefined,
      version: /^\d+\.\d+\.\d+[\w.-]*$/.test(version) ? version : undefined,
      from: str(body.from, 20).replace(/[^\w-]/g, "") || undefined,
    },
  };
}

// "@name" in a public issue pings that GitHub user; a zero-width space stops it.
const noPings = (s: string) => s.replace(/@(?=[\w-])/g, "@​");

const LABEL: Record<Kind, string> = { bug: "Bug", idea: "Idea", other: "Feedback" };

export function issueFor(f: Feedback): { title: string; body: string; labels: string[] } {
  const firstLine = f.message.split("\n").find((l) => l.trim()) ?? "";
  const short = firstLine.length > 70 ? `${firstLine.slice(0, 67).trimEnd()}...` : firstLine;
  const meta = [
    `Sent from the website${f.from === "cli" ? " (via `penny feedback`)" : ""}`,
    f.version ? `Penny ${f.version}` : undefined,
    f.contact ? `Contact: ${noPings(f.contact)}` : undefined,
  ].filter(Boolean);
  return {
    title: `${LABEL[f.kind]}: ${noPings(short)}`,
    body: `${noPings(f.message)}\n\n---\n${meta.map((m) => `- ${m}`).join("\n")}`,
    labels: ["feedback", ...(f.kind === "bug" ? ["bug"] : f.kind === "idea" ? ["enhancement"] : [])],
  };
}
