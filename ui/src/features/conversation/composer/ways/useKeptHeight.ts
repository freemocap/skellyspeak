import { useLayoutEffect, useRef, useState } from 'react'

/** Remembers how high an answer was, for what stands in its place until the next one has come: nothing above it moves
 * in between. Give the answer the ref for as long as it is there. */
export function useKeptHeight(there: boolean): { answer: (element: HTMLElement | null) => void; kept: number | undefined } {
  const element = useRef<HTMLElement | null>(null)
  const last = useRef<number | undefined>(undefined)
  const [kept, setKept] = useState<number | undefined>(undefined)
  useLayoutEffect(() => {
    if (!there) { setKept(last.current); return }
    if (!element.current || typeof ResizeObserver === 'undefined') return
    const watch = new ResizeObserver(([entry]) => { last.current = Math.round(entry.contentRect.height) || last.current })
    watch.observe(element.current)
    return () => watch.disconnect()
  }, [there])
  return { answer: node => { element.current = node }, kept }
}
