import { useLayoutEffect, useRef, type ReactNode } from 'react'

/** Less room than this over the answer is not enough to read in, in CSS pixels. */
const LEAST = 300

/** Something to read while one answers. It opens over what was said and leaves the answer free, and never goes over the
 * top of the talk. Where the answer is so high that there is too little room above it, it opens over the answer as well. */
export function TalkSheet({ children }: { children: ReactNode }) {
  const sheet = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const element = sheet.current, answer = element?.closest('.composer'), said = element?.closest('.conversation-holder')?.querySelector('.stream')
    if (!element || !answer || !said) return
    const lay = () => {
      const { top } = said.getBoundingClientRect(), own = answer.getBoundingClientRect(), over = own.top - top < LEAST
      element.toggleAttribute('data-over', over)
      element.style.maxHeight = `${Math.round((over ? own.bottom : own.top) - top)}px`
    }
    lay()
    const watch = new ResizeObserver(lay)
    for (const part of [answer, said]) watch.observe(part)
    return () => watch.disconnect()
  }, [])
  return <div className="talk-drop" ref={sheet}>{children}</div>
}
