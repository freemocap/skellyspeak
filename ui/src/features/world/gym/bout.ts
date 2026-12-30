import type { GymComboView, GymHitView, GymLandedView } from '../../../generated/contracts'
import type { Take } from './round'

/** How a bout at the bag goes. Six lines are on the six punches. A combination of numbers is called out, and whoever boxes says
 * what is on them, in that order and in one go. After that each of them lands as hard as it came across. Nothing here knows of a
 * screen, a voice or a microphone. */

export interface Combo { view: GymComboView; order: readonly number[] }
/** What there is to see at one moment. */
export interface Bagged {
  /** Which of the bout's combinations it is, or null while each line is said with its punch first. */
  nth: number | null
  order: readonly number[]
  turn: 'calls' | 'learner' | 'lands' | 'look'
  /** So many of the numbers have been called out. */
  called: number
  /** What has landed, one after the other. */
  hits: readonly GymHitView[]
  unheard: string | null
  combo: GymComboView | null
  take: Take | null
  landed: GymLandedView | null
}

export interface Tools {
  show: (scene: Bagged) => void
  /** Says one line in its voice, to its end. */
  say: (item: number, signal: AbortSignal) => Promise<void>
  /** Calls numbers out. `next` is told of each of them as it is said. */
  call: (order: readonly number[], next: (called: number) => void, signal: AbortSignal) => Promise<void>
  /** Gets ready what a recording of the combination belongs to. */
  prepare: (order: readonly number[], signal: AbortSignal) => Promise<GymComboView>
  /** Waits until it has been said. Null if they would rather go on. */
  take: (combo: GymComboView, signal: AbortSignal) => Promise<Take | null>
  land: (combo: GymComboView, take: Take) => Promise<GymLandedView>
  /** Throws the punch that a line is on, this hard, and is done when it has landed. */
  punch: (item: number, power: number) => Promise<void>
  look: (signal: AbortSignal) => Promise<'again' | 'on'>
  pay: (coins: number) => void
  done: (nth: number, score: number | null) => void
  wait: (ms: number, signal: AbortSignal) => Promise<void>
}

const QUIET_MS = 200
const NOTHING = { called: 0, hits: [], unheard: null, combo: null, take: null, landed: null }

/** Each line once with the punch that it is on. */
export async function shadow(items: number, tools: Tools, signal: AbortSignal): Promise<void> {
  for (let item = 0; item < items; item += 1) {
    signal.throwIfAborted()
    tools.show({ ...NOTHING, nth: null, order: [item], turn: 'calls', called: 1 })
    await Promise.all([tools.say(item, signal), tools.punch(item, 0.5)])
    await tools.wait(QUIET_MS, signal)
  }
}

/** One combination after the other. */
export async function bout(calls: readonly (readonly number[])[], tools: Tools, signal: AbortSignal): Promise<void> {
  for (const [nth, order] of calls.entries()) {
    const show = (turn: Bagged['turn'], change: Partial<Bagged> = {}) => tools.show({ ...NOTHING, nth, order, turn, called: order.length, ...change })
    show('calls', { called: 0 })
    // It is got ready while it is called out.
    const [combo] = await Promise.all([tools.prepare(order, signal), tools.call(order, called => show('calls', { called }), signal)])
    signal.throwIfAborted()
    let best: number | null = null
    for (;;) {
      show('learner', { combo })
      let [take, landed]: [Take | null, GymLandedView | null] = [null, null]
      while (!landed) {
        take = await tools.take(combo, signal)
        signal.throwIfAborted()
        if (!take) break
        const came = await tools.land(combo, take)
        signal.throwIfAborted()
        if (came.heard) landed = came; else show('learner', { combo, unheard: came.transcript, take })
      }
      if (!landed) break
      for (let hit = 0; hit < landed.hits.length; hit += 1) {
        await tools.punch(landed.hits[hit].item, landed.hits[hit].score / 100)
        signal.throwIfAborted()
        show('lands', { combo, take, landed, hits: landed.hits.slice(0, hit + 1) })
      }
      if (landed.coins > 0) tools.pay(landed.coins)
      best = Math.max(best ?? 0, landed.score)
      show('look', { combo, take, landed, hits: landed.hits })
      if (await tools.look(signal) === 'on') break
      await tools.wait(QUIET_MS, signal)
    }
    signal.throwIfAborted()
    tools.done(nth, best)
  }
}
