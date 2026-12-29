import { useEffect, useMemo, useState } from 'react'
import { useReducedMotion } from '../../platform/appearance/motion'
import { playEffect } from '../../platform/audio/world/world-sound'

const LETTER_MS = 42

/** Something a villager says, appearing as they say it. The whole line is laid out
 * from the start and uncovered, so letters that join keep their joined shapes and
 * nothing moves. Screen readers get the finished line once. */
export function SpokenLine({ text, language, direction, voice, speedMs = LETTER_MS, onSpoken }: {
  text: string; language: string | undefined; direction: 'ltr' | 'rtl'
  /** How high they speak, in Hz. */
  voice?: number
  /** Milliseconds between letters. Defaults to the calm village cadence. */
  speedMs?: number
  onSpoken: () => void
}) {
  const still = useReducedMotion()
  const letters = useMemo(() => Array.from(new Intl.Segmenter(language, { granularity: 'grapheme' }).segment(text), part => part.segment), [text, language])
  const [spoken, setSpoken] = useState(0)
  const done = still || spoken >= letters.length
  useEffect(() => { setSpoken(0) }, [text])
  useEffect(() => {
    if (done) { onSpoken(); return }
    // Murmured rather than read: every other letter is a syllable of theirs.
    if (voice && spoken % 2 === 0 && /\p{L}/u.test(letters[spoken])) playEffect({ kind: 'syllable', voice })
    const next = setTimeout(() => setSpoken(count => count + 1), speedMs)
    return () => clearTimeout(next)
  }, [done, spoken, onSpoken, voice, speedMs, letters])
  return <p className="spoken-line" lang={language} dir={direction} onPointerDown={() => setSpoken(letters.length)}>
    <span className="sr-only">{text}</span>
    <span aria-hidden="true">{done ? text : <>{letters.slice(0, spoken).join('')}<span className="unspoken">{letters.slice(spoken).join('')}</span></>}</span>
  </p>
}
