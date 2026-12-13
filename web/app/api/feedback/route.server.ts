// POST /api/feedback/ — files website feedback as a GitHub issue.
// Needs FEEDBACK_GITHUB_TOKEN in the Vercel project: a fine-grained token
// limited to the penny repository with "Issues: read and write".

import { checkFeedback, FEEDBACK_REPO, issueFor } from "@/lib/feedback";

export const runtime = "nodejs";

// Best effort: each server instance keeps its own count.
const WINDOW_MS = 10 * 60_000;
const MAX_PER_WINDOW = 5;
const recent = new Map<string, number[]>();

function rateLimited(ip: string, now = Date.now()): boolean {
  const hits = (recent.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  hits.push(now);
  recent.set(ip, hits);
  if (recent.size > 5000) recent.clear();
  return hits.length > MAX_PER_WINDOW;
}

const reply = (status: number, data: Record<string, unknown>) => Response.json(data, { status });

export async function POST(req: Request) {
  const token = process.env.FEEDBACK_GITHUB_TOKEN;
  if (!token) return reply(503, { error: "The feedback form isn't connected yet. Please use GitHub for now." });

  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  if (rateLimited(ip)) return reply(429, { error: "That's a lot of feedback at once. Try again in a few minutes." });

  let input: unknown;
  try {
    input = await req.json();
  } catch {
    return reply(400, { error: "Send the form as JSON." });
  }
  const checked = checkFeedback(input);
  if (!checked.ok) return checked.spam ? reply(200, { ok: true }) : reply(400, { error: checked.error });

  const res = await fetch(`https://api.github.com/repos/${FEEDBACK_REPO}/issues`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "penny-website-feedback",
    },
    body: JSON.stringify(issueFor(checked.value)),
  });
  if (!res.ok) {
    console.error("feedback: GitHub returned", res.status, (await res.text()).slice(0, 300));
    return reply(502, { error: "Couldn't save your feedback just now. Please try again, or use GitHub." });
  }
  const issue = (await res.json()) as { html_url?: string; number?: number };
  return reply(200, { ok: true, url: issue.html_url, number: issue.number });
}
