import { create } from 'zustand'
import { reportFault } from '../../platform/diagnostics/faults'
import { logInfo } from '../../platform/diagnostics/log'
import { checkForUpdate, restartIntoUpdate, runningApp, type RunningApp, type UpdateOffer } from '../../platform/updates/updater'

/** For how long an answer holds. An app that is left open for days still hears of a new version. */
export const ANSWER_HOLDS_MS = 6 * 60 * 60_000

/** `none` is the answer to somebody who asked: there is nothing newer, or nothing to be had here. */
export type UpdateStage = 'idle' | 'checking' | 'offered' | 'installing' | 'installed' | 'none'

interface UpdateState {
  /** What is running, once that has been read. */
  running: RunningApp | null
  offer: UpdateOffer | null
  stage: UpdateStage
  /** How much of it is here, from 0 to 1, or null where nobody says how much it is. */
  arrived: number | null
  read: () => Promise<void>
  /** Whoever asks gets an answer. By itself the app speaks only of something new, and asks again when that is old. */
  check: (asked: boolean) => Promise<void>
  /** Desktop: fetches and installs it. Elsewhere: opens the file for this device. */
  take: () => Promise<void>
  restart: () => Promise<void>
  dismiss: () => void
}

/** When the last answer came. */
let answeredAt: number | null = null
/** The version that was put off, until the app starts again. */
let later: string | null = null
/** Somebody asked while the app was asking by itself. */
let waited = false
/** Without a network, one report is enough. */
let failed = false

/** What is known about a newer version of the app, for as long as it runs. */
export const useUpdateStore = create<UpdateState>((set, get) => ({
  running: null, offer: null, stage: 'idle', arrived: null,
  read: async () => {
    if (get().running) return
    try { set({ running: await runningApp() }) } catch (error) { reportFault('Reading the version', error) }
  },
  check: async asked => {
    const { stage } = get()
    if (stage === 'checking') { waited ||= asked; return }
    // What is on its way, or waits for a start, is not looked for again.
    if (stage === 'installing' || stage === 'installed') return
    if (!asked && (stage !== 'idle' || (answeredAt !== null && Date.now() - answeredAt < ANSWER_HOLDS_MS))) return
    waited = asked
    set({ stage: 'checking' })
    try {
      const found = await checkForUpdate()
      answeredAt = Date.now()
      failed = false
      const offer = found.kind === 'install' || found.kind === 'download' ? found : null
      const wanted = offer && (waited || offer.version !== later)
      set({ running: { version: found.currentVersion, channel: found.channel }, offer, stage: wanted ? 'offered' : waited ? 'none' : 'idle' })
    } catch (error) {
      // A check that reaches nobody has to be said out loud, or the app looks up to date because it never asked.
      if (waited || !failed) reportFault('Checking for updates', error)
      else logInfo('[updater] still nobody to ask')
      failed = true
      set({ stage: 'idle' })
    }
  },
  take: async () => {
    const { offer } = get()
    if (!offer) return
    if (offer.kind === 'download') {
      try { await offer.open() } catch (error) { reportFault('Opening the download page', error) }
      return
    }
    set({ stage: 'installing', arrived: null })
    try {
      await offer.install((done, total) => set({ arrived: total ? Math.min(1, done / total) : null }))
      set({ stage: 'installed' })
    } catch (error) {
      reportFault('Installing update', error)
      set({ stage: 'offered' })
    }
  },
  restart: async () => {
    try { await restartIntoUpdate() } catch (error) { reportFault('Restarting', error) }
  },
  dismiss: () => {
    if (get().stage === 'offered') later = get().offer?.version ?? null
    set({ stage: 'idle' })
  },
}))

/** As if the app had just been started. */
export function forgetUpdates(): void {
  [answeredAt, later, waited, failed] = [null, null, false, false]
  useUpdateStore.setState({ running: null, offer: null, stage: 'idle', arrived: null })
}
