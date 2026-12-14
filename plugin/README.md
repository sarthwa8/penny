# Penny

Penny reads the session files that Claude Code and Codex already keep on your machine and answers questions about them: what your next message will likely cost, which AI session wrote each line of a file, what each agent used this week, and where the last session stopped.

Everything runs locally. Penny has no account, no server and no telemetry.

## Commands

| Command | What it does |
|---|---|
| `/penny:estimate` | What your next message will likely cost, as a range learned from your own history on this model, plus an exact minimum |
| `/penny:cost` | This session right now: tokens loaded, spend, and whether the cache is still warm |
| `/penny:blame <file>` | Which AI session wrote each line of a file, and the prompt behind it |
| `/penny:usage` | What each coding agent used this week and in the last five hours, with Codex plan limits |
| `/penny:overview` | A one-screen summary of your agents and this project |
| `/penny:notes` | Project notes every agent follows, synced into CLAUDE.md, AGENTS.md and other instruction files |
| `/penny:handoff` | Write a handoff note from your latest session, so any agent can continue it |
| `/penny:pickup` | Continue the latest open handoff in this session |
| `/penny:budget` | Show or set a per-session spending cap |

## Hooks

- When a session that changed files ends, Penny writes a handoff note to the project's `.penny/` folder.
- A budget guard checks spend before each tool call. It does nothing until you set a budget with `/penny:budget`.

Both hooks always exit successfully, so they never block Claude Code.

## Requirements

Node.js 20 or newer. The plugin uses an installed `penny` command if you have one (`npm install -g penny-code`), and otherwise runs the published `penny-code` package through npx at the exact version this plugin was released with.

## What Penny reads and writes

It reads Claude Code transcripts in `~/.claude/projects` and Codex logs in `~/.codex/sessions`. It writes only to the project's `.penny/` folder, the instruction files you choose to sync, and a cache in `~/.penny/`. Nothing is sent anywhere.

More: [penny-code.vercel.app](https://penny-code.vercel.app) · source: [github.com/sarthwa8/penny](https://github.com/sarthwa8/penny) · license: MIT
