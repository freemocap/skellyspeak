import type {
  CreateVillageInput,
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

export const openNpcConversation = (sessionId: string, villageId: string, npcId: string) =>
  invoke<OpenNpcConversationResult>('open_npc_conversation', { sessionId, villageId, npcId })
