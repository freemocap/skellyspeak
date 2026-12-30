import { wait } from '../going'

/** The time of a game. It stands still for as long as somebody reads, and whatever waits by it waits for so much longer. */
export interface GameClock {
  hold: (on: boolean) => void
  /** The time in milliseconds, without all that it stood still for. */
  now: () => number
  wait: (ms: number, signal: AbortSignal) => Promise<void>
}

export function createGameClock(): GameClock {
  /** Since when it stands still, and for how long it has before. */
  let [since, lost]: [number | null, number] = [null, 0]
  let waiting: (() => void)[] = []
  const now = () => (since ?? performance.now()) - lost
  /** Until it goes on. */
  const going = (signal: AbortSignal) => new Promise<void>((go, end) => {
    if (signal.aborted) { end(signal.reason); return }
    const stop = () => end(signal.reason)
    waiting.push(() => { signal.removeEventListener('abort', stop); go() })
    signal.addEventListener('abort', stop, { once: true })
  })
  return {
    now,
    hold(on) {
      if (on === (since !== null)) return
      if (on) { since = performance.now(); return }
      lost += performance.now() - since!
      since = null
      const all = waiting
      waiting = []
      for (const go of all) go()
    },
    async wait(ms, signal) {
      for (const until = now() + ms; ;) {
        if (since !== null) await going(signal)
        const left = until - now()
        if (left <= 0) { signal.throwIfAborted(); return }
        await wait(left, signal)
      }
    },
  }
}
