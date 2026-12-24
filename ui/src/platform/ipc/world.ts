import type {
  CreateVillageInput,
  Difficulty,
  GiveItemInput,
  GiveItemResult,
  OpenNpcConversationResult,
  PurchaseShopItemInput,
  PurchaseShopItemResult,
  UpgradeBuildingInput,
  UpgradeBuildingResult,
  WorldCatalog,
  WorldSnapshot,
} from '../../generated/contracts'
import { invoke } from './native'

export const getWorldCatalog = () => invoke<WorldCatalog>('get_world_catalog')

export const getWorldSnapshot = () => invoke<WorldSnapshot>('get_world_snapshot')

export const createVillage = (sessionId: string, input: CreateVillageInput) =>
  invoke<WorldSnapshot>('create_village', { sessionId, input })

export const setActiveVillage = (sessionId: string, villageId: string) =>
  invoke<WorldSnapshot>('set_active_village', { sessionId, villageId })

export const purchaseShopItem = (sessionId: string, input: PurchaseShopItemInput) =>
  invoke<PurchaseShopItemResult>('purchase_shop_item', { sessionId, input })

export const giveItem = (sessionId: string, input: GiveItemInput) =>
  invoke<GiveItemResult>('give_item', { sessionId, input })

export const upgradeBuilding = (sessionId: string, input: UpgradeBuildingInput) =>
  invoke<UpgradeBuildingResult>('upgrade_building', { sessionId, input })

/** `difficulty` is the level the learner asks to talk at, or null for the one they are at. */
export const openNpcConversation = (sessionId: string, villageId: string, npcId: string, difficulty: Difficulty | null) =>
  invoke<OpenNpcConversationResult>('open_npc_conversation', { sessionId, villageId, npcId, difficulty })
