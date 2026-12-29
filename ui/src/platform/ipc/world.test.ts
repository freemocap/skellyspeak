import { beforeEach, expect, it, vi } from 'vitest'
import type { BuildOnLotInput, EnterPlaceInput, PlantFlagInput, PurchaseShopItemInput, SteerPaceInput, UpgradeBuildingInput } from '../../generated/contracts'

const invoke = vi.hoisted(() => vi.fn())
vi.mock('./native', () => ({ invoke }))

import { buildOnLot, enterPlace, getHeldLand, getPace, getWorldCatalog, getWorldSnapshot, openNpcConversation, plantFlag, purchaseShopItem, setActiveVillage, setRingPace, steerPace, upgradeBuilding } from './world'

beforeEach(() => { invoke.mockReset().mockImplementation(async (command: string) => ({ from: command })) })

const place: EnterPlaceInput = { placeId: 'copan', languageId: null, varietyId: null, templateId: null, name: null, land: 'jungle', coastal: false, high: 0.2, seaDx: null, seaDy: null, seaNear: null, river: 0 }
const flag: PlantFlagInput = { lat: 15.2, lon: -88.4, land: 'jungle', high: 0.2, seaDx: null, seaDy: null, seaNear: null, river: 2, languageId: null, varietyId: null }
const steer: SteerPaceInput = { languageId: 'spanish', varietyId: 'spanish-mexico', steer: { kind: 'stay', level: 'beginner' } }
const purchase: PurchaseShopItemInput = { villageId: 'v-1', itemId: 'warm-loaf', purchaseMode: 'gesture_assisted', actionId: 'a-1' }
const upgrade: UpgradeBuildingInput = { villageId: 'v-1', slotId: 'corner-shop', actionId: 'u-1' }
const buildLot: BuildOnLotInput = { villageId: 'v-1', slotId: 'south-cafe', archetypeId: 'cafe', actionId: 'b-1' }

// Tauri matches arguments by name, so a renamed one fails only once somebody presses the button.
it.each<[string, () => Promise<unknown>, Record<string, unknown>?]>([
  ['get_world_catalog', () => getWorldCatalog()],
  ['get_world_snapshot', () => getWorldSnapshot()],
  ['enter_place', () => enterPlace('s-1', place), { sessionId: 's-1', input: place }],
  ['plant_flag', () => plantFlag('s-1', flag), { sessionId: 's-1', input: flag }],
  ['set_ring_pace', () => setRingPace('s-1', 14), { sessionId: 's-1', paceDays: 14 }],
  ['get_held_land', () => getHeldLand()],
  ['get_pace', () => getPace('spanish', 'spanish-mexico'), { languageId: 'spanish', varietyId: 'spanish-mexico' }],
  ['steer_pace', () => steerPace('s-1', steer), { sessionId: 's-1', input: steer }],
  ['set_active_village', () => setActiveVillage('s-1', 'v-1'), { sessionId: 's-1', villageId: 'v-1' }],
  ['purchase_shop_item', () => purchaseShopItem('s-1', purchase), { sessionId: 's-1', input: purchase }],
  ['upgrade_building', () => upgradeBuilding('s-1', upgrade), { sessionId: 's-1', input: upgrade }],
  ['build_on_lot', () => buildOnLot('s-1', buildLot), { sessionId: 's-1', input: buildLot }],
  ['open_npc_conversation', () => openNpcConversation('s-1', 'v-1', 'n-1', true, 'beginner'), { sessionId: 's-1', villageId: 'v-1', npcId: 'n-1', inside: true, difficulty: 'beginner' }],
])('sends %s with exactly what it takes, and hands back the answer', async (command, call, args) => {
  expect(await call()).toEqual({ from: command })
  expect(invoke.mock.calls).toEqual([args ? [command, args] : [command]])
})
