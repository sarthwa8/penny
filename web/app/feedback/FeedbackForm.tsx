"use client";

import { useEffect, useRef, useState } from "react";
import { GITHUB } from "../components/Chrome";

const API = process.env.NEXT_PUBLIC_FEEDBACK_API;
const ISSUE_URL = `${GITHUB}/issues/new?template=feedback.yml`;

const KINDS = [
  { id: "bug", label: "Something broke" },
  { id: "idea", label: "An idea" },
  { id: "other", label: "Something else" },
] as const;

type State = { step: "idle" | "sending" } | { step: "sent"; url?: string; number?: number } | { step: "error"; message: string };

export function FeedbackForm() {
  const [kind, setKind] = useState<(typeof KINDS)[number]["id"]>("bug");
  const [state, setState] = useState<State>({ step: "idle" });
  const opened = useRef(Date.now());
  const meta = useRef<{ version?: string; from?: string }>({});

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    meta.current = { version: q.get("v") ?? undefined, from: q.get("from") ?? undefined };
  }, []);

  if (!API) {
    return (
      <p className="fb-note">
        Feedback is collected on GitHub here. <a href={ISSUE_URL}>Open a feedback issue</a>.
      </p>
    );
  }

  if (state.step === "sent") {
    return (
      <div className="fb-done" role="status">
        <h2>Thanks, that&apos;s sent.</h2>
        <p>
          {state.url ? (
            <>
              It&apos;s <a href={state.url}>issue #{state.number}</a> on GitHub. Replies show up there.
            </>
          ) : (
            "It's on its way to GitHub."
          )}
        </p>
        <button className="btn btn-plain" onClick={() => setState({ step: "idle" })}>
          Send another
        </button>
      </div>
    );
  }

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    setState({ step: "sending" });
    try {
      const res = await fetch(API!, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind,
          message: data.get("message"),
          contact: data.get("contact"),
          website: data.get("website"),
          elapsedMs: Date.now() - opened.current,
          ...meta.current,
        }),
      });
      const out = (await res.json().catch(() => ({}))) as { error?: string; url?: string; number?: number };
      if (!res.ok) return setState({ step: "error", message: out.error ?? "Couldn't send that. Please try again." });
      setState({ step: "sent", url: out.url, number: out.number });
    } catch {
      setState({ step: "error", message: "Couldn't reach the server. Check your connection and try again." });
    }
  }

  const sending = state.step === "sending";
  return (
    <form className="fb-form" onSubmit={submit}>
      <fieldset className="fb-kinds">
        <legend>What is it?</legend>
        {KINDS.map((k) => (
          <label key={k.id} className={kind === k.id ? "on" : undefined}>
            <input type="radio" name="kind" value={k.id} checked={kind === k.id} onChange={() => setKind(k.id)} />
            {k.label}
          </label>
        ))}
      </fieldset>

      <label className="fb-field">
        <span>{kind === "bug" ? "What happened, and what did you expect?" : kind === "idea" ? "What should Penny do?" : "Your message"}</span>
        <textarea name="message" required minLength={10} maxLength={4000} rows={7} placeholder={kind === "bug" ? "I ran penny estimate and…" : undefined} />
      </label>

      <label className="fb-field">
        <span>
          How to reach you <em>(optional, shown publicly on the issue)</em>
        </span>
        <input name="contact" maxLength={120} autoComplete="off" placeholder="GitHub handle, X, or email" />
      </label>

      {/* hidden from people; bots fill it in */}
      <label className="fb-trap" aria-hidden="true">
        Website
        <input name="website" tabIndex={-1} autoComplete="off" />
      </label>

      {state.step === "error" && (
        <p className="fb-error" role="alert">
          {state.message}
        </p>
      )}

      <div className="fb-actions">
        <button className="btn btn-primary" type="submit" disabled={sending}>
          {sending ? "Sending…" : "Send feedback"}
        </button>
        <span className="fb-alt">
          Or <a href={ISSUE_URL}>open an issue on GitHub</a>
        </span>
      </div>
    </form>
  );
}
