import { useCallback, useMemo, useRef } from 'react'
import type { LookingUp } from '../../../components/reading/looking-up'
import type { InputEvidence } from '../../../domain/learning/evidence/skills'

/** What the learner looks up in the last thing that was said to them, until they answer it. Whatever they look up
 * anywhere else says nothing about how hard that was. */
export function useLookedUp(said: string | null): { lookingUp: LookingUp; found: () => Pick<InputEvidence, 'looked_up'> } {
  const about = useRef({ said, words: new Set<number>(), translation: false, allWords: false, units: 0 })
  if (about.current.said !== said) about.current = { said, words: new Set(), translation: false, allWords: false, units: 0 }
  const lookingUp = useMemo<LookingUp>(() => ({
    word: (text, start) => { if (text === about.current.said) about.current.words.add(start) },
    translation: text => { if (text === about.current.said) about.current.translation = true },
    allWords: text => { if (text === about.current.said) about.current.allWords = true },
    units: (text, count) => { if (text === about.current.said && count > 0) about.current.units = count },
  }), [])
  const found = useCallback(() => {
    const { words, translation, allWords, units } = about.current
    if (words.size === 0 && !translation && !allWords) return {}
    return {
      looked_up: {
        words: words.size,
        translation,
        ...(units > 0 ? { units } : {}),
        ...(allWords ? { allWords: true } : {}),
      },
    }
  }, [])
  return { lookingUp, found }
}
