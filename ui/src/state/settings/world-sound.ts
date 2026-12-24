import { create } from 'zustand'

/** How loud the village's music is, and whether the village is silent altogether. Kept on
 * this device. Everything else to be heard there follows the app's volume for effects. */
interface WorldSoundState {
  /** From 0 to 100. */
  music: number
  muted: boolean
  setMusic: (music: number) => void
  toggle: () => void
}

const MUSIC = 'skellyspeak:world:music'
const MUTED = 'skellyspeak:world:muted'
const saved = Number(localStorage.getItem(MUSIC) ?? Number.NaN)

export const useWorldSoundStore = create<WorldSoundState>((set, get) => ({
  music: saved >= 0 && saved <= 100 ? saved : 60,
  muted: localStorage.getItem(MUTED) !== null,
  setMusic: music => { localStorage.setItem(MUSIC, String(music)); set({ music }) },
  toggle: () => {
    const muted = !get().muted
    if (muted) localStorage.setItem(MUTED, ''); else localStorage.removeItem(MUTED)
    set({ muted })
  },
}))
