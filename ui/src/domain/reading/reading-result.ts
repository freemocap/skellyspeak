import type { ReadingResult, WordGlossView } from '../../generated/contracts'

/** Display data can be a projection of several accepted annotations, not a new inference. */
export type ReadingHelpResult = Omit<ReadingResult, 'gloss'> & {
  dictionaryAnchors?: { start: number; end: number }[]
  gloss: Pick<WordGlossView, 'segments' | 'coverage'> | null
}

export interface ReadingLookupOptions {
  retry?: boolean
  /** It goes on after whoever asked has stopped looking, and is shared with whoever asks the same. */
  keep?: boolean
  selection?: { start: number; end: number }
}
