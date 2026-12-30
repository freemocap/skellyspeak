import type { BehavioralShapingPolicy, BuildingTier, LocationArchetype, VillageBuildingView, VillageView, WorldCatalog } from '../../generated/contracts'

/** Prices and goals as the interface shows them. Rust decides what is actually
 * charged; these mirror its rules so a price is known before anything is bought. */

/** What an item costs when it is asked for in the village's language. */
export function askingPrice(policy: BehavioralShapingPolicy, baseCost: number): number {
  const keep = Math.max(0, 100 - policy.shop_pricing.target_language_discount_percent)
  return Math.min(baseCost, Math.max(1, Math.ceil((baseCost * keep) / 100)))
}

/** What the gym costs, which is one of the rules of the game and not of the place. */
export const gymPrice = (policy: BehavioralShapingPolicy): number => policy.gym.price

export interface Upgrade {
  tier: BuildingTier
  cost: number
}

/** The next step for one building, or null when it is finished. What thorns still have cannot be
 * bought from them. */
export function nextUpgrade(building: VillageBuildingView, archetype: LocationArchetype): Upgrade | null {
  const tier = building.tier < 1 ? undefined : archetype.tiers.find(step => step.tier === building.tier + 1)
  return tier ? { tier, cost: tier.upgrade_cost } : null
}

export interface Goal { slotId: string; archetypeId: string; tierName: string; cost: number; short: number }

/** The improvement to aim for: the cheapest one that can be afforded, otherwise the one fewest coins
 * away. On an empty lot that is a gym, as long as there is none yet for the language: one of them has the lines of all its
 * towns (`gym` says whether there is one). Null while there is nothing to build on, or nothing left to build. */
export function nextGoal(village: VillageView, catalog: WorldCatalog, coins: number, gym = true): Goal | null {
  let best: Goal | null = null
  if (!village.awake) return best
  const kinds = catalog.templates.location_archetypes, trains = kinds.find(({ role }) => role === 'gym')
  for (const building of village.buildings) {
    const here = kinds.find(entry => entry.id === building.archetypeId)
    const [archetype, upgrade] = here?.role === 'lot' && trains && !gym ? [trains, { tier: trains.tiers[0], cost: gymPrice(catalog.behavioralShaping) }] : [here, here && nextUpgrade(building, here)]
    if (!archetype || !upgrade) continue
    const goal: Goal = { slotId: building.slotId, archetypeId: archetype.id, tierName: upgrade.tier.name, cost: upgrade.cost, short: Math.max(0, upgrade.cost - coins) }
    if (!best || goal.short < best.short || (goal.short === best.short && goal.cost < best.cost)) best = goal
  }
  return best
}

/** How many places of a village are open. An empty lot is none: nobody was ever stuck there. */
export const openPlaces = ({ buildings }: Pick<VillageView, 'buildings'>): { open: number; all: number } => {
  const places = buildings.filter(({ archetypeId }) => archetypeId !== 'lot')
  return { open: places.filter(({ tier }) => tier > 0).length, all: places.length }
}
