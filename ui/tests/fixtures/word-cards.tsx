import type { ReactNode } from 'react'
import { vi } from 'vitest'
import { ReadingActionsContext, ReadingLookupContext, ReadingScopeContext, type ReadingLookup, type ReadingScope } from '../../src/components/reading/ReadingContext'

/// Test fixture only: what the app around a screen brings along for the words on it. Each of them opens, and says at once what it
/// means: "sense of" itself, and that it is read in capitals.

const SCOPE: ReadingScope = { language: 'spanish', variety: 'spanish-mexico', explanation: 'english', explanationVariety: null }

export interface WordCards {
  /** What was asked about words and about lines, one after the other: "word_gloss un té". */
  readonly asked: string[]
  /** What was to be read aloud. */
  readonly speak: ReturnType<typeof vi.fn>
  /** Everything in here has words that open. */
  Around: (props: { children: ReactNode }) => ReactNode
}

export function createWordCards(): WordCards {
  const asked: string[] = [], speak = vi.fn(), actions = { inspect: vi.fn(), speak, stop: vi.fn(), speaking: null }
  const lookup: ReadingLookup = async ({ text, aid }) => {
    asked.push(`${aid} ${text}`)
    const segments = [...text.matchAll(/[\p{L}\p{M}]+/gu)].map(({ index, 0: word }) => ({ start: index, end: index + word.length, kind: 'gloss' as const, gloss: `sense of ${word}`, romanization: word.toUpperCase() }))
    return { gloss: aid === 'word_gloss' ? { segments, coverage: 'complete' } : null, translation: aid === 'translation' ? `means ${text}` : null, explanations: null, audioBase64: null, audioAlignment: null, receipt: null } as Awaited<ReturnType<ReadingLookup>>
  }
  return { asked, speak, Around: ({ children }) => <ReadingScopeContext value={SCOPE}><ReadingActionsContext value={actions}><ReadingLookupContext value={lookup}>{children}</ReadingLookupContext></ReadingActionsContext></ReadingScopeContext> }
}

/** The card of a word, as long as one is open. */
export const wordCard = () => document.querySelector<HTMLElement>('.saved-word-help')
