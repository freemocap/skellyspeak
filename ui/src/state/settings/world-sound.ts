import { create } from 'zustand'

/** How loud the village is: its music, and everything else to be heard there. Kept on this
 * device, apart from the app's other volumes, which only its loudest one also turns down. */
interface WorldSoundState {
  /** From 0 to 100, like `sounds`. */
  music: number
  /** Footsteps, wind and water, birds, and what is pressed or built. */
  sounds: number
  muted: boolean
  setMusic: (music: number) => void
  setSounds: (sounds: number) => void
  toggle: () => void
}

const KEYS = { music: 'skellyspeak:world:music', sounds: 'skellyspeak:world:sounds', muted: 'skellyspeak:world:muted' }
/** Both start well below the middle: they are company, not the point. */
export const START = { music: 40, sounds: 35 } as const

function saved(key: 'music' | 'sounds'): number {
  const value = Number(localStorage.getItem(KEYS[key]) ?? Number.NaN)
  return value >= 0 && value <= 100 ? value : START[key]
}

export const useWorldSoundStore = create<WorldSoundState>((set, get) => {
  const keep = (key: 'music' | 'sounds') => (value: number) => { localStorage.setItem(KEYS[key], String(value)); set({ [key]: value }) }
  return {
    music: saved('music'),
    sounds: saved('sounds'),
    muted: localStorage.getItem(KEYS.muted) !== null,
    setMusic: keep('music'),
    setSounds: keep('sounds'),
    toggle: () => {
      const muted = !get().muted
      if (muted) localStorage.setItem(KEYS.muted, ''); else localStorage.removeItem(KEYS.muted)
      set({ muted })
    },
  }
})
