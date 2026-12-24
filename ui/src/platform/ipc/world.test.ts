import { beforeEach, expect, it, vi } from 'vitest'
import type { CreateVillageInput, GiveItemInput, PurchaseShopItemInput, UpgradeBuildingInput } from '../../generated/contracts'

const invoke = vi.hoisted(() => vi.fn())
vi.mock('./native', () => ({ invoke }))

import { createVillage, getWorldCatalog, getWorldSnapshot, giveItem, openNpcConversation, purchaseShopItem, setActiveVillage, upgradeBuilding } from './world'

beforeEach(() => { invoke.mockReset().mockImplementation(async (command: string) => ({ from: command })) })

const village: CreateVillageInput = { regionId: 'oaxaca-valley', templateId: null, name: 'Oaxaca', languageId: 'spanish', varietyId: 'spanish-mexico', flavor: null }
const purchase: PurchaseShopItemInput = { villageId: 'v-1', itemId: 'warm-loaf', purchaseMode: 'target_language', actionId: 'a-1' }
const gift: GiveItemInput = { villageId: 'v-1', npcId: 'n-1', inventoryId: 'i-1' }
const upgrade: UpgradeBuildingInput = { villageId: 'v-1', slotId: 'corner-shop', actionId: 'u-1' }

// Tauri matches arguments by name, so a renamed one fails only once somebody presses the button.
it.each<[string, () => Promise<unknown>, Record<string, unknown>?]>([
  ['get_world_catalog', () => getWorldCatalog()],
  ['get_world_snapshot', () => getWorldSnapshot()],
  ['create_village', () => createVillage('s-1', village), { sessionId: 's-1', input: village }],
  ['set_active_village', () => setActiveVillage('s-1', 'v-1'), { sessionId: 's-1', villageId: 'v-1' }],
  ['purchase_shop_item', () => purchaseShopItem('s-1', purchase), { sessionId: 's-1', input: purchase }],
  ['give_item', () => giveItem('s-1', gift), { sessionId: 's-1', input: gift }],
  ['upgrade_building', () => upgradeBuilding('s-1', upgrade), { sessionId: 's-1', input: upgrade }],
  ['open_npc_conversation', () => openNpcConversation('s-1', 'v-1', 'n-1', 'beginner'), { sessionId: 's-1', villageId: 'v-1', npcId: 'n-1', difficulty: 'beginner' }],
])('sends %s with exactly what it takes, and hands back the answer', async (command, call, args) => {
  expect(await call()).toEqual({ from: command })
  expect(invoke.mock.calls).toEqual([args ? [command, args] : [command]])
})
