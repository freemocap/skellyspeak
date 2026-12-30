import { useCallback, useMemo, useRef, useState } from 'react'
import { noteFault } from '../../platform/diagnostics/faults'

/** What a game needs that goes on by itself and can be left at any time. */

/** Somebody has gone away, and nothing went wrong. */
export const left = (error: unknown) => (error as { name?: unknown } | null)?.name === 'AbortError'
export const gone = () => new DOMException('They have left.', 'AbortError')
/** The core has ended it meanwhile, as when somebody went to practice: there is only ever one of these at a time. Trying again does not
 * help then, and what was done by then counts. A service that could not do something is no reason for that, and has more to tell. */
export const ended = (error: unknown) => { const { code, diagnostics } = (error ?? {}) as { code?: unknown; diagnostics?: unknown }; return code === 'conflict' && diagnostics == null }

/** A signal that follows another one and can also be ended by itself. */
export function under(signal: AbortSignal): AbortController {
  const own = new AbortController()
  if (signal.aborted) own.abort(signal.reason)
  else signal.addEventListener('abort', () => own.abort(signal.reason), { once: true, signal: own.signal })
  return own
}

export const wait = (ms: number, signal: AbortSignal) => new Promise<void>((done, end) => {
  if (signal.aborted) { end(signal.reason); return }
  const stop = () => { clearTimeout(timer); end(signal.reason) }
  const timer = setTimeout(() => { signal.removeEventListener('abort', stop); done() }, ms)
  signal.addEventListener('abort', stop, { once: true })
})

/** What was asked for, or an end to the waiting as soon as somebody goes on without it. */
export const orGone = <T,>(asked: Promise<T>, signal: AbortSignal) => new Promise<T>((done, end) => {
  const stop = () => end(signal.reason)
  if (signal.aborted) stop(); else signal.addEventListener('abort', stop, { once: true })
  asked.then(done, end).finally(() => signal.removeEventListener('abort', stop))
})

/** How often it is looked whether somebody is back, in milliseconds. */
export const BACK_MS = 60
/** Whether somebody is there: the game is in front of them, and nothing lies over it that they read, be it the card of a word or a
 * page of its own. Whatever goes on by itself asks for that first, so that nobody is spoken to or recorded who does something else. */
export interface Presence {
  here: () => boolean
  /** They have opened the card of a word, or closed it again. */
  reads: (open: boolean) => void
  /** Done as soon as they are there, which is at once for whoever has not been away. */
  back: (signal: AbortSignal) => Promise<void>
}

/** `active` is whether the game is in front. */
export function usePresence(active: boolean): Presence {
  const now = useRef({ active, reading: false })
  now.current.active = active
  return useMemo(() => {
    const here = () => now.current.active && !now.current.reading && document.querySelector('dialog[open]') === null
    return { here, reads: open => { now.current.reading = open }, back: async signal => { while (!here()) await wait(BACK_MS, signal); signal.throwIfAborted() } }
  }, [])
}

/** Lets so many things go on at the same time. The others wait, and come after them in the order in which they were asked for. */
export function queue(many: number): <T>(work: () => Promise<T>) => Promise<T> {
  let free = many
  const waiting: (() => void)[] = []
  return async work => {
    if (free > 0) free -= 1; else await new Promise<void>(go => { waiting.push(go) })
    try { return await work() } finally { const next = waiting.shift(); if (next) next(); else free += 1 }
  }
}

/** The last one of them that is wanted. */
export const lastOf = <T,>(all: readonly T[], wanted: (one: T) => boolean): T | undefined => [...all].reverse().find(wanted)

/** Something did not work, and can be tried again. */
export interface Trouble { error: unknown; retry: () => void }

/** Does something until it has worked, and says why it did not as long as it has not. What is over for good is not tried again. */
export function useInsist(scope: string) {
  const [trouble, setTrouble] = useState<Trouble | null>(null)
  /** Everything that has not worked so far. One press is for all of it. */
  const failed = useRef(new Set<() => void>())
  const insist = useCallback(async <T,>(work: () => Promise<T>, signal: AbortSignal): Promise<T> => {
    for (;;) {
      signal.throwIfAborted()
      try { return await work() } catch (error) {
        signal.throwIfAborted()
        if (ended(error)) throw error
        noteFault(scope, error)
        const { current: waiting } = failed
        await new Promise<void>((again, end) => {
          const go = () => { waiting.delete(go); signal.removeEventListener('abort', stop); again() }
          const stop = () => { waiting.delete(go); end(signal.reason) }
          waiting.add(go)
          signal.addEventListener('abort', stop, { once: true })
          setTrouble({ error, retry: () => { for (const one of [...waiting]) one() } })
        }).finally(() => { if (waiting.size === 0) setTrouble(null) })
      }
    }
  }, [scope])
  return { trouble, setTrouble, insist }
}
