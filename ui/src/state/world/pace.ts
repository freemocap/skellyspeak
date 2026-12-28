import { create } from 'zustand'
import type { PaceReport, Steer } from '../../generated/contracts'
import { nativeError } from '../../platform/ipc/workspace'
import { getPace, steerPace } from '../../platform/ipc/world'
import { useWorldStore } from './world'

/** What is spoken somewhere: every variety of a language has steps of its own. */
export interface Spoken { languageId: string; varietyId: string }

const keyOf = ({ languageId, varietyId }: Spoken): string => `${languageId}/${varietyId}`

interface PaceState {
  /** What is known about each variety that was asked for. */
  reports: Readonly<Record<string, PaceReport>>
  /** The variety whose screen is open. */
  open: Spoken | null
  busy: boolean
  error: string | null
  read: (spoken: Spoken) => Promise<void>
  /** The learner takes the reins or hands them back. */
  steer: (spoken: Spoken, steer: Steer) => Promise<void>
  show: (spoken: Spoken) => void
  hide: () => void
}

export const usePaceStore = create<PaceState>((set, get) => {
  /** Answers about one variety can overtake each other, and only the last one counts. */
  const asked: Record<string, number> = {}
  const latest = async (spoken: Spoken, ask: () => Promise<PaceReport>): Promise<void> => {
    const key = keyOf(spoken), number = (asked[key] ?? 0) + 1
    asked[key] = number
    try {
      const report = await ask()
      if (number === asked[key]) set({ reports: { ...get().reports, [key]: report }, error: null })
    } catch (reason) { if (number === asked[key]) set({ error: nativeError(reason) }) }
  }
  return {
    reports: {}, open: null, busy: false, error: null,
    read: spoken => latest(spoken, () => getPace(spoken.languageId, spoken.varietyId)),
    steer: async (spoken, steer) => {
      const session = useWorldStore.getState().snapshot?.sessionId
      if (!session || get().busy) return
      set({ busy: true })
      await latest(spoken, () => steerPace(session, { languageId: spoken.languageId, varietyId: spoken.varietyId, steer }))
      await useWorldStore.getState().refresh()
      set({ busy: false })
    },
    show: ({ languageId, varietyId }) => {
      const spoken = { languageId, varietyId }
      set({ open: spoken, error: null })
      void get().read(spoken)
      // Its rules come with the village, which may not have been looked at yet.
      if (!useWorldStore.getState().catalog) void useWorldStore.getState().load()
    },
    hide: () => set({ open: null }),
  }
})

/** What is known about a variety, once it has been asked for. */
export const usePaceReport = (spoken: Spoken | null): PaceReport | null => usePaceStore(({ reports }) => spoken && reports[keyOf(spoken)] || null)
