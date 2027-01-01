import { create } from 'zustand'
import type {
  BuildOnLotResult,
  DeedView,
  Difficulty,
  EnterPlaceInput,
  OpenNpcConversationResult,
  PlantFlagInput,
  PurchaseMode,
  PurchaseShopItemResult,
  UpgradeBuildingResult,
  VillageNpcView,
  VillageView,
  WorldCatalog,
  WorldSnapshot,
} from '../../generated/contracts'
import {
  buildOnLot as ipcBuildOnLot,
  enterPlace as ipcEnterPlace,
  getWorldCatalog,
  getWorldSnapshot,
  openNpcConversation as ipcOpenNpcConversation,
  plantFlag as ipcPlantFlag,
  purchaseShopItem as ipcPurchaseShopItem,
  setActiveVillage as ipcSetActiveVillage,
  setRingPace as ipcSetRingPace,
  upgradeBuilding as ipcUpgradeBuilding,
} from '../../platform/ipc/world'
import { isTauri } from '../../platform/ipc/tauri'
import { keepSame } from '../../domain/conversation/keep-same'

/** What the learner came to say: that they would like something from the shelf, or that something
 * from their bag is for whoever they talk with. */
export interface Errand { kind: 'ask' | 'give'; item: string }

/** A conversation being held with a villager, from pressing Talk until the learner
 * walks away, `inside` that villager's place or in front of it. `replies` is how often the
 * villager has answered. */
export interface Visit { villageId: string; npcId: string; conversationId: string; languageId: string; varietyId: string; inside: boolean; errand: Errand | null; replies: number }

/** How a talk begins: where the learner is, what for, at which level if not the one they are at,
 * whether to archive an ongoing visit and start fresh, and which of the villager's spoken languages
 * to converse in. */
export interface Coming { inside?: boolean; errand?: Errand | null; difficulty?: Difficulty | null; restart?: boolean; languageId?: string | null }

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
  enterPlace: (input: EnterPlaceInput) => Promise<VillageView | null>
  plantFlag: (input: PlantFlagInput) => Promise<VillageView | null>
  setRingPace: (paceDays: number) => Promise<boolean>
  buyItem: (villageId: string, itemId: string, purchaseMode: PurchaseMode) => Promise<PurchaseShopItemResult | null>
  upgradeBuilding: (villageId: string, slotId: string) => Promise<UpgradeBuildingResult | null>
  buildOnLot: (villageId: string, slotId: string, archetypeId: string) => Promise<BuildOnLotResult | null>
  /** Keeps the village as it is after something that has a screen of its own, which also says what went wrong with it. */
  elsewhere: <T extends { snapshot: WorldSnapshot }>(work: (sessionId: string) => Promise<T>) => Promise<T>
  talkTo: (villageId: string, npcId: string, coming?: Coming) => Promise<OpenNpcConversationResult | null>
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
    // Most reads find the village as it was. Then nothing on the screen is drawn again.
    const before = get().snapshot, kept = keepSame(before, snapshot)
    if (kept !== before) set({ snapshot: kept })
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

    enterPlace: async (input) => {
      const result = await change(session => ipcEnterPlace(session, input), entered => entered.snapshot)
      return result?.snapshot.villages.find(village => village.id === result.villageId) ?? null
    },

    plantFlag: async (input) => {
      const result = await change(session => ipcPlantFlag(session, input), planted => planted.snapshot)
      return result?.snapshot.villages.find(village => village.id === result.villageId) ?? null
    },

    setRingPace: async (paceDays) =>
      await change(session => ipcSetRingPace(session, paceDays), snapshot => snapshot) !== null,

    buyItem: (villageId, itemId, purchaseMode) =>
      change(session => ipcPurchaseShopItem(session, { villageId, itemId, purchaseMode, actionId: newAction('shop') }), bought => bought.snapshot),

    upgradeBuilding: (villageId, slotId) =>
      change(session => ipcUpgradeBuilding(session, { villageId, slotId, actionId: newAction('upgrade') }), result => result.snapshot),

    buildOnLot: (villageId, slotId, archetypeId) =>
      change(session => ipcBuildOnLot(session, { villageId, slotId, archetypeId, actionId: newAction('build') }), result => result.snapshot),

    elsewhere: async work => {
      const { snapshot } = get()
      if (!snapshot) throw new Error('There is no village yet.')
      const number = ++sent
      const result = await work(snapshot.sessionId)
      keep(number, result.snapshot)
      return result
    },

    talkTo: async (villageId, npcId, { inside = false, errand = null, difficulty = null, restart = false, languageId = null } = {}) => {
      const result = await change(session => ipcOpenNpcConversation(session, villageId, npcId, inside, difficulty, restart, languageId), opened => opened.snapshot)
      if (result) set({ visit: { villageId, npcId, conversationId: result.conversationId, languageId: result.languageId, varietyId: result.varietyId, inside: result.inside, errand, replies: 0 }, parting: null })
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

/** What the learner has done in a conversation by saying it, the latest first. */
export const deedsIn = (snapshot: WorldSnapshot, conversationId: string): DeedView[] =>
  snapshot.recentDeeds.filter(deed => deed.conversationId === conversationId)

/** The villager a conversation partner is, where they live, and which of their languages this partner speaks;
 * null for partners who live nowhere. */
export function villagerBehind(contactId: string | null, snapshot: WorldSnapshot | null): { village: VillageView; host: VillageNpcView; languageId: string; varietyId: string } | null {
  if (!contactId) return null
  for (const village of snapshot?.villages ?? []) {
    for (const host of village.npcs) {
      const spoken = host.spokenLanguages?.find(entry => entry.contactId === contactId)
      if (spoken) return { village, host, languageId: spoken.languageId, varietyId: spoken.varietyId }
      if (host.contactId === contactId) return { village, host, languageId: village.languageId, varietyId: village.varietyId }
    }
  }
  return null
}
