import { create } from 'zustand'
import type {
  CreateVillageInput,
  CurrencyLedgerEntry,
  Difficulty,
  GiveItemResult,
  OpenNpcConversationResult,
  PurchaseMode,
  PurchaseShopItemResult,
  UpgradeBuildingResult,
  VillageNpcView,
  VillageView,
  WorldCatalog,
  WorldSnapshot,
} from '../../generated/contracts'
import {
  createVillage as ipcCreateVillage,
  getWorldCatalog,
  getWorldSnapshot,
  giveItem as ipcGiveItem,
  openNpcConversation as ipcOpenNpcConversation,
  purchaseShopItem as ipcPurchaseShopItem,
  setActiveVillage as ipcSetActiveVillage,
  upgradeBuilding as ipcUpgradeBuilding,
} from '../../platform/ipc/world'
import { isTauri } from '../../platform/ipc/tauri'

/** A conversation being held with a villager, from pressing Talk until the learner
 * walks away. `errand` is the shop item they went to ask for, `since` the last line of
 * the ledger when they started, so what the visit earned can be told apart, and
 * `replies` how often the villager has answered. */
export interface Visit { villageId: string; npcId: string; conversationId: string; errand: string | null; since: number; replies: number }

interface WorldState {
  catalog: WorldCatalog | null
  snapshot: WorldSnapshot | null
  loading: boolean
  /** One change is being written; prices and stock may be about to move. */
  busy: boolean
  error: string | null
  visit: Visit | null
  /** The visit the learner has just come back from, until the village has said goodbye. */
  parting: Visit | null
  /** The village to show next, asked for from another screen. */
  bound: string | null

  load: () => Promise<void>
  /** Read the village again after something elsewhere may have changed it. */
  refresh: () => Promise<void>
  settleIn: (villageId: string) => Promise<boolean>
  foundVillage: (input: CreateVillageInput) => Promise<VillageView | null>
  buyItem: (villageId: string, itemId: string, purchaseMode: PurchaseMode) => Promise<PurchaseShopItemResult | null>
  giveItem: (villageId: string, npcId: string, inventoryId: string) => Promise<GiveItemResult | null>
  upgradeBuilding: (villageId: string, slotId: string) => Promise<UpgradeBuildingResult | null>
  /** `difficulty` is the level the learner asks to talk at; left out, it stays the one they are at. */
  talkTo: (villageId: string, npcId: string, errand?: string | null, difficulty?: Difficulty | null) => Promise<OpenNpcConversationResult | null>
  /** The villager being visited has answered this many times. */
  heard: (replies: number) => void
  endVisit: () => void
  /** The goodbye has been said. */
  parted: () => void
  headTo: (villageId: string | null) => void
  /** Show a failure from the screen that a visit leads to. */
  report: (error: unknown) => void
  dismissError: () => void
}

function errorMessage(error: unknown): string {
  if (error && typeof error === 'object' && 'message' in error && typeof error.message === 'string') return error.message
  return String(error)
}

/** Every attempt carries its own id, so a repeated press can never pay twice. */
const newAction = (kind: string) => `${kind}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`

export const useWorldStore = create<WorldState>((set, get) => {
  /** Answers can overtake each other. Every call takes a number as it sets out, and
   * a village that arrives behind a later call's answer is out of date. */
  let sent = 0
  let shown = 0
  const keep = (number: number, snapshot: WorldSnapshot) => {
    if (number < shown) return
    shown = number
    set({ snapshot })
  }

  /** Run one change and keep the village it returns. A refusal becomes the error on
   * screen; the snapshot already there stays, because nothing was changed. */
  async function change<T>(work: (sessionId: string) => Promise<T>, read: (result: T) => WorldSnapshot): Promise<T | null> {
    const { snapshot, busy } = get()
    if (!snapshot || busy) return null
    set({ busy: true, error: null })
    const number = ++sent
    try {
      const result = await work(snapshot.sessionId)
      keep(number, read(result))
      set({ busy: false })
      return result
    } catch (error) {
      set({ busy: false, error: errorMessage(error) })
      return null
    }
  }

  return {
    catalog: null,
    snapshot: null,
    loading: false,
    busy: false,
    error: null,
    visit: null,
    parting: null,
    bound: null,

    load: async () => {
      if (!isTauri || get().loading) return
      set({ loading: true, error: null })
      const number = ++sent
      try {
        const [catalog, snapshot] = await Promise.all([getWorldCatalog(), getWorldSnapshot()])
        keep(number, snapshot)
        set({ catalog, loading: false })
      } catch (error) {
        set({ loading: false, error: errorMessage(error) })
      }
    },

    refresh: async () => {
      // A change returns the village as it left it, so there is nothing to read beside one.
      if (!isTauri || !get().snapshot || get().busy) return
      const number = ++sent
      try {
        keep(number, await getWorldSnapshot())
      } catch (error) {
        set({ error: errorMessage(error) })
      }
    },

    settleIn: async (villageId) => {
      if (get().snapshot?.activeVillageId === villageId) return true
      return await change(session => ipcSetActiveVillage(session, villageId), result => result) !== null
    },

    foundVillage: async (input) => {
      const before = new Set(get().snapshot?.villages.map(village => village.id))
      const snapshot = await change(session => ipcCreateVillage(session, input), result => result)
      return snapshot?.villages.find(village => !before.has(village.id)) ?? null
    },

    buyItem: async (villageId, itemId, purchaseMode) => {
      const result = await change(session => ipcPurchaseShopItem(session, { villageId, itemId, purchaseMode, actionId: newAction('shop') }), bought => bought.snapshot)
      const { visit } = get()
      if (result && visit?.errand === itemId) set({ visit: { ...visit, errand: null } })
      return result
    },

    giveItem: (villageId, npcId, inventoryId) =>
      change(session => ipcGiveItem(session, { villageId, npcId, inventoryId }), result => result.snapshot),

    upgradeBuilding: (villageId, slotId) =>
      change(session => ipcUpgradeBuilding(session, { villageId, slotId, actionId: newAction('upgrade') }), result => result.snapshot),

    talkTo: async (villageId, npcId, errand = null, difficulty = null) => {
      const result = await change(session => ipcOpenNpcConversation(session, villageId, npcId, difficulty), opened => opened.snapshot)
      if (result) set({ visit: { villageId, npcId, conversationId: result.conversationId, errand, since: lastEntry(result.snapshot), replies: 0 }, parting: null })
      return result
    },

    heard: (replies) => { const { visit } = get(); if (visit && visit.replies !== replies) set({ visit: { ...visit, replies } }) },
    // Turning round before anything was said is not a visit to say goodbye after.
    endVisit: () => { const { visit } = get(); if (visit) set({ visit: null, parting: visit.replies > 0 ? visit : null }) },
    parted: () => set({ parting: null }),
    headTo: (bound) => set({ bound }),
    report: (error) => set({ error: errorMessage(error) }),
    dismissError: () => set({ error: null }),
  }
})

/** The newest line of the coin ledger, which is listed newest first. */
export const lastEntry = (snapshot: WorldSnapshot): number => snapshot.recentLedger[0]?.sequence ?? 0

/** What came in after a line of the ledger. What was spent does not count against it. */
export const earningsAfter = (snapshot: WorldSnapshot, sequence: number): CurrencyLedgerEntry[] =>
  snapshot.recentLedger.filter(entry => entry.sequence > sequence && entry.delta > 0)
export const earnedAfter = (snapshot: WorldSnapshot, sequence: number): number => earningsAfter(snapshot, sequence).reduce((sum, entry) => sum + entry.delta, 0)

/** The villager a conversation partner is, and where they live; null for partners who live nowhere. */
export function villagerBehind(contactId: string | null, snapshot: WorldSnapshot | null): { village: VillageView; host: VillageNpcView } | null {
  if (!contactId) return null
  for (const village of snapshot?.villages ?? []) {
    const host = village.npcs.find(entry => entry.contactId === contactId)
    if (host) return { village, host }
  }
  return null
}
