import { createContext, useContext, useEffect } from 'react'

/** Whoever wants to know what is looked up in a text: a word by where it begins, or all of the text at once. */
export interface LookingUp { word: (text: string, start: number) => void; all: (text: string) => void }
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
}

/** All of a text has been translated, or every word of it, because somebody asked for that. */
export function useAllLookedUp(text: string, shown: boolean): void {
  const lookingUp = useContext(LookingUpContext)
  useEffect(() => { if (shown) lookingUp?.all(text) }, [lookingUp, text, shown])
}
