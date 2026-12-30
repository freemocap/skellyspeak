import { useCallback, useEffect, useRef, useState } from 'react'
import { useI18n } from '../../../components/localization/i18n'
import { useReadingLookup, type ReadingScope } from '../../../components/reading/ReadingContext'
import type { Shown } from '../../../domain/conversation/answer-ways'
import type { GlossSegment } from '../../../generated/contracts'
import { noteFault } from '../../../platform/diagnostics/faults'
import { left } from '../going'

/** A line of a game. What came with the language says itself what it means, and of what was said in a talk that may be saved. */
export interface Known { text: string; varietyId: string; label?: string | null; meaning?: string | null; romanized?: string | null }
/** What there is to know about a line besides its words: what it means, how it is read, and the notes on its words. */
export interface About { meaning: string | null; romanized: string | null; segments: GlossSegment[]; failed: unknown }
export type AboutOf = (line: Known) => About

const NOTHING: About = { meaning: null, romanized: null, segments: [], failed: null }
const nameOf = ({ text, varietyId }: Known) => JSON.stringify([text, varietyId])
/** How all of it is read, out of how each of its words is. */
const readOf = (segments: readonly GlossSegment[]) => segments.map(({ romanization, pronunciation }) => romanization ?? pronunciation).filter(Boolean).join(' ') || null

/** What the lines in sight mean and how they are read, for every game alike. It is asked for once each, also where that fails:
 * nothing hangs on it, and somebody who is offline must not be asked again and again. Whoever wants to can ask once more. */
export function useAbout(lines: readonly Known[], { language, explanation, explanationVariety }: ReadingScope, wanted: Shown): { of: AboutOf; ask: (line: Known) => void } {
  const tr = useI18n(), lookup = useReadingLookup()
  const [known, setKnown] = useState<Readonly<Record<string, Partial<About>>>>({})
  const asked = useRef(new Set<string>()), here = useRef<AbortController | null>(null)
  useEffect(() => { const own = new AbortController(); here.current = own; return () => own.abort() }, [])
  const { meanings, sounds } = wanted

  const find = useCallback((line: Known, aid: 'translation' | 'word_gloss') => {
    const name = nameOf(line), key = `${aid} ${name}`, signal = here.current?.signal
    if (!lookup || asked.current.has(key)) return
    asked.current.add(key)
    const note = (change: Partial<About>) => { if (!signal?.aborted) setKnown(all => ({ ...all, [name]: { ...all[name], ...change } })) }
    lookup({ language, variety: line.varietyId, explanation, explanationVariety, text: line.text, aid }, signal ?? new AbortController().signal).then(
      ({ translation, gloss }) => note(aid === 'translation' ? { meaning: translation, failed: null } : { segments: gloss?.segments ?? [], romanized: readOf(gloss?.segments ?? []) }),
      (failed: unknown) => { if (left(failed)) { asked.current.delete(key); return } noteFault('Line help', failed); if (aid === 'translation') note({ failed }) })
  }, [lookup, language, explanation, explanationVariety])

  const all = lines.map(nameOf).join('\n')
  useEffect(() => {
    for (const line of lines) {
      if (meanings && line.label == null && line.meaning == null) find(line, 'translation')
      if (sounds && line.romanized == null) find(line, 'word_gloss')
    }
  }, [all, meanings, sounds, find]) // eslint-disable-line react-hooks/exhaustive-deps

  const of = useCallback((line: Known): About => {
    const found = known[nameOf(line)]
    return { ...NOTHING, ...found, meaning: line.label != null ? tr(line.label) : line.meaning ?? found?.meaning ?? null, romanized: line.romanized ?? found?.romanized ?? null }
  }, [known, tr])
  const ask = useCallback((line: Known) => { asked.current.delete(`translation ${nameOf(line)}`); find(line, 'translation') }, [find])
  return { of, ask }
}
