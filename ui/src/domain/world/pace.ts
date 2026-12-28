import { DIFFICULTY_LEVELS, type Difficulty, type PaceSide, type PaceView, type PacingAsks, type PacingSide, type TalkView } from '../../generated/contracts'

/** How talks follow the learner, as screens show it. The rule itself is in native/src/learning/learner/pacing. */

export const ASKS: readonly PacingAsks[] = ['word', 'sentence', 'reason']
/** How many steps each side has. */
export const STEPS: Record<PacingSide, number> = { understanding: DIFFICULTY_LEVELS.length, speaking: ASKS.length }

/** What a side looks like: the step that talks are held at, how much of the next one is laid, and the step of the next
 * talk, which can be another one already. */
export interface Standing { count: number; step: number; next: number; laid: number; enough: number }
export function standing(side: PacingSide, { step: next, goodTalks, enough }: PaceSide, now: number): Standing {
  return { count: STEPS[side], step: now, next, laid: next > now ? 1 : next < now ? 0 : Math.min(1, goodTalks / enough), enough }
}
/** Where a chosen level stands: everything below it is there, and nothing leads on. */
export const fixedAt = (side: PacingSide, step: number): Standing => ({ count: STEPS[side], step, next: step, laid: 0, enough: 1 })

/** Both sides as they are drawn, in a talk that is going on or wherever the learner stands. */
export function drawnOn(pace: PaceView, talk: Pick<TalkView, 'level' | 'asks'> | null): Record<PacingSide, Standing> {
  const held = heldAt(pace, talk)
  const drawn = (side: PacingSide) => pace.follows ? standing(side, pace[side], held[side]) : fixedAt(side, held[side])
  return { understanding: drawn('understanding'), speaking: drawn('speaking') }
}

/** Where messages are held on both sides: in a talk that is going on, or wherever they stand. */
export function heldAt(pace: PaceView, talk: Pick<TalkView, 'level' | 'asks'> | null): Record<PacingSide, number> {
  if (talk) return { understanding: levelStep(talk.level), speaking: ASKS.indexOf(talk.asks) }
  // Beside a chosen level stands how much it asks for, which is as much as fits.
  if (pace.chosen) { const step = levelStep(pace.chosen); return { understanding: step, speaking: Math.min(step, STEPS.speaking - 1) } }
  return { understanding: pace.understanding.step, speaking: pace.speaking.step }
}
export const levelStep = (level: Difficulty): number => DIFFICULTY_LEVELS.indexOf(level)
