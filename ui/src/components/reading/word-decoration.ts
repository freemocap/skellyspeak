import { createContext, useContext, type ReactNode } from 'react'

/** What a screen does with single words of one text: it can put a mark on a word, or something else in its place for a while. The
 * word comes in as it is drawn everywhere, with all that can be done with it, and with where it stands, in UTF-16 units. */
export interface WordDecoration {
  /** Only this text is meant, and not what else is shown about it, such as the card of a word. */
  text: string
  word: (drawn: ReactNode, start: number, end: number) => ReactNode
}
export const WordDecorationContext = createContext<WordDecoration | null>(null)

/** What becomes of the words of this text, or null if they stay as they are. */
export function useWordDecoration(text: string): WordDecoration['word'] | null {
  const decoration = useContext(WordDecorationContext)
  return decoration?.text === text ? decoration.word : null
}
