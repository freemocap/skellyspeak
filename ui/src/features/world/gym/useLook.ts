import { useCallback, useMemo, useRef, useState } from 'react'

/** So long there is to look at what came of a take before it goes on by itself. */
export const LOOK_MS = 5000

/** Waits until somebody has seen enough of what came of a take. By itself it only goes on for whoever has chosen that, and not
 * once they have begun to look closer. */
export function useLook(byItself: boolean) {
  const [open, setOpen] = useState(false)
  /** It goes on by itself soon. */
  const [soon, setSoon] = useState(false)
  const settle = useRef<((what: 'again' | 'on') => void) | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const latest = useRef(byItself)
  latest.current = byItself
  const stay = useCallback(() => { clearTimeout(timer.current); setSoon(false) }, [])
  const look = useCallback((signal: AbortSignal) => new Promise<'again' | 'on'>((done, gone) => {
    signal.throwIfAborted()
    const over = () => { stay(); setOpen(false); settle.current = null; signal.removeEventListener('abort', leave) }
    const leave = () => { over(); gone(signal.reason) }
    signal.addEventListener('abort', leave, { once: true })
    settle.current = what => { over(); done(what) }
    setOpen(true)
    if (latest.current) { setSoon(true); timer.current = setTimeout(() => settle.current?.('on'), LOOK_MS) }
  }), [stay])
  const choose = useCallback((what: 'again' | 'on') => settle.current?.(what), [])
  return useMemo(() => ({ open, soon, look, choose, stay }), [open, soon, look, choose, stay])
}
