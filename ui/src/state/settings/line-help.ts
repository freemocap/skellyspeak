import { createContext, useMemo } from 'react'
import { create } from 'zustand'

const KEPT = 'skellyspeak:line-help'

/** What helps with every line that the learner can say, whichever way they answer: with words to build with, with
 * lines to pick from, and with what is held out to them above that. */
interface LineHelp {
  /** What it means stands with it, or null for as long as the level decides. */
  meanings: boolean | null
  /** How it is read stands with it. */
  sounds: boolean | null
  /** What could be said is unfolded. */
  ideas: boolean
}

function saved(): LineHelp {
  const raw = localStorage.getItem(KEPT)
  const { meanings, sounds, ideas } = (raw === null ? {} : JSON.parse(raw)) as Partial<Record<keyof LineHelp, unknown>>
  const chosen = (value: unknown) => typeof value === 'boolean' ? value : null
  return { meanings: chosen(meanings), sounds: chosen(sounds), ideas: ideas === true }
}

/** It belongs to the device, like the way to answer itself. */
export const useLineHelpStore = create<LineHelp & { show: (change: Partial<LineHelp>) => void }>((set, get) => ({
  ...saved(),
  show: change => {
    const { meanings, sounds, ideas } = { ...get(), ...change }
    localStorage.setItem(KEPT, JSON.stringify({ meanings, sounds, ideas }))
    set({ meanings, sounds, ideas })
  },
}))

/** What is shown with a line. */
export interface Shown { meanings: boolean; sounds: boolean }

/** What is shown in the conversation around it, so that everything somebody can say there shows the same. */
export const ShownHelp = createContext<Shown>({ meanings: true, sounds: true })

/** What is shown now: as somebody has set it, and until then as their level has it. */
export function useShownHelp(usual: Shown): Shown {
  const meanings = useLineHelpStore(state => state.meanings), sounds = useLineHelpStore(state => state.sounds)
  const shown = { meanings: meanings ?? usual.meanings, sounds: sounds ?? usual.sounds }
  return useMemo(() => shown, [shown.meanings, shown.sounds])
}
