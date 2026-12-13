import Link from "next/link";
import { CopyCommand } from "./components/CopyCommand";
import { GITHUB } from "./components/Chrome";
import { PixelCoin } from "./components/Pixel";
import { Answers, type Answer } from "./components/Answers";
import { AsciiCoin } from "./components/AsciiCoin";

const ANSWERS: Answer[] = [
  {
    id: "estimate",
    q: "What will my next message cost?",
    body: "The least it can cost, from what the session has loaded, and a likely range learned from your own past prompts on the same model.",
    cmd: "penny estimate",
    src: "/screens/estimate.png",
    w: 1020,
    h: 330,
    alt: "penny estimate in a Claude Code session with 175k tokens loaded: the next message will likely cost $0.71, within a range of $0.35 to $1.46 and never less than $0.04, learned from 128 past prompts on the same model. A fresh session's first message is likely $0.26.",
  },
  {
    id: "blame",
    q: "Which session wrote this code?",
    body: "Each AI-written line of a file, grouped by the session that wrote it, with the prompt behind it and what that session cost.",
    cmd: "penny blame src/orders.ts",
    src: "/screens/blame.png",
    w: 1100,
    h: 300,
    alt: "penny blame on src/orders.ts reports how many lines trace back to AI sessions, grouped by session with the prompt that produced them.",
  },
  {
    id: "usage",
    q: "What did each agent use this week?",
    body: "Sessions, tokens and cost for Claude Code and Codex, and how close Codex is to its 5-hour and weekly limits.",
    cmd: "penny usage",
    src: "/screens/usage.png",
    w: 960,
    h: 470,
    alt: "penny usage lists Claude Code with 6 sessions and 7.9 million tokens, and Codex with its 5-hour limit 64% used and weekly limit 23% used.",
  },
  {
    id: "memory",
    q: "How do I give every agent the same rules?",
    body: "Write a rule once. Penny adds it to CLAUDE.md, AGENTS.md and the other instruction files your agents read.",
    cmd: 'penny memory add "use pnpm, never npm"',
    src: "/screens/memory.png",
    w: 1020,
    h: 200,
    alt: "penny memory add saves the note \"use pnpm, never npm\" and writes it to CLAUDE.md for Claude Code and AGENTS.md for Codex, OpenCode, Cursor and more.",
  },
  {
    id: "overview",
    q: "Where did the last session stop?",
    body: "This project at a glance: recent sessions, an open handoff for the next agent to pick up, and what to do next.",
    cmd: "penny",
    src: "/screens/overview.png",
    w: 1020,
    h: 500,
    alt: "Running penny in a project shows this week's usage for Claude Code and Codex, the sessions in this project, whether there is an open handoff or shared notes, and suggested next steps.",
  },
];

const FAQ: { q: string; a: React.ReactNode }[] = [
  {
    q: "What's a coding agent?",
    a: "An AI you talk to in your terminal or a desktop app. You describe a change, and it reads your code, edits files and runs commands until it's done. Claude Code and Codex are the best known. They're good at the work and less good at telling you about it afterwards, which is where Penny comes in.",
  },
  {
    q: "Do I have to stop using Claude Code or Codex?",
    a: "No. Penny isn't another coding agent. You keep using the agents you like, and Penny reads what they leave behind on your machine.",
  },
  {
    q: "Does Penny send my code or prompts anywhere?",
    a: "No. It reads your agents' local session files and writes plain files in your project. No server, no account, no telemetry.",
  },
  {
    q: "I use Claude Code in the desktop app, not a terminal.",
    a: (
      <>
        Install the plugin and use Penny from the chat: <code>/penny:estimate</code>, <code>/penny:usage</code>, <code>/penny:blame</code> and the
        rest. Sessions from the desktop app are read the same way as terminal ones.
      </>
    ),
  },
  {
    q: "Which agents does it work with?",
    a: "Usage, blame and handoffs read Claude Code and Codex sessions. Project notes are written for Claude Code, Codex, OpenCode, Cursor, Gemini CLI and GitHub Copilot. Any agent can read a handoff, because it's plain Markdown.",
  },
  {
    q: "Can it really tell what a prompt will cost?",
    a: "Not to the cent, and nothing can: the same request can cost many times more on one run than another. What Penny can tell you exactly is the minimum, because every message re-sends what the session has loaded. On top of that it shows a range learned from your own history on the same model. Tested on about 80,000 prompts from 463 developers' real Claude Code sessions, about 4 in 5 landed inside it.",
  },
  {
    q: "Why are costs shown “at API prices” on a subscription?",
    a: "Plan limits are measured in the same tokens, so the dollar figure is a yardstick: it shows which sessions were heavy, and what the work would cost on the pay-as-you-go API.",
  },
  {
    q: "What does it cost?",
    a: "Nothing. Penny is free and open source under the MIT license.",
  },
];

export default function Home() {
  return (
    <div className="page">
      <section className="hero">
        <div className="hero-coin">
          <AsciiCoin />
        </div>
        <h1>See what your coding agent will cost, before you send.</h1>
        <p className="lede">
          Penny reads what Claude Code and Codex leave on your machine: what each session cost, which one wrote each line, and where it
          stopped.
        </p>
        <div className="actions">
          <CopyCommand command="npx penny-code" label="Copy the command that runs Penny" />
          <Link className="btn btn-plain" href="/docs">
            Docs
          </Link>
        </div>
      </section>

      <section className="answers-sec" aria-label="What Penny answers">
        <Answers items={ANSWERS} />
        <p className="caption">Real output, run on a sample project.</p>
      </section>

      <p className="works">
        Works alongside <strong>Claude Code</strong>, <strong>Codex</strong>, OpenCode, Cursor, Gemini CLI and GitHub Copilot.
      </p>

      <section className="section split" aria-labelledby="cc-h">
        <div>
          <h2 id="cc-h">Inside Claude Code</h2>
          <p className="sub">
            Add the plugin to use Penny from the chat, in the terminal or the desktop app. The status line keeps the next message&apos;s cost in
            view.
          </p>
        </div>
        <div className="stack">
          <pre className="snippet">
            <code>
              <span className="dim">/plugin marketplace add</span> sarthwa8/penny{"\n"}
              <span className="dim">/plugin install</span> penny@penny
            </code>
          </pre>
          <p className="statusline-demo" aria-label="Example status line">
            <span className="y">◆ penny</span> $2.73 session · ctx 175k · next ≥$0.04 · cache 49m · likely $0.71
          </p>
        </div>
      </section>

      <section className="section" aria-labelledby="start-h">
        <h2 id="start-h">Get started</h2>
        <ol className="steps">
          <li>
            <h3>Run it</h3>
            <p>
              <code>npx penny-code</code> in a project you&apos;ve used an agent on. Node.js 20 or newer.
            </p>
          </li>
          <li>
            <h3>Install it</h3>
            <p>
              <code>npm install -g penny-code</code> gives you the <code>penny</code> command.
            </p>
          </li>
          <li>
            <h3>Add it to Claude Code</h3>
            <p>
              Optional: the plugin above, for slash commands and the status line.
            </p>
          </li>
        </ol>
      </section>

      <section className="section" aria-labelledby="faq-h">
        <h2 id="faq-h">Questions</h2>
        <div className="faq">
          {FAQ.map((f) => (
            <details key={f.q}>
              <summary>{f.q}</summary>
              <div className="a">{f.a}</div>
            </details>
          ))}
        </div>
      </section>

      <section className="closer" aria-labelledby="close-h">
        <PixelCoin size={40} />
        <h2 id="close-h">Try it on a project you&apos;ve already worked on.</h2>
        <div className="actions">
          <CopyCommand command="npx penny-code" />
          <a className="btn btn-plain" href={GITHUB}>
            GitHub
          </a>
        </div>
      </section>
    </div>
  );
}
