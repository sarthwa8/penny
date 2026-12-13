import Link from "next/link";
import { CopyCommand } from "./components/CopyCommand";
import { GITHUB } from "./components/Chrome";
import { PixelCoin, PixelIcon, type ICONS } from "./components/Pixel";
import { TerminalTabs, type Shot } from "./components/TerminalTabs";
import { AsciiCoin } from "./components/AsciiCoin";

const SHOTS: Shot[] = [
  {
    id: "overview",
    label: "penny",
    src: "/screens/overview.png",
    w: 1020,
    h: 500,
    alt: "Running penny in a project shows this week's usage for Claude Code and Codex, the sessions in this project, whether there is an open handoff or shared notes, and suggested next steps.",
  },
  {
    id: "usage",
    label: "usage",
    src: "/screens/usage.png",
    w: 960,
    h: 470,
    alt: "penny usage lists Claude Code with 6 sessions and 7.9 million tokens, and Codex with its 5-hour limit 64% used and weekly limit 23% used.",
  },
  {
    id: "estimate",
    label: "estimate",
    src: "/screens/estimate.png",
    w: 1020,
    h: 330,
    alt: "penny estimate in a Claude Code session with 175k tokens loaded: the next message will likely cost $0.71, within a range of $0.35 to $1.46 and never less than $0.04, learned from 128 past prompts on the same model. A fresh session's first message is likely $0.26.",
  },
  {
    id: "blame",
    label: "blame",
    src: "/screens/blame.png",
    w: 1100,
    h: 300,
    alt: "penny blame on src/orders.ts reports how many lines trace back to AI sessions, grouped by session with the prompt that produced them.",
  },
  {
    id: "memory",
    label: "memory",
    src: "/screens/memory.png",
    w: 1020,
    h: 200,
    alt: "penny memory add saves the note \"use pnpm, never npm\" and writes it to CLAUDE.md for Claude Code and AGENTS.md for Codex, OpenCode, Cursor and more.",
  },
];

const FEATURES: { icon: keyof typeof ICONS; title: string; body: string; cmd: string }[] = [
  {
    icon: "usage",
    title: "Usage and limits",
    body: "What each agent used this week, and how close Codex is to its limits.",
    cmd: "penny usage",
  },
  {
    icon: "blame",
    title: "AI blame",
    body: "Which session wrote each line of a file, and the prompt behind it.",
    cmd: "penny blame src/orders.ts",
  },
  {
    icon: "notes",
    title: "One set of project notes",
    body: "Write a rule once. Every agent's instruction file gets it.",
    cmd: 'penny memory add "use pnpm"',
  },
  {
    icon: "handoff",
    title: "Handoffs between agents",
    body: "Where a session stopped, ready for the next agent to pick up.",
    cmd: "penny pickup --to codex",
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
        <Link className="news" href="/docs#cost">
          <span className="news-tag">New</span>
          See what your next message will cost
        </Link>
        <h1>Know what your coding agents did.</h1>
        <p className="lede">
          What Claude Code and Codex did, what it cost, and what the next message will cost. Read from files already on your machine.
        </p>
        <div className="actions">
          <CopyCommand command="npx penny-code" label="Copy the command that runs Penny" />
          <Link className="btn btn-plain" href="/docs">
            Docs
          </Link>
        </div>
      </section>

      <TerminalTabs shots={SHOTS} />
      <p className="caption">Real output, run on a sample project.</p>

      <p className="works">
        Works alongside <strong>Claude Code</strong>, <strong>Codex</strong>, OpenCode, Cursor, Gemini CLI and GitHub Copilot.
      </p>

      <section className="section" aria-labelledby="what-h">
        <h2 id="what-h">What it answers</h2>
        <div className="forecast">
          <div>
            <PixelIcon name="forecast" size={28} />
            <h3>What will my next message cost?</h3>
            <p>
              The least it can cost, from what the session has already loaded, and a likely range learned from your own past prompts on the
              same model.
            </p>
            <code className="feature-cmd">penny estimate</code>
          </div>
          <div className="fc-card" role="img" aria-label="Example forecast: likely $0.71, usually $0.35 to $1.46, at least $0.04, cache warm for 49 minutes">
            <div className="fc-main">
              <span className="k">Likely</span>
              <span className="v">$0.71</span>
            </div>
            <div className="fc-range" aria-hidden="true">
              <span className="fc-band" />
              <span className="fc-mark" />
            </div>
            <div className="fc-row">
              <div>
                <span className="k">Usually</span>
                <span className="v">$0.35 – $1.46</span>
              </div>
              <div>
                <span className="k">At least</span>
                <span className="v">$0.04</span>
              </div>
              <div>
                <span className="k">Cache</span>
                <span className="v">warm, 49 min</span>
              </div>
            </div>
          </div>
        </div>
        <div className="features">
          {FEATURES.map((f) => (
            <article key={f.title} className="feature">
              <PixelIcon name={f.icon} size={24} />
              <h3>{f.title}</h3>
              <p>{f.body}</p>
              <code className="feature-cmd">{f.cmd}</code>
            </article>
          ))}
        </div>
      </section>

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
