import type { Metadata } from "next";
import { Explorer } from "./Explorer";

export const metadata: Metadata = {
  title: "Analyze your spend",
  description: "See what your AI coding agents cost, by day, project, model and session. Reads a Penny ledger or Claude Code transcripts entirely in your browser.",
};

export default function ExplorerPage() {
  return (
    <div className="page" style={{ paddingBottom: 96 }}>
      <div className="ex-head">
        <h1>Analyze your spend</h1>
        <p>
          See where your AI coding money goes: by day, project, model and session, plus what the same work would have cost on
          other models. Reads a Penny ledger or Claude Code transcripts, and verifies Penny ledgers for tampering.
        </p>
      </div>
      <Explorer />
    </div>
  );
}
