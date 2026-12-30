import type { GymLineView } from '../../../generated/contracts'

/** How much of a line is covered when it is lifted. As with any weight there is a little more of it each time that it went
 * well, and a little less when it did not. */

export type Load = 'easy' | 'normal' | 'hard'
export const LOADS: readonly Load[] = ['easy', 'normal', 'hard']

/** From nothing covered to everything, as a share of the words. */
export const SHARES = [0, 0.25, 0.5, 0.75, 1] as const
const MOST = SHARES.length - 1

/** Where a line begins and how far it goes, and from which score on it gets more or less. */
const WAYS: Record<Load, { first: number; last: number; more: number; less: number }> = {
  easy: { first: 0, last: 1, more: 85, less: 60 },
  // Something of it is always there to read, so that it stays about the language and not about how much one can remember.
  normal: { first: 0, last: MOST - 1, more: 80, less: 50 },
  hard: { first: 2, last: MOST, more: 70, less: 30 },
}

/** So much is covered of a line at first. One that was held well before begins one step below that. */
export function firstStep(line: Pick<GymLineView, 'words' | 'held'>, load: Load): number {
  const { first, last } = WAYS[load], held = line.held / Math.max(1, line.words.length)
  const reached = SHARES.filter(share => share <= held + 0.01).length - 1
  return Math.min(last, Math.max(first, load === 'easy' ? first : reached - 1))
}

/** What comes after a lift with this score. */
export function nextStep(step: number, score: number, load: Load): number {
  const { first, last, more, less } = WAYS[load]
  return Math.max(Math.min(first, step), Math.min(last, score >= more ? step + 1 : score < less ? step - 1 : step))
}

/** Which of so many words are covered at a step. They stand as far from one another as they can, and `turn` moves them on, so
 * that not always the same ones are. */
export function cover(words: number, step: number, turn: number): ReadonlySet<number> {
  const share = SHARES[Math.max(0, Math.min(MOST, step))], many = share === 0 ? 0 : Math.max(1, Math.round(words * share))
  const from = (turn * 0.618) % 1
  return new Set(Array.from({ length: Math.min(words, many) }, (_, nth) => Math.floor((nth + from) * words / many) % words))
}

/** How long somebody may think before a take ends by itself, in milliseconds, by what they chose and how much they have to
 * say from memory. Whoever only reads needs no more than half of it. */
export const pauseFor = (chosen: number, covered: number): number => covered > 0 ? chosen : Math.max(900, chosen / 2)
