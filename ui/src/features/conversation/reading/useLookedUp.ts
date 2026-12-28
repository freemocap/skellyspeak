import { useCallback, useMemo, useRef } from 'react'
import type { LookingUp } from '../../../components/reading/looking-up'
import type { InputEvidence } from '../../../domain/learning/evidence/skills'

/** What the learner looks up in the last thing that was said to them, until they answer it. Whatever they look up
 * anywhere else says nothing about how hard that was. */
export function useLookedUp(said: string | null): { lookingUp: LookingUp; found: () => Pick<InputEvidence, 'looked_up'> } {
  const about = useRef({ said, words: new Set<number>(), all: false })
  if (about.current.said !== said) about.current = { said, words: new Set(), all: false }
  const lookingUp = useMemo<LookingUp>(() => ({
    word: (text, start) => { if (text === about.current.said) about.current.words.add(start) },
    all: text => { if (text === about.current.said) about.current.all = true },
  }), [])
  const found = useCallback(() => {
    const { words, all } = about.current
    return words.size > 0 || all ? { looked_up: { words: words.size, translation: all } } : {}
  }, [])
  return { lookingUp, found }
}
