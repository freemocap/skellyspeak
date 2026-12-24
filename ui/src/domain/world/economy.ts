import type { BehavioralShapingPolicy, BuildingTier, LocationArchetype, VillageBuildingView, VillageView, WorldCatalog } from '../../generated/contracts'

/** Prices and goals as the interface shows them. Rust decides what is actually
 * charged; these mirror its rules so a price is known before anything is bought. */

/** What an item costs when it is asked for in the village's language. */
export function askingPrice(policy: BehavioralShapingPolicy, baseCost: number): number {
  const keep = Math.max(0, 100 - policy.shop_pricing.target_language_discount_percent)
  return Math.min(baseCost, Math.max(1, Math.ceil((baseCost * keep) / 100)))
}

export interface Upgrade {
  tier: BuildingTier
  cost: number
  /** What the welcome discount takes off, already subtracted from `cost`. */
  saved: number
  /** The village level this needs first, or null when it can be built now. */
  needsLevel: number | null
}

/** The next step for one building, or null when it is finished. */
export function nextUpgrade(building: VillageBuildingView, archetype: LocationArchetype, townLevel: number, discount: number): Upgrade | null {
  const tier = archetype.tiers.find(step => step.tier === building.tier + 1)
  if (!tier) return null
  const saved = Math.min(discount, tier.upgrade_cost)
  const locked = building.tier === 0 && townLevel < archetype.unlock_town_level
  return { tier, cost: tier.upgrade_cost - saved, saved, needsLevel: locked ? archetype.unlock_town_level : null }
}

export interface Goal { slotId: string; archetypeId: string; tierName: string; cost: number; short: number }

/** The upgrade to aim for: the cheapest one that can be afforded, otherwise the one
 * fewest coins away. Null when everything open to the village is finished. */
export function nextGoal(village: VillageView, catalog: WorldCatalog, coins: number, discount: number): Goal | null {
  let best: Goal | null = null
  for (const building of village.buildings) {
    const archetype = catalog.templates.location_archetypes.find(entry => entry.id === building.archetypeId)
    const upgrade = archetype && nextUpgrade(building, archetype, village.townLevel, discount)
    if (!archetype || !upgrade || upgrade.needsLevel !== null) continue
    const goal: Goal = { slotId: building.slotId, archetypeId: archetype.id, tierName: upgrade.tier.name, cost: upgrade.cost, short: Math.max(0, upgrade.cost - coins) }
    if (!best || goal.short < best.short || (goal.short === best.short && goal.cost < best.cost)) best = goal
  }
  return best
}

/** How far a village is through its current level, from 0 to 1. */
export const levelProgress = (village: Pick<VillageView, 'townXp'>, policy: BehavioralShapingPolicy): number =>
  (village.townXp % policy.growth.town_xp_per_level) / policy.growth.town_xp_per_level
