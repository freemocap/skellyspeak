import type {
  BuildOnLotInput,
  BuildOnLotResult,
  Difficulty,
  EnterPlaceInput,
  EnterPlaceResult,
  HeldLand,
  OpenNpcConversationResult,
  PaceReport,
  PlantFlagInput,
  PurchaseShopItemInput,
  PurchaseShopItemResult,
  SteerPaceInput,
  UpgradeBuildingInput,
  UpgradeBuildingResult,
  WorldCatalog,
  WorldSnapshot,
} from '../../generated/contracts'
import { batchRead } from './batch-read'
import { invoke } from './native'

export const getWorldCatalog = () => invoke<WorldCatalog>('get_world_catalog')

/** Several parts of the screen ask for it at the same moment, and share the answer. */
export const getWorldSnapshot = batchRead(() => invoke<WorldSnapshot>('get_world_snapshot'))


export const enterPlace = (sessionId: string, input: EnterPlaceInput) =>
  invoke<EnterPlaceResult>('enter_place', { sessionId, input })

export const plantFlag = (sessionId: string, input: PlantFlagInput) =>
  invoke<EnterPlaceResult>('plant_flag', { sessionId, input })

export const setRingPace = (sessionId: string, paceDays: number) =>
  invoke<WorldSnapshot>('set_ring_pace', { sessionId, paceDays })

/** Which land was clear of brambles, from when to when, and when it will not be any more if nobody is talked with. */
export const getHeldLand = () => invoke<HeldLand[]>('get_held_land')

/** How talks follow the learner in one variety, with everything that moved them. */
export const getPace = (languageId: string, varietyId: string) => invoke<PaceReport>('get_pace', { languageId, varietyId })

export const steerPace = (sessionId: string, input: SteerPaceInput) => invoke<PaceReport>('steer_pace', { sessionId, input })

export const setActiveVillage = (sessionId: string, villageId: string) =>
  invoke<WorldSnapshot>('set_active_village', { sessionId, villageId })

export const purchaseShopItem = (sessionId: string, input: PurchaseShopItemInput) =>
  invoke<PurchaseShopItemResult>('purchase_shop_item', { sessionId, input })

export const upgradeBuilding = (sessionId: string, input: UpgradeBuildingInput) =>
  invoke<UpgradeBuildingResult>('upgrade_building', { sessionId, input })

export const buildOnLot = (sessionId: string, input: BuildOnLotInput) =>
  invoke<BuildOnLotResult>('build_on_lot', { sessionId, input })

/** `inside` is whether the learner is in that villager's room, `difficulty` the level they ask to
 * talk at (or null for the one they are at), `restart` archives any open visit to start fresh,
 * and `languageId` chooses which of the villager's spoken languages to converse in. */
export const openNpcConversation = (
  sessionId: string,
  villageId: string,
  npcId: string,
  inside: boolean,
  difficulty: Difficulty | null,
  restart = false,
  languageId: string | null = null,
) =>
  invoke<OpenNpcConversationResult>('open_npc_conversation', {
    sessionId,
    villageId,
    npcId,
    inside,
    difficulty,
    ...(restart ? { restart: true } : {}),
    ...(languageId ? { languageId } : {}),
  })
