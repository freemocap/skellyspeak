import type { GymComboView, GymHitView, GymLandedView } from '../../../generated/contracts'
import type { Take } from './round'

/** How a run at the speed bag goes. Words come one at a time, and the next one is there as soon as somebody has said the one
 * before. All of them are recorded in one go, in stretches that are not too long, and what came across of them is known at the
 * end of each. Nothing here knows of a screen or a microphone. */

/** As many as are said in one go, and as many letters, so that a recording fits on a card. */
const [AT_ONCE, LETTERS] = [10, 400]
/** The run in stretches, each of them the places of its words. */
export function stretches(texts: readonly string[]): number[][] {
  const all: number[][] = []
  let letters = 0
  texts.forEach((text, nth) => {
    const last = all.at(-1)
    if (!last || last.length >= AT_ONCE || letters + text.length + 2 > LETTERS) { all.push([nth]); letters = text.length; return }
    last.push(nth)
    letters += text.length + 2
  })
  return all
}

/** What there is to see at one moment. */
export interface Fast {
  /** Which stretch it is, and the places of its words. */
  part: number
  items: readonly number[]
  turn: 'ready' | 'learner' | 'counts' | 'lands'
  /** So long until it begins. */
  count: number | null
  /** Which of them is to be said now. */
  at: number
  hits: readonly GymHitView[]
  landed: GymLandedView | null
  combo: GymComboView | null
  take: Take | null
}

export interface Tools {
  show: (scene: Fast) => void
  prepare: (items: readonly number[], signal: AbortSignal) => Promise<GymComboView>
  /** Puts the microphone on. */
  open: (combo: GymComboView, signal: AbortSignal) => Promise<void>
  /** Until somebody has said something, or would rather go on, or has taken too long. Says whether there was a voice. */
  said: (signal: AbortSignal) => Promise<boolean>
  /** Puts the microphone off and finds out what was said. */
  close: (signal: AbortSignal) => Promise<Take | null>
  land: (combo: GymComboView, take: Take, seconds: number) => Promise<GymLandedView>
  /** One hit, while they speak and once more when it counts. */
  tap: (power: number) => void
  tick: (count: number) => void
  pay: (coins: number) => void
  now: () => number
  wait: (ms: number, signal: AbortSignal) => Promise<void>
}

/** Before the first stretch there is more time than between two of them. */
const COUNTS = [3, 1] as const
const [COUNT_MS, HIT_MS, SEEN_MS] = [750, 130, 1400]
const RIGHT = 70

export async function run(texts: readonly string[], tools: Tools, signal: AbortSignal): Promise<void> {
  for (const [part, items] of stretches(texts).entries()) {
    const show = (turn: Fast['turn'], change: Partial<Fast> = {}) => tools.show({ part, items, turn, count: null, at: 0, hits: [], landed: null, combo: null, take: null, ...change })
    const preparing = tools.prepare(items, signal)
    preparing.catch(() => {})
    for (let count: number = COUNTS[Math.min(part, 1)]; count > 0; count -= 1) { show('ready', { count }); tools.tick(count); await tools.wait(COUNT_MS, signal) }
    const combo = await preparing
    await tools.open(combo, signal)
    signal.throwIfAborted()
    const began = tools.now()
    let ended = began
    for (let at = 0; at < items.length; at += 1) {
      show('learner', { at, combo })
      const voice = await tools.said(signal)
      signal.throwIfAborted()
      if (voice) { ended = tools.now(); tools.tap(0.7) }
    }
    show('counts', { at: items.length, combo })
    const take = await tools.close(signal)
    signal.throwIfAborted()
    if (!take) continue
    const landed = await tools.land(combo, take, Math.max(0.5, (ended - began) / 1000))
    signal.throwIfAborted()
    for (let hit = 0; hit < landed.hits.length; hit += 1) {
      show('lands', { at: items.length, combo, take, landed, hits: landed.hits.slice(0, hit + 1) })
      if (landed.hits[hit].score >= RIGHT) tools.tap(1)
      await tools.wait(HIT_MS, signal)
    }
    if (landed.coins > 0) tools.pay(landed.coins)
    await tools.wait(SEEN_MS, signal)
  }
}
