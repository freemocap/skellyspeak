import { useCallback, useState } from 'react'
import { noteFault } from '../../platform/diagnostics/faults'

/** What a game needs that goes on by itself and can be left at any time. */

/** Somebody has gone away, and nothing went wrong. */
export const left = (error: unknown) => (error as { name?: unknown } | null)?.name === 'AbortError'
export const gone = () => new DOMException('They have left.', 'AbortError')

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

/** Something did not work, and can be tried again. */
export interface Trouble { error: unknown; retry: () => void }

/** Does something until it has worked, and says why it did not as long as it has not. */
export function useInsist(scope: string) {
  const [trouble, setTrouble] = useState<Trouble | null>(null)
  const insist = useCallback(async <T,>(work: () => Promise<T>, signal: AbortSignal): Promise<T> => {
    for (;;) {
      signal.throwIfAborted()
      try { return await work() } catch (error) {
        signal.throwIfAborted()
        noteFault(scope, error)
        await new Promise<void>((again, end) => {
          setTrouble({ error, retry: again })
          signal.addEventListener('abort', () => end(signal.reason), { once: true })
        }).finally(() => setTrouble(null))
      }
    }
  }, [scope])
  return { trouble, setTrouble, insist }
}
