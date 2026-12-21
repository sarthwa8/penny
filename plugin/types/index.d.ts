export type Estimate = { likely: number; low: number; high: number; atLeast: number; words: number | null; plan: { likely: number; low: number; high: number } | null }

declare module 'claude-code' {
  interface PluginState {
    'penny': { next: Estimate | null }
  }
}
