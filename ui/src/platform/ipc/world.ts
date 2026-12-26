import type {
  BuildOnLotInput,
  BuildOnLotResult,
  CreateVillageInput,
  Difficulty,
  EnterPlaceInput,
  EnterPlaceResult,
  OpenNpcConversationResult,
  PlantFlagInput,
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

export const enterPlace = (sessionId: string, input: EnterPlaceInput) =>
  invoke<EnterPlaceResult>('enter_place', { sessionId, input })

export const plantFlag = (sessionId: string, input: PlantFlagInput) =>
  invoke<EnterPlaceResult>('plant_flag', { sessionId, input })

export const setRingPace = (sessionId: string, paceDays: number) =>
  invoke<WorldSnapshot>('set_ring_pace', { sessionId, paceDays })

export const setActiveVillage = (sessionId: string, villageId: string) =>
  invoke<WorldSnapshot>('set_active_village', { sessionId, villageId })

export const purchaseShopItem = (sessionId: string, input: PurchaseShopItemInput) =>
  invoke<PurchaseShopItemResult>('purchase_shop_item', { sessionId, input })

export const upgradeBuilding = (sessionId: string, input: UpgradeBuildingInput) =>
  invoke<UpgradeBuildingResult>('upgrade_building', { sessionId, input })

export const buildOnLot = (sessionId: string, input: BuildOnLotInput) =>
  invoke<BuildOnLotResult>('build_on_lot', { sessionId, input })

/** `inside` is whether the learner is in that villager's room, `difficulty` the level they ask to
 * talk at (or null for the one they are at), and `restart` archives any open visit to start fresh. */
export const openNpcConversation = (sessionId: string, villageId: string, npcId: string, inside: boolean, difficulty: Difficulty | null, restart = false) =>
  invoke<OpenNpcConversationResult>('open_npc_conversation', { sessionId, villageId, npcId, inside, difficulty, ...(restart ? { restart: true } : {}) })
