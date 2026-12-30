import { useEffect, useRef, useState } from 'react'
import { useI18n } from '../../../components/localization/i18n'
import { useReadingLookup } from '../../../components/reading/ReadingContext'
import type { GymPick } from '../../../generated/contracts'
import { noteFault } from '../../../platform/diagnostics/faults'
import { left } from '../going'

/** What each of these lines means. Those that came with the language say so themselves, and the others are asked for once each,
 * also if that fails: nothing hangs on it, and somebody who is offline must not be asked again and again. */
export function useMeanings(lines: readonly GymPick[], { language, explanation, explanationVariety }: { language: string; explanation: string; explanationVariety: string | null }): (line: Pick<GymPick, 'text' | 'label'>) => string | null {
  const tr = useI18n(), lookup = useReadingLookup()
  const [known, setKnown] = useState<Readonly<Record<string, string>>>({})
  const asked = useRef(new Set<string>())
  useEffect(() => {
    if (!lookup) return
    for (const { text, label, varietyId } of lines) {
      if (label !== null || asked.current.has(text)) continue
      asked.current.add(text)
      lookup({ language, variety: varietyId, explanation, explanationVariety, text, aid: 'translation' }, new AbortController().signal).then(({ translation }) => { if (translation) setKnown(all => ({ ...all, [text]: translation })) },
        (error: unknown) => { if (!left(error)) noteFault('Gym words', error) })
    }
  }, [lines, language, explanation, explanationVariety, lookup])
  return ({ text, label }) => label !== null ? tr(label) : known[text] ?? null
}
