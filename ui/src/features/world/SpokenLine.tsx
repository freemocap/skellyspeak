import { useEffect, useMemo, useState } from 'react'
import { useReducedMotion } from '../../platform/appearance/motion'

const LETTER_MS = 42

/** Something a villager says, appearing as they say it. The whole line is laid out
 * from the start and uncovered, so letters that join keep their joined shapes and
 * nothing moves. Screen readers get the finished line once. */
export function SpokenLine({ text, language, direction, onSpoken }: { text: string; language: string | undefined; direction: 'ltr' | 'rtl'; onSpoken: () => void }) {
  const still = useReducedMotion()
  const letters = useMemo(() => Array.from(new Intl.Segmenter(language, { granularity: 'grapheme' }).segment(text), part => part.segment), [text, language])
  const [spoken, setSpoken] = useState(0)
  const done = still || spoken >= letters.length
  useEffect(() => { setSpoken(0) }, [text])
  useEffect(() => {
    if (done) { onSpoken(); return }
    const next = setTimeout(() => setSpoken(count => count + 1), LETTER_MS)
    return () => clearTimeout(next)
  }, [done, spoken, onSpoken])
  return <p className="spoken-line" lang={language} dir={direction} onPointerDown={() => setSpoken(letters.length)}>
    <span className="sr-only">{text}</span>
    <span aria-hidden="true">{done ? text : <>{letters.slice(0, spoken).join('')}<span className="unspoken">{letters.slice(spoken).join('')}</span></>}</span>
  </p>
}
