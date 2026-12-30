import type { LocationRole, RangePart, RangePlace, TownRange, VillageView, WorldCatalog } from '../../src/generated/contracts'

/// Test and preview fixtures only. How much farther a town reaches by what stands in it, the way native/src/world/range.rs
/// works it out.

/** So many things can be put into a gym besides the bar. */
const FOR_THE_GYM = 2
const LOT_COST: Partial<Record<LocationRole, number>> = { home: 60, cafe: 70, garden: 75, workshop: 80 }

export function rangeOf({ buildings }: Pick<VillageView, 'buildings'>, { behavioralShaping: { town_range: policy, gym }, templates }: WorldCatalog, bags = 0): TownRange {
  const plots = buildings.map(({ archetypeId, tier, cleared }) => {
    const { role, tiers, thorns } = templates.location_archetypes.find(({ id }) => id === archetypeId)!
    return { role, tier, steps: Math.max(...tiers.map(step => step.tier)) - 1, gone: tier > 0 ? thorns : Math.min(cleared, thorns), thorns }
  })
  const sum = (of: (plot: typeof plots[number]) => number) => plots.reduce((sum, plot) => sum + of(plot), 0)
  const counts = ({ role }: { role: LocationRole }) => Number(role !== 'plaza')
  const [gone, all] = [sum(plot => plot.gone * counts(plot)), sum(plot => plot.thorns * counts(plot))]
  const cleared: RangePart = { done: gone, all, percent: all > 0 ? Math.floor(policy.cleared * gone / all) : policy.cleared, most: policy.cleared }
  const places = policy.places.flatMap(({ role, percent }): RangePlace[] => {
    const there = plots.filter(plot => plot.role === role)
    if (there.length > 0) return [{ role, percent, state: there.some(({ tier }) => tier > 0) ? 'open' : 'stuck', price: null }]
    return plots.some(plot => plot.role === 'lot') ? [{ role, percent, state: 'lot', price: role === 'gym' ? gym.price : LOT_COST[role]! }] : []
  })
  const steps = sum(plot => plot.steps) + (plots.some(({ role }) => role === 'gym') ? FOR_THE_GYM : 0), done = sum(({ tier, steps }) => Math.min(Math.max(0, tier - 1), steps)) + bags
  const improvements: RangePart = { done, all: Math.max(steps, done), percent: policy.improvement * done, most: policy.improvement * Math.max(steps, done) }
  return { percent: cleared.percent + places.reduce((sum, { state, percent }) => sum + (state === 'open' ? percent : 0), 0) + improvements.percent, cleared, places, improvements }
}

/** How many times farther that is. */
export const timesOf = (range: TownRange | null): number => 1 + (range?.percent ?? 0) / 100
