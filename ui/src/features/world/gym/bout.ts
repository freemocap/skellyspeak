import type { GymComboView, GymLandedView } from '../../../generated/contracts'
import type { Calls } from './calls'
import { COMBOS_PER_HAND, type Hands } from './hands'
import type { Take } from './round'

/** How a bout at the bag goes. Six lines are on the six punches, and after every few combinations there are others. A combination of
 * numbers is called out, whoever boxes says what is on them in one go, and the next one comes as soon as they have: there is
 * nothing to press, and nobody waits until it was understood. A line that has been said is a punch at once. How much of it came
 * across is known a moment later, while the next combination is called out already. Nothing here knows of a screen, a voice or a
 * microphone. */

/** What there is to do at one moment. */
export interface Bagged {
  /** Which of the bout's combinations it is. One that was not heard comes again at the end. */
  nth: number
  /** The line on each punch. */
  hand: readonly number[]
  /** The punches that are called, and the lines on them. */
  punches: readonly number[]
  order: readonly number[]
  turn: 'deals' | 'calls' | 'learner'
  /** So many of the numbers have been called out. */
  called: number
  /** So many of the lines have been said, as far as one can tell by ear. */
  said: number
  /** Known once it has been called out. */
  combo: GymComboView | null
}

/** One combination, and what is known of it by now. */
export interface Thrown {
  /** One that was not heard comes again: that is another turn of the same one. */
  turn: number
  nth: number
  punches: readonly number[]
  order: readonly number[]
  combo: GymComboView
  take: Take | null
  /** Null until it is known, and for ever if nothing was said or nothing could be made out. */
  landed: GymLandedView | null
  /** Nothing more will come of it. */
  over: boolean
}

export interface Tools {
  show: (scene: Bagged) => void
  /** Other lines are on the punches now, and those will be next. Of the hand, these are called first. */
  deal: (first: { punches: readonly number[]; order: readonly number[] }, hand: readonly number[], ahead: readonly number[], signal: AbortSignal) => Promise<void>
  /** Calls the numbers out. After those whose line is `fresh` it is said as well, for once. `next` is told of each of them. */
  call: (punches: readonly number[], order: readonly number[], fresh: ReadonlySet<number>, next: (called: number) => void, signal: AbortSignal) => Promise<void>
  /** Gets ready what a recording of the combination belongs to. With `again` it is one that was there before and not heard. */
  prepare: (order: readonly number[], again: GymComboView | null, signal: AbortSignal) => Promise<GymComboView>
  /** Listens until they have said it. `said` is told whenever one more line is over, or none if they have begun anew. What was
   * understood comes after that, and null if they have said nothing. */
  listen: (combo: GymComboView, lines: number, said: (count: number) => void, signal: AbortSignal) => Promise<{ understood: Promise<Take | null> } | null>
  land: (combo: GymComboView, take: Take) => Promise<GymLandedView>
  punch: (punch: number) => void
  /** Something new is known of a combination. */
  know: (thrown: Thrown) => void
  /** They have said nothing for a while. It goes on when they want it to. */
  rest: (signal: AbortSignal) => Promise<void>
  wait: (ms: number, signal: AbortSignal) => Promise<void>
}

/** After so many combinations without a word somebody is busy with something else. */
const SILENT = 3
/** What came across at least half was a punch, also if the ear did not make out where it ended. */
const HALF = 50
/** With less than this a line is to come once more. */
const LANDS = 70
const BREATH_MS = 90
/** Nobody keeps more words than this in their head, and nobody wants to wait until they were all read out. */
const MOST_WORDS = 16
/** Where all lines are new, a combination has so many of them at most: each is said to them first. */
const MOST_NEW = 3

/** So many combinations one after the other. */
export async function bout(many: number, calls: Calls, hands: Hands, tools: Tools, signal: AbortSignal): Promise<void> {
  const met = new Set<number>(), coming: { punches: readonly number[] | null; nth: number; lines: readonly number[] | null; before: GymComboView | null }[] = Array.from({ length: many }, (_, nth) => ({ punches: null, nth, lines: null, before: null })), known: Promise<void>[] = []
  let silent = 0
  for (let turn = 0; turn < coming.length; turn += 1) {
    const { nth, lines } = coming[turn], again = lines !== null, before = turn === 0 ? null : hands.hand
    if (!again && turn > 0 && turn % COMBOS_PER_HAND === 0) hands.deal()
    /** There are others now than a moment ago. Whoever wants the same six is not told so. */
    const others = hands.hand !== before
    const punches = coming[turn].punches ?? calls.next(call => hands.words(call) <= MOST_WORDS && !(others && call.length > MOST_NEW))
    if (again) hands.put(punches, lines)
    const hand = [...hands.hand], order = lines ?? punches.map(punch => hand[punch])
    const show = (now: Bagged['turn'], change: Partial<Bagged> = {}) => tools.show({ nth, hand, punches, order, turn: now, called: order.length, said: 0, combo: null, ...change })
    if (others || again) { show('deals', { called: 0 }); await tools.deal({ punches, order }, hand, hands.ahead, signal); signal.throwIfAborted() }
    show('calls', { called: 0 })
    const fresh = new Set(order.filter(item => !met.has(item)))
    // It is got ready while it is called out.
    const [combo] = await Promise.all([tools.prepare(order, coming[turn].before, signal), tools.call(punches, order, fresh, called => show('calls', { called }), signal)])
    signal.throwIfAborted()
    for (const item of order) met.add(item)
    show('learner', { combo })
    let punched = 0
    const heard = await tools.listen(combo, order.length, count => { show('learner', { said: count, combo }); if (count > punched) { tools.punch(punches[count - 1]); punched = count } }, signal)
    signal.throwIfAborted()
    if (!heard) {
      tools.know({ turn, nth, punches, order, combo, take: null, landed: null, over: true })
      silent += 1
      if (silent >= SILENT) { silent = 0; await tools.rest(signal) }
      continue
    }
    silent = 0
    tools.know({ turn, nth, punches, order, combo, take: null, landed: null, over: false })
    const comes = (async () => {
      const take = await heard.understood
      if (signal.aborted) return
      const landed = take && await tools.land(combo, take)
      if (signal.aborted) return
      if (landed && !landed.heard && !again) coming.push({ punches, nth, lines: order, before: combo })
      if (landed?.heard) calls.came(landed.score)
      if (landed?.heard) landed.hits.forEach(({ item, score }, place) => { if (place >= punched && score >= HALF) tools.punch(punches[place]); if (score < LANDS) hands.missed(item) })
      tools.know({ turn, nth, punches, order, combo, take, landed: landed?.heard ? landed : null, over: true })
    })()
    // Whatever goes wrong with it is heard of where it is waited for.
    comes.catch(() => {})
    known.push(comes)
    await tools.wait(BREATH_MS, signal)
    // What is still open at the end may have to come once more.
    if (turn === coming.length - 1) await Promise.all(known)
  }
  await Promise.all(known)
}
