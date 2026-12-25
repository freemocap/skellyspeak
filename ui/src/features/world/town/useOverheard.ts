import { useEffect, useState } from 'react'
import type { LocalPhrases } from '../../../domain/world/phrasebook'
import { remark, type Remark } from './guests'

/** From one line at the tables to the next, and how long each can be read. */
const [EVERY_MS, SHOWN_MS] = [4600, 3700]

/** What can be heard at the tables at this moment, from one guest at a time. `nth` tells one line
 * from the next. */
export function useOverheard(guests: number, phrases: LocalPhrases | null, listening: boolean): Remark & { nth: number } | null {
  const [nth, setNth] = useState(-1)
  const [silent, setSilent] = useState(true)
  const hears = listening && guests > 0 && phrases !== null
  useEffect(() => {
    if (!hears) { setSilent(true); return }
    let hush: ReturnType<typeof setTimeout>
    const speak = () => { setNth(last => last + 1); setSilent(false); hush = setTimeout(() => setSilent(true), SHOWN_MS) }
    const [first, timer] = [setTimeout(speak, EVERY_MS / 2), setInterval(speak, EVERY_MS)]
    return () => { clearTimeout(first); clearInterval(timer); clearTimeout(hush) }
  }, [hears])
  const said = hears && !silent ? remark(Math.max(0, nth), guests, phrases) : null
  return said && { ...said, nth }
}
