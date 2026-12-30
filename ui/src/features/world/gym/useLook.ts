import { useCallback, useMemo, useRef, useState } from 'react'
import type { Presence } from '../going'

/** Waits until somebody has seen enough of what came of a take. By itself it only goes on for whoever has chosen that, and not
 * once they have begun to look closer, or while they read something else. */
export function useLook(byItself: boolean, present: Presence) {
  const [open, setOpen] = useState(false)
  /** It goes on by itself after so many milliseconds, or not at all. */
  const [soon, setSoon] = useState<number | null>(null)
  const settle = useRef<((what: 'again' | 'on') => void) | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  /** They look closer, so that nothing goes on before they say so. */
  const closer = useRef(false)
  const latest = useRef(byItself)
  latest.current = byItself
  const stay = useCallback(() => { closer.current = true; clearTimeout(timer.current); setSoon(null) }, [])
  /** `after` is something that has to be over before the time runs. Whoever has seen enough does not have to wait for it. */
  const look = useCallback((signal: AbortSignal, ms: number, after?: Promise<unknown>) => new Promise<'again' | 'on'>((done, gone) => {
    signal.throwIfAborted()
    const over = () => { stay(); setOpen(false); settle.current = null; signal.removeEventListener('abort', leave) }
    const leave = () => { over(); gone(signal.reason) }
    const chosen = (what: 'again' | 'on') => { over(); done(what) }
    const runs = () => {
      if (settle.current !== chosen || !latest.current || closer.current) return
      setSoon(ms); timer.current = setTimeout(() => { if (present.here()) settle.current?.('on'); else stay() }, ms)
    }
    signal.addEventListener('abort', leave, { once: true })
    settle.current = chosen; closer.current = false
    setOpen(true)
    if (after) after.then(runs, runs); else runs()
  }), [present, stay])
  const choose = useCallback((what: 'again' | 'on') => settle.current?.(what), [])
  return useMemo(() => ({ open, soon, look, choose, stay }), [open, soon, look, choose, stay])
}
