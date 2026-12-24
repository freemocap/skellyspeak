import { describe, expect, it } from 'vitest'
import type { BehavioralShapingPolicy, LocationArchetype, VillageBuildingView, VillageView, WorldCatalog } from '../../generated/contracts'
import { askingPrice, levelProgress, nextGoal, nextUpgrade } from './economy'

const policy = {
  shop_pricing: { gesture_assisted_allowed: true, target_language_discount_percent: 30, target_language_friendship_bonus: 5, gesture_friendship_bonus: 1 },
  growth: { town_xp_per_level: 50 },
} as BehavioralShapingPolicy
const tier = (step: number, cost: number) => ({ tier: step, name: `Tier ${step}`, upgrade_cost: cost })
const place = (id: 'shop' | 'cafe' | 'workshop', unlock: number, ...costs: number[]): LocationArchetype =>
  ({ id, role: id, label: id, conversation_focus: '', unlock_town_level: unlock, tiers: costs.map((cost, index) => tier(index + 1, cost)) })
const catalog = { templates: { location_archetypes: [place('shop', 0, 0, 35, 110), place('cafe', 1, 30, 60), place('workshop', 2, 40, 90)] } } as WorldCatalog
const building = (archetypeId: string, step: number): VillageBuildingView => ({ slotId: `${archetypeId}-slot`, archetypeId, tier: step, customName: null, updatedAt: '' })
const village = (level: number, ...buildings: VillageBuildingView[]) => ({ townLevel: level, townXp: 0, buildings }) as VillageView

describe('village prices and goals', () => {
  it('rounds the language price up, the way Rust charges it, and never gives anything away', () => {
    expect(askingPrice(policy, 15)).toBe(11)
    expect(askingPrice(policy, 20)).toBe(14)
    expect(askingPrice(policy, 1)).toBe(1)
  })

  it('takes the welcome discount off the price but never below nothing', () => {
    const shop = catalog.templates.location_archetypes[0]
    expect(nextUpgrade(building('shop', 1), shop, 1, 15)).toMatchObject({ cost: 20, saved: 15, needsLevel: null })
    expect(nextUpgrade(building('shop', 0), shop, 1, 15)).toMatchObject({ cost: 0, saved: 0 })
    expect(nextUpgrade(building('shop', 3), shop, 1, 0)).toBeNull()
  })

  it('locks only empty plots behind a village level', () => {
    const workshop = catalog.templates.location_archetypes[2]
    expect(nextUpgrade(building('workshop', 0), workshop, 1, 0)).toMatchObject({ needsLevel: 2 })
    expect(nextUpgrade(building('workshop', 1), workshop, 1, 0)).toMatchObject({ needsLevel: null })
  })

  it('aims for the cheapest thing in reach, then for whatever is closest', () => {
    const town = village(1, building('shop', 1), building('cafe', 0), building('workshop', 0))
    expect(nextGoal(town, catalog, 40, 0)).toMatchObject({ slotId: 'cafe-slot', cost: 30, short: 0 })
    expect(nextGoal(town, catalog, 4, 0)).toMatchObject({ slotId: 'cafe-slot', short: 26 })
    expect(nextGoal(village(1, building('shop', 3), building('workshop', 0)), catalog, 500, 0)).toBeNull()
  })

  it('reports progress through the current level only', () => {
    expect(levelProgress({ townXp: 10 }, policy)).toBeCloseTo(0.2)
    expect(levelProgress({ townXp: 110 }, policy)).toBeCloseTo(0.2)
  })
})
