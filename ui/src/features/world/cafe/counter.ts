import type { CafeGuestView, CafeItem, CafeServedView, CafeShiftView } from '../../../generated/contracts'
import { left as gone, under } from '../going'

/** How a shift behind the counter goes: who comes, who is speaking, and who has what they wanted. Nothing here knows of a
 * screen, a voice or the core: whoever runs a shift brings those along. Only ever one guest speaks. */

export type Mood = 'waiting' | 'puzzled' | 'glad'
/** Somebody at the counter. */
export interface Standing {
  guest: CafeGuestView
  /** Which place they stand at, counted from Skelly. */
  seat: number
  mood: Mood
  /** How often they were brought something else. */
  misses: number
  /** They have said what they want. */
  told: boolean
}
export interface Scene {
  standing: readonly Standing[]
  speaking: number | null
  served: number
  /** Seconds that are left, or null without a clock. */
  left: number | null
}
export const NOBODY: Scene = { standing: [], speaking: null, served: 0, left: null }

export interface Tools {
  show: (scene: Scene) => void
  /** Gets the voice of somebody who is on their way. They come once it is there, or once it is clear that it will not be. */
  ready: (guest: CafeGuestView) => Promise<void>
  /** Until somebody who has come in stands at the counter. Nobody says anything on the way there. */
  arrive: (guest: CafeGuestView, signal: AbortSignal) => Promise<void>
  /** Says an order in the voice of the guest, to its end. */
  say: (guest: CafeGuestView, signal: AbortSignal) => Promise<void>
  serve: (guest: CafeGuestView, tray: readonly CafeItem[]) => Promise<CafeServedView>
  /** Somebody has paid so much, at their place. */
  pay: (coins: number, seat: number) => void
  wait: (ms: number, signal: AbortSignal) => Promise<void>
  /** The time in milliseconds, from wherever it is counted. */
  now: () => number
}

/** How long somebody stands there with what they wanted before they go, and until the next one comes. */
const GLAD_MS = 1100
const NEXT_MS = 420
/** In the rush the next one comes after so long, and a little earlier or later every time. */
const RUSH_MS = 900
/** So long nobody says anything between two who speak. */
const BREATH_MS = 180
/** So many are on their way with their voice at a time. */
const AHEAD = 3
/** How often the clock is looked at. */
const TICK_MS = 250

export interface Counter {
  /** Hands somebody what is on the tray. Says whether it was what they wanted, or null if they are not waiting for anything. */
  hand: (nth: number, tray: readonly CafeItem[]) => Promise<boolean | null>
  /** Lets somebody say it again, at once. */
  again: (nth: number) => void
  /** Nobody says anything as long as this is on. */
  hush: (on: boolean) => void
  /** Until everybody has been served, or the time is up. */
  readonly over: Promise<void>
}

/** `seats` is for how many there is room on the screen, which may be fewer than would come at a time. */
export function openCounter(shift: CafeShiftView, seats: () => number, tools: Tools, signal: AbortSignal): Counter {
  let standing: readonly Standing[] = []
  let [speaking, served, next]: [number | null, number, number] = [null, 0, 0]
  let left = shift.seconds
  let hushed = false
  /** Whose turn it is to say something, and what ends the voice that is heard now. */
  let queue: number[] = []
  let voice: AbortController | null = null
  let wake: (() => void) | null = null
  const being = new Set<number>()
  const shut = under(signal), until = shut.signal

  const show = () => tools.show({ standing, speaking, served, left })
  const change = (nth: number, how: Partial<Standing>) => { standing = standing.map(one => one.guest.nth === nth ? { ...one, ...how } : one); show() }
  const find = (nth: number) => standing.find(({ guest }) => guest.nth === nth)
  const stir = () => { wake?.(); wake = null }
  const forget = (nth: number) => { queue = queue.filter(other => other !== nth); if (speaking === nth) voice?.abort() }

  /** One after the other says what they want, as long as the shift lasts. */
  async function talk(): Promise<void> {
    while (!until.aborted) {
      const nth = hushed ? undefined : queue.shift(), one = nth === undefined ? undefined : find(nth)
      if (!one) {
        if (nth === undefined) await new Promise<void>(done => { wake = done })
        continue
      }
      const own = under(until)
      voice = own
      speaking = nth!
      show()
      let whole = true
      await tools.say(one.guest, own.signal).catch((error: unknown) => { if (!gone(error)) throw error; whole = false })
      own.abort()
      voice = null
      speaking = null
      // Whoever was cut off in the middle of it, because nobody was there any more, says it again.
      if (!whole && hushed && find(nth!)?.told === false) { queue = [nth!, ...queue]; show() }
      else if (find(nth!)?.mood !== 'glad') change(nth!, { told: true, mood: 'waiting' })
      await tools.wait(BREATH_MS, until)
    }
  }

  const coming = new Map<number, Promise<void>>()
  /** The voices of the next few are fetched before they come. */
  const expect = () => { for (const guest of shift.guests.slice(next, next + AHEAD)) if (!coming.has(guest.nth)) coming.set(guest.nth, tools.ready(guest)) }

  async function come(): Promise<void> {
    const guest = shift.guests[next], room = Math.max(1, Math.min(shift.atOnce, seats()))
    const free = Array.from({ length: room }, (_, seat) => seat).find(seat => !standing.some(one => one.seat === seat))
    if (!guest || free === undefined) return
    expect()
    await coming.get(guest.nth)
    until.throwIfAborted()
    next += 1
    expect()
    standing = [...standing, { guest, seat: free, mood: 'waiting', misses: 0, told: false }]
    show()
    // Whoever was served on the way in has nothing more to say.
    void tools.arrive(guest, until).then(() => { if (find(guest.nth)?.mood === 'waiting') { queue.push(guest.nth); stir() } }, () => {})
  }

  async function guests(): Promise<void> {
    while (!until.aborted && (next < shift.guests.length || standing.length > 0)) {
      const before = next
      await come()
      // Without a clock nobody comes before the one at the counter has gone.
      await tools.wait(before === next ? 80 : shift.seconds === null ? NEXT_MS : RUSH_MS * (0.7 + (next * 37 % 10) / 12), until)
    }
  }

  async function clock(): Promise<void> {
    if (left === null) return
    let [before, shown] = [tools.now(), left]
    while (left > 0) {
      await tools.wait(TICK_MS, until)
      const now = tools.now()
      // It stands still while nobody is there.
      if (standing.length > 0) left = Math.max(0, left - (now - before) / 1000)
      before = now
      if (Math.ceil(left) !== Math.ceil(shown)) { shown = left; show() }
    }
  }

  const over = (async () => {
    show()
    const talking = talk()
    const end = shift.seconds === null ? guests() : Promise.race([guests(), clock()])
    try { await Promise.race([end, talking]) } finally { shut.abort(new DOMException('The shift is over.', 'AbortError')); stir() }
    await talking.catch((error: unknown) => { if (!gone(error)) throw error })
    signal.throwIfAborted()
    standing = []
    speaking = null
    show()
  })()
  // Whoever leaves does not wait for it.
  over.catch(() => {})

  return {
    over,
    async hand(nth, tray) {
      const one = find(nth)
      if (!one || one.mood === 'glad' || being.has(nth) || until.aborted) return null
      being.add(nth)
      try {
        const { right, coins } = await tools.serve(one.guest, tray)
        if (until.aborted) return right
        forget(nth)
        if (!right) {
          change(nth, { mood: 'puzzled', misses: one.misses + 1 })
          queue = [nth, ...queue]
          stir()
          return false
        }
        served += 1
        change(nth, { mood: 'glad' })
        tools.pay(coins, one.seat)
        void tools.wait(GLAD_MS, until).then(() => { standing = standing.filter(({ guest }) => guest.nth !== nth); show() }, () => {})
        return true
      } finally { being.delete(nth) }
    },
    again(nth) {
      if (find(nth)?.mood === 'glad' || !find(nth)) return
      forget(nth)
      queue = [nth, ...queue]
      if (speaking !== null && speaking !== nth) voice?.abort()
      stir()
    },
    hush(on) {
      hushed = on
      if (on) voice?.abort(); else stir()
    },
  }
}
