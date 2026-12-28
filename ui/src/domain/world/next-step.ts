import type { VillageBuildingView, VillageNpcView, VillageView, WorldCatalog } from '../../generated/contracts'
import type { Goal } from './economy'

/** What to do next in a village: somebody in the middle of something, the shop, or something to
 * build. What is going on with somebody says itself why they are worth going to. */
export type NextStep =
  | { kind: 'talk'; npcId: string }
  | { kind: 'shop'; slotId: string }
  | { kind: 'build'; goal: Goal }

const least = (one: VillageNpcView, other: VillageNpcView) => one.hearts - other.hearts || one.visits - other.visits

/** A talk that was broken off comes first, and then whoever runs the welcome center, in every village.
 * After that it is whoever wants something decided, a first look at the shop, anything there are
 * coins for, and the brambles: the place that is closest to being open. With all of them gone it is
 * whoever knows the learner least. Guests are there for whoever feels like it, and never the next thing to do. */
export function nextStep(village: VillageView, { behavioralShaping: policy }: WorldCatalog, arrivalStep: string, goal: Goal | null): NextStep | null {
  const talk = (npc: VillageNpcView | undefined): NextStep | null => npc ? { kind: 'talk', npcId: npc.id } : null
  const around = village.npcs.filter(npc => !npc.guest)
  const placeOf = (npc: VillageNpcView): VillageBuildingView | undefined => village.buildings.find(({ slotId }) => slotId === npc.slotId)
  const guide = around.find(npc => npc.role === 'guide' && npc.visits === 0)
  const begun = around.find(npc => npc.talk.open || npc.room?.open)
  const asking = around.find(npc => npc.asks)
  if (begun ?? guide ?? asking) return talk(begun ?? guide ?? asking)
  const shop = arrivalStep === 'visit_shop_and_buy' && village.buildings.find(building => building.archetypeId === 'shop' && building.tier > 0)
  if (shop) return { kind: 'shop', slotId: shop.slotId }
  if (goal?.short === 0) return { kind: 'build', goal }
  const patchesLeft = (npc: VillageNpcView) => { const place = placeOf(npc); return place ? place.thorns - place.cleared : Infinity }
  // Of several that are as close to being free, the one on the square: that is who the guide speaks of.
  const elsewhere = (npc: VillageNpcView) => Number(placeOf(npc)?.archetypeId !== 'plaza')
  const [stuck] = around.filter(npc => !npc.free).sort((one, other) => patchesLeft(one) - patchesLeft(other) || elsewhere(one) - elsewhere(other))
  if (stuck) return talk(stuck)
  if (goal && goal.short <= (goal.cost * policy.near_miss.surface_when_within_percent) / 100) return { kind: 'build', goal }
  return talk([...around].sort(least)[0])
}
