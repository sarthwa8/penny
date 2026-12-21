export type Estimate = { likely: number; low: number; high: number; atLeast: number; words: number | null; plan: { likely: number; low: number; high: number } | null; window: Window | null }
export type Window = { pct: number; resetsAt: number | null; runsOutAt: number | null; learning: boolean }

declare module 'claude-code' {
  interface PluginState {
    'penny': { next: Estimate | null }
  }
}
