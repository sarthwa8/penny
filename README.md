<p align="center"><img src="web/public/coin.png" width="96" height="96" alt="Penny: a pixel-art copper penny stamped with a terminal prompt"></p>
<h1 align="center">Penny</h1>

<p align="center">
  <strong>Know what your next message will cost before you send it.</strong><br>
  In dollars, or as a share of your Claude Pro/Max limit. Learned from your own history, and checked against it.
</p>
<p align="center">
  <a href="https://penny-code.vercel.app/">Website</a> ·
  <a href="https://penny-code.vercel.app/docs/">Docs</a> ·
  <a href="https://penny-code.vercel.app/explorer/">Analyze spend</a>
</p>

<p align="center">
  <a href="https://github.com/sarthwa8/penny/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/sarthwa8/penny/actions/workflows/ci.yml/badge.svg"></a>
  <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-13704a"></a>
  <img alt="Node 20+" src="https://img.shields.io/badge/node-%E2%89%A520-13704a">
</p>

---

Every message to a coding agent re-sends the whole session, so the same "fix the test" can cost a cent or a dollar, or 1% or 6% of your plan's 5-hour window. Claude Code doesn't tell you which until it's spent. Penny does, in Claude Code's status line, before you hit Enter:

```text
On a Pro/Max plan:   ◆ penny · ▓▓░░░░░░ 23% of 5h resets 5:10pm · next ~2% (1%–4%) · runs out ~3:40pm at this pace
On an API key:       ◆ penny · $1.84 session · ctx 171k · next ≥$0.03 · cache 48m · likely $0.57
```

```bash
npm install -g penny-code
penny cc install          # adds the status line to Claude Code; penny cc uninstall removes it
```

Using the Claude desktop app? It doesn't run status line commands, so add the plugin instead: `/plugin marketplace add sarthwa8/penny`, then `/plugin install penny@penny`. Its row above the prompt shows the same numbers.

Then restart Claude Code. Everything stays on your machine: Penny reads the session files Claude Code already keeps, and never stores what you type.

## How right is it?

Run `penny accuracy`. It replays your own history: each past message is estimated from only the ones before it, then compared with what it actually cost.

```text
  76% landed inside the range (aim: 8 in 10)
  usually within ×2.2 of the likely cost
  the "never less than" minimum held 100% of the time
  Giving Penny your prompt (penny estimate "…") tightened the miss from ×2.6 to ×2.2.
```

On public data, about 80,000 prompts from 463 developers' real Claude Code sessions, 4 in 5 landed inside the range ([how it was tested](scripts/backtest-external/README.md)). It's always a range, never one number: the same request can cost many times more on one run than another, and a single number would be wrong most of the time.

### How it works

- **The minimum is exact.** Penny reads how much the session has loaded from the transcript. Every message pays at least that much again (as a cheap cache read), so the next one can't cost less.
- **The likely range is yours.** Penny learns how much more than that minimum your messages usually cost, separately for each model: on Opus a prompt typically costs far more, relative to the session, than on Sonnet.
- **The wording counts a little.** Give it the prompt (`penny estimate "add auth to every route"`) and the range shifts with how big the job reads. That explains about 7% of the variation, so the range moves but stays wide.
- **The cache matters a lot.** After about an hour away, Claude Code's cache expires and the next message pays full price to re-load the whole session. The status line counts the minutes down.
- **On a plan**, Penny records your 5-hour and weekly use from the status line and learns how much of the window a dollar of work takes for you. Until it has a few sessions of that, it shows the dollar estimate at API prices.

## Updating

```bash
penny update              # updates the npm package and the Claude Code plugin, whichever you have
```

Penny checks once a day whether a new version is out (one plain request to npm, nothing about you; `PENNY_NO_UPDATE_CHECK=1` turns it off) and says so in the status line. Claude Code doesn't refresh plugin marketplaces by itself, so if you use the plugin without `penny update`, run `/plugin marketplace update penny` in Claude Code.

## Also in the box

Penny started as a companion for coding agents, and these still work. The estimate is the point; these are extras.

| Command | What you get |
|---|---|
| `penny` | Overview: this week's usage per agent, sessions in this project, open handoffs, note sync state. |
| `penny estimate ["prompt"]` | The full estimate: this message, the next hour of work, and a fresh session. |
| `penny cost` | This session right now: tokens loaded, spend, and how long the cache stays warm. |
| `penny usage` | Tokens per agent, the last five hours, the heaviest session, and Codex plan limits with time to reset. |
| `penny blame <file>` | Which AI session wrote each line, and the prompt behind it. |
| `penny memory add "…"` | One set of project notes written into `CLAUDE.md`, `AGENTS.md`, `GEMINI.md`, Cursor rules and Copilot instructions. |
| `penny handoff` / `penny pickup --to codex` | A one-page handoff from the latest session, and a fresh session in any agent that starts from it. |
| `penny cc install --budget 2` | The status line plus a spending cap that asks Claude to wrap up instead of stopping mid-edit, and handoffs when a session ends. |

<p align="center">
  <img src="web/public/screens/blame.png" alt="penny blame src/orders.ts: lines grouped by the AI session and prompt that wrote them." width="820">
</p>

## Supported agents

| Agent | Usage, blame, handoffs | Shared notes |
|---|---|---|
| Claude Code | yes | yes (`CLAUDE.md`) |
| Codex CLI | yes, including plan limits | yes (`AGENTS.md`) |
| OpenCode | not yet | yes (`AGENTS.md`) |
| Cursor | not yet | yes (`.cursor/rules/penny.mdc`) |
| Gemini CLI | can pick up handoffs | yes (`GEMINI.md`) |
| GitHub Copilot | not yet | yes (`.github/copilot-instructions.md`) |

Penny reads `~/.claude/projects` (or `CLAUDE_CONFIG_DIR`) and `~/.codex/sessions` (or `CODEX_HOME`). Adding an agent needs a stable, documented session format; open an issue if you'd like one.

## Install

```bash
npm install -g penny-code     # Node 20+; installs the `penny` command
```

### Inside Claude Code, without a terminal

If you use Claude Code in the desktop app or don't want a terminal, install Penny as a Claude Code plugin. Its features become slash commands in the chat:

```
/plugin marketplace add sarthwa8/penny
/plugin install penny@penny
```

| Command | What it does |
|---|---|
| `/penny:overview` | one-screen summary of usage and this project |
| `/penny:usage` | usage per agent, last five hours, Codex limits |
| `/penny:cost` · `/penny:estimate` | this session's cost and cache state, and what the next message will likely cost |
| `/penny:blame [file]` | which AI session wrote a file's lines; no file lists AI-edited files |
| `/penny:notes [add "…"]` | one set of project notes for every agent |
| `/penny:handoff` · `/penny:pickup` | write a handoff, or continue the latest one here |
| `/penny:budget [usd\|off]` | per-session spending cap |

The plugin also writes a handoff automatically when a session that changed files ends. It uses your installed `penny` if there is one, otherwise `npx penny-code` (Node 20+). If you also ran `penny cc install`, run `penny cc uninstall` so the hooks don't run twice.

## Penny's own agent (optional)

Penny also includes a small coding agent on the [Claude Agent SDK](https://code.claude.com/docs/en/agent-sdk) for people who pay per token with an API key and want hard cost control: a live meter, a budget that warns at 80%, gives the agent one wrap-up turn at 100% and then halts with a handoff, plan-then-pay, a loop guard, `/undo`, and a hash-chained spend ledger.

```bash
npx penny-code demo                  # scripted tour on the real budget engine, no key needed
export ANTHROPIC_API_KEY=sk-ant-...
penny agent --budget 1               # interactive, capped at $1
penny agent -p "summarize src/" --budget 0.25 --json
penny estimate "add rate limiting to login"   # priced for its wording; also prices the task for penny agent
```

See the [docs](https://penny-code.vercel.app/docs/#own-agent) for the full command list. A self-hosted team tier for pooled spend lives in [`cloud/`](cloud/README.md) (beta).

## Feedback

Penny is new, and what gets built next depends on what people actually hit. Tried it? [Leave two minutes of feedback](https://penny-code.vercel.app/feedback/), or [open an issue](https://github.com/sarthwa8/penny/issues) for bugs and ideas.

## Privacy

No telemetry, no server, no account. Penny reads your agents' local session files and writes only to your project's `.penny/` folder, the instruction files you sync, and (if you install the extras) Claude Code's settings, after backing them up. The [Analyze spend page](https://penny-code.vercel.app/explorer/) reads files in your browser and uploads nothing.

## How it's built

```
src/agents/     readers for Claude Code and Codex session logs → one AgentSessionInfo shape
src/usage.ts, src/blame.ts, src/memorySync.ts, src/crossHandoff.ts, src/overview.ts
                the companion commands
src/claudecode/ Claude Code integration: transcript pricing, status line, budget guard and SessionEnd hooks
src/cost/       pure TypeScript pricing, meter, budget governor, estimates, hash-chained ledger
src/session/, src/ui/   Penny's own agent (Agent SDK + Ink)
cloud/          optional team control plane (Lambda + DynamoDB + Cognito, Terraform)
web/            website, docs, spend analyzer and feedback form (Next.js)
```

CI runs the test suite on Linux, macOS and Windows.

## Contributing

Issues and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md). Good first areas: readers for more agents, price-table updates, and Windows polish.

## License

[MIT](LICENSE) © Sarthak Sukhral.
