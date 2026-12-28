import { create } from 'zustand'
import { translatedName } from '../../domain/localization'
import { invoke, isTauri, languageFor, type LanguageInfo } from '../../platform/ipc/tauri'
import { nativeError } from '../../platform/ipc/workspace'
import { useWorldStore } from './world'

export interface BoardLanguageOption {
  languageId: string
  varietyId: string
  recordingConversationId: string | null
}

export interface BoardReplyView {
  id: string
  threadId: string
  authorKind: 'npc' | 'learner'
  authorNpcId: string | null
  authorName: string
  villageId: string | null
  villageName: string
  languageId: string
  varietyId: string
  body: string
  createdAt: string
}

export interface BoardMediationView {
  id: string
  threadId: string
  targetLanguageId: string
  targetVarietyId: string
  mediatedBy: 'learner' | 'translator'
  translatorNpcId: string | null
  mediatorName: string
  body: string
  quality: 'full' | 'partial'
  createdAt: string
}

export interface BoardThreadView {
  id: string
  authorKind: 'npc' | 'learner'
  authorNpcId: string | null
  authorName: string
  villageId: string | null
  villageName: string
  languageId: string
  varietyId: string
  topicTag: string
  body: string
  createdDay: number
  createdAt: string
  replies: BoardReplyView[]
  mediations: BoardMediationView[]
}

export interface BoardTranslatorView {
  id: string
  npcId: string
  npcName: string
  villageId: string
  villageName: string
  langA: string
  langB: string
  tier: 1 | 2
  upgradeCost: number
}

export interface BoardCandidateView {
  npcId: string
  npcName: string
  villageId: string
  villageName: string
  langA: string
  langB: string
  hireCost: number
  isGuest: boolean
}

export interface BoardPairClue {
  langA: string
  langB: string
  exampleCity: string | null
  lat: number | null
  lon: number | null
  cafeHint: boolean
}

export interface BoardBridgeEdge {
  langA: string
  langB: string
  hops: number
  viaLanguage: string | null
}

export interface BoardSnapshot {
  sessionId: string
  unlocked: boolean
  tier: 1 | 2 | 3
  coins: number
  paidRefreshesRemaining: number
  paidRefreshCost: number
  learnerPostsRemaining: number
  wavePending: boolean
  threads: BoardThreadView[]
  translators: BoardTranslatorView[]
  hireable: BoardCandidateView[]
  clues: BoardPairClue[]
  bridges: BoardBridgeEdge[]
  languages: BoardLanguageOption[]
}

export interface CreateBoardPostInput {
  languageId: string
  varietyId: string
  body: string
}

export interface MediateBoardThreadInput {
  threadId: string
  targetLanguageId: string
  targetVarietyId: string
  body: string
}

export interface MediateBoardThreadResult {
  quality: 'full' | 'partial' | 'missed'
  hint: string | null
  coinsAwarded?: number
  snapshot?: BoardSnapshot
}

type SnapshotCarrier = BoardSnapshot | { snapshot: BoardSnapshot }

const extractSnapshot = (value: SnapshotCarrier): BoardSnapshot =>
  'snapshot' in value ? value.snapshot : value

/** Safe language registry lookup for a board language and optional variety. */
export function boardLanguageInfo(languageId: string, varietyId?: string | null): LanguageInfo | null {
  try {
    const base = languageFor(languageId)
    if (!base) return null
    if (!varietyId) return base
    return base.varieties.some(item => item.id === varietyId) ? languageFor(languageId, varietyId) : base
  } catch {
    return null
  }
}

/** Localized display name of a board language, optionally including its variety. */
export function boardLanguageName(locale: string, languageId: string, varietyId?: string | null, withVariety = false): string {
  const base = boardLanguageInfo(languageId)
  if (!base) return languageId
  const language = translatedName(locale, base.name)
  if (!withVariety || !varietyId || base.varieties.length <= 1) return language
  const variety = base.varieties.find(item => item.id === varietyId)
  return variety ? `${language} · ${translatedName(locale, variety.label)}` : language
}

interface BoardState {
  snapshot: BoardSnapshot | null
  open: boolean
  loading: boolean
  waving: boolean
  busy: boolean
  error: string | null

  load: () => Promise<void>
  show: () => void
  hide: () => void
  triggerWave: (paid: boolean) => Promise<boolean>
  createPost: (input: CreateBoardPostInput) => Promise<boolean>
  mediateThread: (input: MediateBoardThreadInput) => Promise<MediateBoardThreadResult | null>
  hireTranslator: (npcId: string) => Promise<boolean>
  upgradeModerator: (npcId: string) => Promise<boolean>
  dismissError: () => void
}

export const useBoardStore = create<BoardState>((set, get) => {
  let sent = 0
  let shown = 0
  let stopListening: (() => void) | null = null
  const keep = (number: number, snapshot: BoardSnapshot) => {
    if (number < shown) return
    shown = number
    set({ snapshot })
  }

  function detachUpdates() {
    stopListening?.()
    stopListening = null
  }

  function attachUpdates() {
    if (!isTauri || stopListening) return
    let active = true
    stopListening = () => { active = false }
    void import('@tauri-apps/api/event').then(({ listen }) =>
      listen<BoardSnapshot>('board-updated', ({ payload }) => {
        if (!active || !get().open) return
        if (payload && typeof payload === 'object' && Array.isArray(payload.threads)) {
          set({ snapshot: payload })
        }
      }),
    ).then(unlisten => {
      if (!active) unlisten()
      else stopListening = () => { active = false; unlisten() }
    }, () => {})
  }

  async function mutate(work: (sessionId: string) => Promise<SnapshotCarrier>): Promise<boolean> {
    const { snapshot, busy } = get()
    if (!snapshot || busy) return false
    set({ busy: true, error: null })
    const number = ++sent
    try {
      const result = await work(snapshot.sessionId)
      keep(number, extractSnapshot(result))
      set({ busy: false })
      void useWorldStore.getState().refresh()
      return true
    } catch (reason) {
      set({ busy: false, error: nativeError(reason) })
      return false
    }
  }

  return {
    snapshot: null,
    open: false,
    loading: false,
    waving: false,
    busy: false,
    error: null,

    load: async () => {
      set({ loading: true, error: null })
      const number = ++sent
      try {
        const snapshot = await invoke<BoardSnapshot>('get_board_snapshot')
        keep(number, snapshot)
        set({ loading: false })
        if (snapshot.unlocked && snapshot.wavePending && !get().waving) {
          void get().triggerWave(false)
        }
      } catch (reason) {
        set({ loading: false, error: nativeError(reason) })
      }
    },

    show: () => {
      set({ open: true, error: null })
      attachUpdates()
      void get().load()
    },

    hide: () => {
      detachUpdates()
      set({ open: false })
    },

    triggerWave: async (paid) => {
      const { snapshot, waving } = get()
      if (!snapshot || waving) return false
      set({ waving: true, error: null })
      const number = ++sent
      try {
        const result = await invoke<SnapshotCarrier>('trigger_board_wave', {
          sessionId: snapshot.sessionId,
          input: { paid },
        })
        keep(number, extractSnapshot(result))
        set({ waving: false })
        if (paid) void useWorldStore.getState().refresh()
        return true
      } catch (reason) {
        set({ waving: false, error: nativeError(reason) })
        return false
      }
    },

    createPost: (input) =>
      mutate(sessionId => invoke<SnapshotCarrier>('create_board_post', { sessionId, input })),

    mediateThread: async (input) => {
      const { snapshot } = get()
      if (!snapshot) return null
      set({ error: null })
      const number = ++sent
      try {
        const result = await invoke<MediateBoardThreadResult>('mediate_board_thread', {
          sessionId: snapshot.sessionId,
          input,
        })
        if (result.snapshot) {
          keep(number, result.snapshot)
          void useWorldStore.getState().refresh()
        }
        return result
      } catch (reason) {
        set({ error: nativeError(reason) })
        return null
      }
    },

    hireTranslator: (npcId) =>
      mutate(sessionId => invoke<SnapshotCarrier>('hire_board_translator', { sessionId, input: { npcId } })),

    upgradeModerator: (npcId) =>
      mutate(sessionId => invoke<SnapshotCarrier>('upgrade_board_moderator', { sessionId, input: { npcId } })),

    dismissError: () => set({ error: null }),
  }
})
