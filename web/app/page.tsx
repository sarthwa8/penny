import Link from "next/link";
import { CopyCommand } from "./components/CopyCommand";
import { GITHUB } from "./components/Chrome";
import { PixelCoin } from "./components/Pixel";
import { AsciiCoin } from "./components/AsciiCoin";
import { Explainer } from "./components/Explainer";
import { wallpaper } from "./components/wallpaper";

const WALL = wallpaper();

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
    <div className="page home">
      <div className="wall" aria-hidden="true" style={{ backgroundImage: WALL }} />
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

      <Explainer />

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
