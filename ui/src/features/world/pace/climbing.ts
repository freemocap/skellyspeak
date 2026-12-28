import type { Facing } from '../art/people'
import { footing, type StairsPlan } from '../art/stairs'

/** How the stairs change where it can be seen: a stone falls into place, a step stands, and he hops to where talks are
 * from now on. Nothing here draws. */

/** One moment of it. */
export interface Pose {
  plan: StairsPlan
  x: number
  y: number
  facing: Facing
  frame: number
  /** He looks the other way. */
  flip: boolean
  /** The stones that were not there before, and how far they still have to fall. */
  falling: { before: StairsPlan; above: number } | null
}

interface Act { ms: number; at: (share: number) => Pose }

const [FALL_MS, HOP_MS] = [300, 430]
const [DROP, HOP] = [26, 11]
const soft = (share: number) => share * share * (3 - 2 * share)

export const standingOn = (plan: StairsPlan): Pose => ({ plan, ...footing(plan.now, plan.count), facing: 'down', frame: 0, flip: false, falling: null })

const fall = (before: StairsPlan, plan: StairsPlan): Act => ({ ms: FALL_MS, at: share => ({ ...standingOn(plan), falling: { before, above: DROP * (1 - share * share) } }) })

const hop = (on: StairsPlan, from: number, to: number): Act => {
  const [here, there] = [footing(from, on.count), footing(to, on.count)]
  return {
    ms: HOP_MS,
    at: share => {
      // He bends his knees before it, and after.
      const air = Math.max(0, Math.min(1, (share - 0.14) / 0.72)), way = soft(air)
      return { plan: on, x: here.x + (there.x - here.x) * way, y: here.y + (there.y - here.y) * way - Math.sin(Math.PI * air) * HOP, facing: 'side', frame: air > 0 && air < 1 ? 1 : 0, flip: to < from, falling: null }
    },
  }
}

/** Everything that happens between two states, one after the other. */
function acts(before: StairsPlan, after: StairsPlan): Act[] {
  const all: Act[] = []
  const up = after.step > before.step
  const laid = up ? 1 : after.step === before.step ? after.laid : 0
  let on = before
  if (laid > before.laid && before.step + 1 < before.count) { on = { ...before, enough: after.enough, laid }; all.push(fall(before, on)) }
  if (up) on = { ...after, now: before.now, laid: 0 }
  const way = Math.sign(after.now - before.now)
  for (let at = before.now; at !== after.now; at += way) all.push(hop(on, at, at + way))
  return all
}

/** What can be seen so many milliseconds after something has changed, or nothing once it is over. */
export function climbing(before: StairsPlan, after: StairsPlan): (ms: number) => Pose | null {
  const all = acts(before, after)
  return ms => {
    let left = ms
    for (const act of all) { if (left < act.ms) return act.at(left / act.ms); left -= act.ms }
    return null
  }
}
