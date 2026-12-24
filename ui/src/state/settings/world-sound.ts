import { create } from 'zustand'

/** How loud the music in the world is, and whether music and effects are off there. Kept on
 * this device, apart from the app's other volumes, which only its loudest one also turns down. */
interface WorldSoundState {
  /** From 0 to 100. */
  music: number
  muted: boolean
  setMusic: (music: number) => void
  toggle: () => void
}

const KEYS = { music: 'skellyspeak:world:music', muted: 'skellyspeak:world:muted' }
/** It starts below the middle: music is company, not the point. */
export const START = { music: 40 } as const

function saved(): number {
  const value = Number(localStorage.getItem(KEYS.music) ?? Number.NaN)
  return value >= 0 && value <= 100 ? value : START.music
}

export const useWorldSoundStore = create<WorldSoundState>((set, get) => ({
  music: saved(),
  muted: localStorage.getItem(KEYS.muted) !== null,
  setMusic: music => { localStorage.setItem(KEYS.music, String(music)); set({ music }) },
  toggle: () => {
    const muted = !get().muted
    if (muted) localStorage.setItem(KEYS.muted, ''); else localStorage.removeItem(KEYS.muted)
    set({ muted })
  },
}))
