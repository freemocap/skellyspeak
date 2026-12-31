import { create } from 'zustand'
import { translatedName, UI_LOCALE_METADATA } from '../../domain/localization'
import type { PersonLook, SkellyNetNearMissView, SkellyNetRankGain, TownRange } from '../../generated/contracts'
import { onBoardUpdated } from '../../platform/ipc/board-events'
import { invoke, isTauri, languageFor, type LanguageInfo } from '../../platform/ipc/tauri'
import { nativeError } from '../../platform/ipc/workspace'
import { useWorldStore } from './world'

export interface BoardLanguageOption {
  languageId: string
  varietyId: string
  recordingConversationId: string | null
}

export interface BoardAuthorProfileView {
  npcId: string
  name: string
  role: string
  occupation: string
  look: PersonLook
  villageId: string
  placeId: string
  villageName: string
  lat: number
  lon: number
  languageId: string
  varietyId: string
  hearts: number
  stuck: boolean
  hops: number | null
  distanceKm: number | null
  postCount: number
  karma: number
  lastVisitedAt: string | null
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
  score: number
  learnerUpvoted: boolean
  isNew: boolean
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
  title: string
  body: string
  contextKind: string
  contextLabel: string
  score: number
  learnerUpvoted: boolean
  leadKind: string
  leadVillageId: string | null
  leadPlaceId: string | null
  leadNpcName: string
  leadItemId?: string | null
  leadItemLabel?: string | null
  leadRewardCoins: number
  leadResolved: boolean
  createdDay: number
  createdAt: string
  lastActivityAt: string
  isNew: boolean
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
  reachKm: number
  next: SkellyNetRankGain | null
  range: TownRange | null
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
  nearestMiss: SkellyNetNearMissView[]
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
  lastSeenAt?: string
  unreadCount?: number
  threads: BoardThreadView[]
  authorProfiles?: BoardAuthorProfileView[]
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

export interface TranslatorMediateBoardThreadInput {
  threadId: string
  targetLanguageId: string
  targetVarietyId: string
}

export interface ClaimBoardGiftResult {
  snapshot: BoardSnapshot
  itemId: string
  itemLabel: string
}

export interface MediateBoardThreadResult {
  quality: 'full' | 'partial' | 'missed'
  hint: string | null
  coinsAwarded?: number
  snapshot?: BoardSnapshot
}

export interface ToggleBoardVoteInput {
  targetKind: 'thread' | 'reply'
  targetId: string
}

export interface ToggleBoardVoteResult {
  snapshot: BoardSnapshot
  upvoted: boolean
  score: number
  coinsAwarded: number
}

export type BoardSortMode = 'hot' | 'latest' | 'top' | 'bridge'
export type BoardScopeMode = 'all' | 'unread' | 'connected' | 'here' | 'hidden'

const HIDDEN_STORAGE_KEY = 'skellyspeak_board_hidden_threads'

function loadHiddenThreadIds(): ReadonlySet<string> {
  try {
    const raw = localStorage.getItem(HIDDEN_STORAGE_KEY)
    if (!raw) return new Set()
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return new Set()
    return new Set(parsed.filter((item): item is string => typeof item === 'string' && item.length > 0))
  } catch {
    return new Set()
  }
}

function saveHiddenThreadIds(ids: ReadonlySet<string>): void {
  try {
    if (ids.size === 0) localStorage.removeItem(HIDDEN_STORAGE_KEY)
    else localStorage.setItem(HIDDEN_STORAGE_KEY, JSON.stringify([...ids]))
  } catch {
    // Storage full or disabled; keep in-memory state.
  }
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

/** Locale-aware compact population label from thousands (`peopleK`, e.g. `3200 -> "3.2M"`, `481 -> "481K"`). */
export function formatPopulation(locale: keyof typeof UI_LOCALE_METADATA, peopleK: number): string {
  const tag = UI_LOCALE_METADATA[locale]?.tag ?? 'en'
  return new Intl.NumberFormat(tag, { notation: 'compact', maximumFractionDigits: 1 }).format(peopleK * 1000)
}

/** Matches Rust `network::base_link_km` for scouting a city's Rank-1 SkellyNet reach before clearing it. */
export function estimatedBaseLinkKm(peopleK?: number | null): number {
  const p = peopleK && peopleK > 0 ? peopleK : 0
  return Math.round(Math.min(720, Math.max(150, 150 + 95 * Math.log(1 + p / 20))))
}

/** True when a thread can be bridged into at least one other met language. */
export function threadNeedsBridge(thread: BoardThreadView, languages: readonly BoardLanguageOption[]): boolean {
  const bridged = new Set(thread.mediations.map(m => m.targetLanguageId))
  return languages.some(l => l.languageId !== thread.languageId && !bridged.has(l.languageId))
}

/** Finds a hired translator who can bridge `sourceLang` into `targetLang` directly or via a 2-hop relay. */
export function findTranslatorForPair(
  translators: readonly BoardTranslatorView[],
  bridges: readonly BoardBridgeEdge[],
  sourceLang: string,
  targetLang: string,
): BoardTranslatorView | null {
  if (sourceLang === targetLang) return null
  const samePair = (a1: string, b1: string, a2: string, b2: string) =>
    (a1 === a2 && b1 === b2) || (a1 === b2 && b1 === a2)
  const direct = translators
    .filter(t => samePair(t.langA, t.langB, sourceLang, targetLang))
    .sort((a, b) => b.tier - a.tier)
  if (direct.length > 0) return direct[0]
  const relayEdge = bridges.find(e => samePair(e.langA, e.langB, sourceLang, targetLang) && e.viaLanguage)
  if (!relayEdge?.viaLanguage) return null
  const relay = translators
    .filter(t => samePair(t.langA, t.langB, relayEdge.viaLanguage!, targetLang))
    .sort((a, b) => b.tier - a.tier)
  return relay[0] ?? null
}

/** Gravity-decay ranking anchored to post creation time so fresh unread threads rise to the top
 * and already-answered/read old threads gracefully sink instead of staying pinned forever. */
export function rankBoardThreads(
  threads: readonly BoardThreadView[],
  sort: BoardSortMode,
  nodeByVillageId: ReadonlyMap<string, SkellyNetNodeView>,
  nowMs = Date.now(),
): BoardThreadView[] {
  const copy = [...threads]
  const parseMs = (iso?: string | null) => {
    if (!iso) return 0
    const parsed = Date.parse(iso)
    return Number.isFinite(parsed) ? parsed : 0
  }
  const createdMs = (t: BoardThreadView) => parseMs(t.createdAt)
  const activityMs = (t: BoardThreadView) => Math.max(parseMs(t.lastActivityAt), createdMs(t))
  const hotScore = (t: BoardThreadView) => {
    // Anchor gravity decay to createdAt (not lastActivityAt) so old threads cannot stay pinned forever.
    const postAgeHours = Math.max(0, (nowMs - createdMs(t)) / 3_600_000)
    const node = t.villageId ? nodeByVillageId.get(t.villageId) : null
    const localBoost = node?.hops === 0 ? 0.8 : node?.hops !== null && node?.hops !== undefined ? 0.3 : 0
    const leadBoost = t.leadKind && !t.leadResolved ? 1.4 : 0
    const unreadBoost = t.isNew ? 3.5 : 0
    const freshReplyBoost = t.isNew && t.replies.length > 0 ? 2.0 : 0
    const scoreWeight = Math.min(t.score || 1, 12)
    const replyWeight = Math.min(t.replies.length, 4) * 0.9
    const learnerEngaged = t.authorKind === 'learner' || t.replies.some(r => r.authorKind === 'learner')
    const seenFactor = learnerEngaged && !t.isNew ? 0.42 : 1.0
    const weight = (scoreWeight + replyWeight + localBoost + leadBoost + unreadBoost + freshReplyBoost) * seenFactor
    return weight / Math.pow(postAgeHours + 1.5, 1.5)
  }

  copy.sort((a, b) => {
    if (sort === 'latest') {
      // Strictly newest posts first; tie-break by latest reply activity, never by vote score.
      return createdMs(b) - createdMs(a) || activityMs(b) - activityMs(a) || b.replies.length - a.replies.length
    }
    if (sort === 'top') {
      return (b.score || 1) - (a.score || 1) || b.replies.length - a.replies.length || createdMs(b) - createdMs(a)
    }
    // 'hot' and 'bridge' both sort by live gravity score
    return hotScore(b) - hotScore(a) || createdMs(b) - createdMs(a) || activityMs(b) - activityMs(a)
  })
  return copy
}

export type BoardViewTab = 'feed' | 'network' | 'translators'

interface BoardState {
  snapshot: BoardSnapshot | null
  network: SkellyNetSnapshot | null
  open: boolean
  initialView: BoardViewTab
  focusHubId: string | null
  sortMode: BoardSortMode
  scopeMode: BoardScopeMode
  collapsedIds: ReadonlySet<string>
  hiddenThreadIds: ReadonlySet<string>
  loading: boolean
  waving: boolean
  busy: boolean
  error: string | null

  load: () => Promise<void>
  loadNetwork: () => Promise<void>
  show: (view?: BoardViewTab, hubId?: string | null) => void
  hide: () => void
  setSortMode: (mode: BoardSortMode) => void
  setScopeMode: (mode: BoardScopeMode) => void
  toggleCollapse: (threadId: string) => void
  hideThread: (threadId: string) => void
  unhideThread: (threadId: string) => void
  unhideAllThreads: () => void
  triggerWave: (paid: boolean) => Promise<boolean>
  createPost: (input: CreateBoardPostInput) => Promise<boolean>
  replyToThread: (input: ReplyToBoardThreadInput) => Promise<boolean>
  deleteThread: (threadId: string) => Promise<boolean>
  deleteReply: (replyId: string) => Promise<boolean>
  toggleVote: (input: ToggleBoardVoteInput) => Promise<ToggleBoardVoteResult | null>
  claimGift: (threadId: string) => Promise<ClaimBoardGiftResult | null>
  markSeen: () => Promise<void>
  mediateThread: (input: MediateBoardThreadInput) => Promise<MediateBoardThreadResult | null>
  translatorMediate: (input: TranslatorMediateBoardThreadInput) => Promise<boolean>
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
    void onBoardUpdated(board => {
      if (!active || !get().open) return
      if (board && typeof board === 'object' && 'threads' in board && Array.isArray(board.threads)) {
        set({ snapshot: board as BoardSnapshot })
      }
    }).then(unlisten => {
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
    sortMode: 'hot',
    scopeMode: 'connected',
    collapsedIds: new Set<string>(),
    hiddenThreadIds: loadHiddenThreadIds(),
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
      const current = get().snapshot
      detachUpdates()
      set({ open: false })
      if (current && current.unlocked && (current.unreadCount ?? 0) > 0) {
        void get().markSeen()
      }
    },

    setSortMode: (mode) => set({ sortMode: mode }),
    setScopeMode: (mode) => set({ scopeMode: mode }),
    toggleCollapse: (threadId) => set(state => {
      const next = new Set(state.collapsedIds)
      if (next.has(threadId)) next.delete(threadId)
      else next.add(threadId)
      return { collapsedIds: next }
    }),
    hideThread: (threadId) => set(state => {
      const next = new Set(state.hiddenThreadIds)
      next.add(threadId)
      saveHiddenThreadIds(next)
      return { hiddenThreadIds: next }
    }),
    unhideThread: (threadId) => set(state => {
      if (!state.hiddenThreadIds.has(threadId)) return state
      const next = new Set(state.hiddenThreadIds)
      next.delete(threadId)
      saveHiddenThreadIds(next)
      return { hiddenThreadIds: next }
    }),
    unhideAllThreads: () => set(() => {
      const empty = new Set<string>()
      saveHiddenThreadIds(empty)
      return { hiddenThreadIds: empty }
    }),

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

    deleteThread: async (threadId) => {
      const ok = await mutate(sessionId => invoke<SnapshotCarrier>('delete_board_thread', { sessionId, input: { threadId } }))
      if (ok) {
        set(state => {
          const hidden = new Set(state.hiddenThreadIds)
          const collapsed = new Set(state.collapsedIds)
          hidden.delete(threadId)
          collapsed.delete(threadId)
          saveHiddenThreadIds(hidden)
          return { hiddenThreadIds: hidden, collapsedIds: collapsed }
        })
      }
      return ok
    },

    deleteReply: (replyId) =>
      mutate(sessionId => invoke<SnapshotCarrier>('delete_board_reply', { sessionId, input: { replyId } })),

    toggleVote: async (input) => {
      const current = get().snapshot
      if (!current) return null
      // Optimistic toggle for immediate tactile feedback
      const optimisticThreads = current.threads.map(thread => {
        if (input.targetKind === 'thread' && thread.id === input.targetId) {
          const nextUp = !thread.learnerUpvoted
          return { ...thread, learnerUpvoted: nextUp, score: Math.max(0, (thread.score || 1) + (nextUp ? 1 : -1)) }
        }
        if (input.targetKind === 'reply') {
          let changed = false
          const replies = thread.replies.map(r => {
            if (r.id !== input.targetId) return r
            changed = true
            const nextUp = !r.learnerUpvoted
            return { ...r, learnerUpvoted: nextUp, score: Math.max(0, (r.score || 1) + (nextUp ? 1 : -1)) }
          })
          if (changed) return { ...thread, replies }
        }
        return thread
      })
      set({ snapshot: { ...current, threads: optimisticThreads }, error: null })
      const number = ++sent
      try {
        const result = await invoke<ToggleBoardVoteResult>('toggle_board_vote', {
          sessionId: current.sessionId,
          input,
        })
        if (result?.snapshot) keep(number, result.snapshot)
        if ((result?.coinsAwarded ?? 0) > 0) void useWorldStore.getState().refresh()
        return result
      } catch (reason) {
        set({ snapshot: current, error: nativeError(reason) })
        return null
      }
    },

    claimGift: async (threadId) => {
      const current = get().snapshot
      if (!current || get().busy) return null
      set({ busy: true, error: null })
      const number = ++sent
      try {
        const result = await invoke<ClaimBoardGiftResult>('claim_board_gift', {
          sessionId: current.sessionId,
          input: { threadId },
        })
        if (result?.snapshot) keep(number, result.snapshot)
        set({ busy: false })
        void useWorldStore.getState().refresh()
        return result
      } catch (reason) {
        set({ busy: false, error: nativeError(reason) })
        return null
      }
    },

    markSeen: async () => {
      const current = get().snapshot
      if (!current || !current.unlocked) return
      const number = ++sent
      try {
        const next = await invoke<BoardSnapshot>('mark_board_seen', {
          sessionId: current.sessionId,
        })
        keep(number, next)
      } catch {
        // Non-fatal: unread state refreshes next time board opens.
      }
    },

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

    translatorMediate: (input) =>
      mutate(sessionId => invoke<SnapshotCarrier>('translator_mediate_thread', { sessionId, input })),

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
