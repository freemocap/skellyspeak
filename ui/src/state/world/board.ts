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
  parentReplyId: string | null
  stance: string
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
  feePerTranslation: number
  translationsDone: number
  pausedReason: string | null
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

export interface SkellyNetNodeView {
  villageId: string
  placeId: string
  name: string
  lat: number
  lon: number
  languageId: string
  varietyId: string
  peopleK: number | null
  rank: number
  upgradeCost: number
  feederCount: number
  synergyPct: number
  radiusKm: number
  maxLinkKm: number
  clusterId: string
  hops: number | null
}

export interface SkellyNetEdgeView {
  id: string
  villageA: string
  villageB: string
  kind: 'road' | 'border' | 'bridge' | 'cable'
  distanceKm: number
  feeder: boolean
  cableKind: string | null
}

export interface SkellyNetClusterView {
  id: string
  label: string
  villageIds: string[]
  languages: string[]
  hasBorder: boolean
}

export interface SkellyNetCableOfferView {
  villageA: string
  villageAName: string
  villageB: string
  villageBName: string
  cableKind: string
  distanceKm: number
  costCoins: number
  requiredRank: number
  eligible: boolean
}

export interface SkellyNetSnapshot {
  heartbeatLevel: number
  heartbeatUpgradeCost: number
  activeVillageId: string | null
  componentCount: number
  nodes: SkellyNetNodeView[]
  edges: SkellyNetEdgeView[]
  clusters: SkellyNetClusterView[]
  cableOffers: SkellyNetCableOfferView[]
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
  network: SkellyNetSnapshot
}

export interface CreateBoardPostInput {
  languageId: string
  varietyId: string
  body: string
}

export interface ReplyToBoardThreadInput {
  threadId: string
  parentReplyId: string | null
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

export type BoardViewTab = 'feed' | 'network' | 'translators'

interface BoardState {
  snapshot: BoardSnapshot | null
  network: SkellyNetSnapshot | null
  open: boolean
  initialView: BoardViewTab
  focusHubId: string | null
  loading: boolean
  waving: boolean
  busy: boolean
  error: string | null

  load: () => Promise<void>
  loadNetwork: () => Promise<void>
  show: (view?: BoardViewTab, hubId?: string | null) => void
  hide: () => void
  triggerWave: (paid: boolean) => Promise<boolean>
  createPost: (input: CreateBoardPostInput) => Promise<boolean>
  replyToThread: (input: ReplyToBoardThreadInput) => Promise<boolean>
  mediateThread: (input: MediateBoardThreadInput) => Promise<MediateBoardThreadResult | null>
  hireTranslator: (npcId: string) => Promise<boolean>
  upgradeModerator: (npcId: string) => Promise<boolean>
  upgradeNode: (villageId: string) => Promise<boolean>
  layCable: (villageA: string, villageB: string) => Promise<boolean>
  upgradeHeartbeat: () => Promise<boolean>
  dismissError: () => void
}

export const useBoardStore = create<BoardState>((set, get) => {
  let sent = 0
  let shown = 0
  let stopListening: (() => void) | null = null
  const keep = (number: number, snapshot: BoardSnapshot) => {
    if (number < shown) return
    shown = number
    set({ snapshot, network: snapshot.network ?? get().network })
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
    if (get().busy) return false
    set({ busy: true, error: null })
    const number = ++sent
    try {
      let current = get().snapshot
      if (!current) {
        current = await invoke<BoardSnapshot>('get_board_snapshot')
        keep(number, current)
      }
      const result = await work(current.sessionId)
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
    network: null,
    open: false,
    initialView: 'feed',
    focusHubId: null,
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

    loadNetwork: async () => {
      try {
        const network = await invoke<SkellyNetSnapshot>('get_skellynet_snapshot')
        set({ network })
      } catch {
        // Non-fatal: globe overlay stays empty if SkellyNet isn't ready yet.
      }
    },

    show: (view = 'feed', hubId = null) => {
      set({ open: true, initialView: view, focusHubId: hubId, error: null })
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

    replyToThread: (input) =>
      mutate(sessionId => invoke<SnapshotCarrier>('reply_to_board_thread', { sessionId, input })),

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

    upgradeNode: (villageId) =>
      mutate(sessionId => invoke<SnapshotCarrier>('upgrade_skellynet_node', { sessionId, input: { villageId } })),

    layCable: (villageA, villageB) =>
      mutate(sessionId => invoke<SnapshotCarrier>('lay_skellynet_cable', { sessionId, input: { villageA, villageB } })),

    upgradeHeartbeat: () =>
      mutate(sessionId => invoke<SnapshotCarrier>('upgrade_skellynet_heartbeat', { sessionId })),

    dismissError: () => set({ error: null }),
  }
})
