import { describe, expect, it } from "vitest";
import { feedbackUrl } from "../src/feedback.js";
import { checkFeedback, issueFor } from "../web/lib/feedback.js";

const ok = { kind: "bug", message: "penny estimate crashed on an empty session", elapsedMs: 20_000 };

describe("website feedback", () => {
  it("accepts a normal message and builds an issue", () => {
    const c = checkFeedback({ ...ok, contact: "@someone", version: "0.1.1", from: "cli" });
    expect(c.ok).toBe(true);
    if (!c.ok) return;
    const issue = issueFor(c.value);
    expect(issue.title).toBe("Bug: penny estimate crashed on an empty session");
    expect(issue.labels).toEqual(["feedback", "bug"]);
    expect(issue.body).toContain("Penny 0.1.1");
    expect(issue.body).toContain("penny feedback");
    // @-mentions are defused so a public issue doesn't ping anyone
    expect(issue.body).not.toMatch(/@someone/);
  });

  it("rejects messages that are too short, and asks for JSON", () => {
    expect(checkFeedback({ ...ok, message: "hi" })).toMatchObject({ ok: false });
    expect(checkFeedback(null)).toMatchObject({ ok: false });
  });

  it("treats bots as spam: honeypot, instant submits, link floods", () => {
    expect(checkFeedback({ ...ok, website: "http://x.example" })).toMatchObject({ ok: false, spam: true });
    expect(checkFeedback({ ...ok, elapsedMs: 300 })).toMatchObject({ ok: false, spam: true });
    const links = Array.from({ length: 4 }, (_, i) => `https://spam${i}.example`).join(" ");
    expect(checkFeedback({ ...ok, message: `buy now ${links}` })).toMatchObject({ ok: false, spam: true });
  });

  it("drops a malformed version and unknown kinds", () => {
    const c = checkFeedback({ ...ok, kind: "rant", version: "<script>" });
    expect(c.ok && c.value.kind).toBe("other");
    expect(c.ok && c.value.version).toBeUndefined();
  });

  it("the CLI link carries the version", () => {
    expect(feedbackUrl("1.2.3")).toBe("https://penny-code.vercel.app/feedback/?v=1.2.3&from=cli");
  });
});
