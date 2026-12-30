import { createContext, useContext, useEffect } from 'react'

/** Whoever wants to know what is looked up in a text: individual words by UTF-16 offset, explicit full
 * translation, explicit all-words inline toggle, and total clickable lexical units in that message. */
export interface LookingUp {
  word: (text: string, start: number) => void
  translation: (text: string) => void
  allWords: (text: string) => void
  units: (text: string, count: number) => void
  /** Somebody has opened the card of a word, or closed it again. Whatever waits for them can wait for longer. */
  reads?: (open: boolean) => void
}
export const LookingUpContext = createContext<LookingUp | null>(null)

/** How long a card has to be open until it was read rather than passed over. */
export const READ_MS = 1000

/** The card of a word is open. Pressing it means it; a pointer that rests on it means it after a moment. */
export function useWordLookedUp(text: string, start: number | null, pressed: boolean): void {
  const lookingUp = useContext(LookingUpContext)
  useEffect(() => {
    if (!lookingUp || start === null) return
    if (pressed) { lookingUp.word(text, start); return }
    const timer = setTimeout(() => lookingUp.word(text, start), READ_MS)
    return () => clearTimeout(timer)
  }, [lookingUp, text, start, pressed])
  const open = pressed && start !== null
  useEffect(() => {
    if (!open || !lookingUp?.reads) return
    const { reads } = lookingUp
    reads(true)
    return () => reads(false)
  }, [lookingUp, open])
}

/** Explicit per-message full translation was opened by the learner. */
export function useTranslationLookedUp(text: string, shown: boolean): void {
  const lookingUp = useContext(LookingUpContext)
  useEffect(() => { if (shown) lookingUp?.translation(text) }, [lookingUp, text, shown])
}

/** Explicit per-message inline word glosses were opened for the whole message. */
export function useAllWordsLookedUp(text: string, shown: boolean): void {
  const lookingUp = useContext(LookingUpContext)
  useEffect(() => { if (shown) lookingUp?.allWords(text) }, [lookingUp, text, shown])
}

/** Reports the exact interactive lexical-unit count rendered for a message so lookup density matches
 * the displayed word boxes in any writing system. */
export function useMessageUnits(text: string, count: number): void {
  const lookingUp = useContext(LookingUpContext)
  useEffect(() => { if (count > 0) lookingUp?.units(text, count) }, [lookingUp, text, count])
}
