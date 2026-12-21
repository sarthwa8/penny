// Penny's estimate inside Claude Code. Claude Code doesn't let a plugin read
// the prompt box before Enter, so this is the closest it gets:
//  - a row above the prompt: what the next message will likely cost here,
//    refreshed after every turn;
//  - when you send, a status line pricing that exact message, wording included.
//  - on a Pro/Max plan, it hands Penny the 5-hour and weekly use each time
//    they move (the desktop app never runs a status line command, so this is
//    the only way Penny sees them there), and the row speaks the limit.
// Fails open: if penny is missing, slow or errors, nothing shows and nothing waits.
import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Estimate } from '../types'

const next = atom({ plugin: 'penny', key: 'next' } as const, null)

const money = (n: number) => (n > 0 && n < 0.01 ? '<$0.01' : n < 10 ? `$${n.toFixed(2)}` : `$${n.toFixed(0)}`)
const pts = (p: number) => (p < 0.1 ? '<0.1%' : p < 1 ? `${p.toFixed(1)}%` : `${Math.round(p)}%`)
// on a Pro/Max plan, in points of the 5-hour window; otherwise dollars
const clock = (ms: number) => {
  const d = new Date(ms)
  const h = d.getHours()
  return `${h % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')}${h < 12 ? 'am' : 'pm'}`
}
const range = (e: Estimate) =>
  e.plan
    ? `about ${pts(e.plan.likely)} of your 5-hour window · ${pts(e.plan.low)}–${pts(e.plan.high)}`
    : money(e.low) === money(e.high)
      ? `about ${money(e.likely)}`
      : `likely ${money(e.likely)} · ${money(e.low)}–${money(e.high)}`

type Api = EngineInterface

// ask penny; undefined on any failure
async function penny($: Api): Promise<string[]> {
  const script = `${$.plugin.root}/scripts/penny.sh`
  return (await $.fs.exists(script)) ? ['bash', script] : ['penny']
}

async function estimate($: Api, prompt?: string): Promise<Estimate | undefined> {
  try {
    const { transcriptPath } = await $.session.info()
    const argv = [...(await penny($)), 'estimate', '--json', ...(transcriptPath ? ['--session', transcriptPath] : []), ...(prompt ? [prompt] : [])]
    const out = await $.process.run(argv, { timeoutMs: 8000 })
    if (out.exitCode !== 0) return undefined
    const j = JSON.parse(out.stdout)
    if (!j.next) return undefined
    const w = j.plan?.fiveHour
    return {
      likely: j.next.typical,
      low: j.next.low,
      high: j.next.high,
      atLeast: j.atLeastUsd ?? 0,
      words: j.next.words ?? null,
      plan: j.plan?.next ?? null,
      window: w ? { pct: w.pct, resetsAt: w.resetsAt ? w.resetsAt * 1000 : null, runsOutAt: j.plan.runsOutAt ?? null, learning: !j.plan.rate } : null,
    }
  } catch {
    return undefined
  }
}

async function refresh($: Api): Promise<void> {
  const e = await estimate($)
  await update($, next, () => e ?? null)
}

async function priceSent($: Api, text: string): Promise<void> {
  const est = await estimate($, text)
  if (!est) return
  const how = est.words == null ? '' : est.words >= 1.15 ? ' · reads like a bigger job' : est.words <= 0.87 ? ' · reads like a small one' : ''
  $.ui.status(`penny: this message ${range(est)}${how}`)
}

// Hand Penny the plan windows in the shape Claude Code's status line gets them;
// `penny cc statusline` records them (and prints a line nobody reads here).
async function record($: Api, limits: { kind: string; percentUsed: number; resetsAt?: string }[]): Promise<void> {
  const win = (kind: string) => {
    const l = limits.find(x => x.kind === kind)
    return l ? { used_percentage: l.percentUsed, resets_at: l.resetsAt ? Math.round(Date.parse(l.resetsAt) / 1000) : undefined } : undefined
  }
  const five_hour = win('five_hour')
  const seven_day = win('seven_day')
  if (!five_hour && !seven_day) return
  const { transcriptPath } = await $.session.info()
  const stdin = JSON.stringify({ transcript_path: transcriptPath, rate_limits: { five_hour, seven_day } })
  await $.process.run([...(await penny($)), 'cc', 'statusline'], { stdin, timeoutMs: 8000, env: { PENNY_HOOK: '1' } })
}

export const register: Register = on => {
  on('session.measure', async ($, e, nx) => {
    if (e.rateLimits.length && (e.changed.includes('rateLimits') || e.changed.includes('cost'))) {
      // record, then refresh the row so it shows the new window
      void record($, e.rateLimits)
        .then(() => refresh($))
        .catch(() => undefined)
    }
    return nx(e)
  })

  on('session.start', async ($, e, nx) => {
    void refresh($).catch(() => undefined)
    return nx(e)
  })

  on('prompt.submit', async ($, e, nx) => {
    if (!e.command && e.text.trim()) {
      // don't hold the prompt up: price it alongside
      void priceSent($, e.text).catch(() => undefined)
    }
    return nx(e)
  })

  on('turn.complete', async ($, e, nx) => {
    void refresh($).catch(() => undefined)
    return nx(e)
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, nx) => {
    const est = await read($, next)
    if (!est || e.props.hasSurvey) return nx(e)
    const { Box, Text } = $.ui.resolve(e)
    const w = est.window
    const parts = ['penny']
    if (w) parts.push(`5h ${Math.round(w.pct)}% used${w.resetsAt ? `, resets ${clock(w.resetsAt)}` : ''}`)
    parts.push(`next message ${range(est)}`)
    if (w?.runsOutAt) parts.push(`runs out ~${clock(w.runsOutAt)} at this pace`)
    else if (w?.learning) parts.push('learning how much of your limit a message takes')
    if (!est.plan) parts.push(`never less than ${money(est.atLeast)}`)
    return (
      <Box gap="sm">
        <Text dimColor>{parts.join(' · ')}</Text>
      </Box>
    )
  })
}
