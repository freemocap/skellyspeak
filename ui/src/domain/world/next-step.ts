import type { VillageNpcView, VillageView, WorldCatalog } from '../../generated/contracts'
import type { Goal } from './economy'

/** What to do next in a village: somebody to talk with, the shop, or something to build. */
export type NextStep =
  | { kind: 'arrive' | 'meet' | 'talk'; npcId: string }
  | { kind: 'shop'; slotId: string }
  | { kind: 'build'; goal: Goal }

const least = (one: VillageNpcView, other: VillageNpcView) =>
  Number(other.visitOpen) - Number(one.visitOpen) || one.hearts - other.hearts || one.visits - other.visits

/** Whoever runs the welcome center comes first in every village, and a learner's first
 * steps are taken in turn. From then on building and talking take turns: whoever a new
 * building brought, whatever can be built, anybody else not met yet, an improvement that
 * only wants a few more coins, and otherwise a visit that was broken off or whoever knows
 * the learner least. */
export function nextStep(village: VillageView, { templates, behavioralShaping: policy }: WorldCatalog, arrivalStep: string, goal: Goal | null): NextStep | null {
  const strangers = village.npcs.filter(npc => npc.visits === 0)
  const guide = strangers.find(npc => npc.role === 'guide')
  if (guide) return { kind: 'arrive', npcId: guide.id }
  const meeting = arrivalStep === 'visit_welcome_center' || arrivalStep === 'greet_neighbor'
  const neighbor = meeting ? strangers.find(npc => npc.role === 'neighbor') ?? strangers[0] : undefined
  if (neighbor) return { kind: 'meet', npcId: neighbor.id }
  const shop = arrivalStep === 'visit_shop_and_buy' && village.buildings.find(building => building.archetypeId === 'shop' && building.tier > 0)
  if (shop) return { kind: 'shop', slotId: shop.slotId }
  const plots = templates.templates.find(template => template.id === village.templateId)?.layout_slots.filter(slot => slot.initial_tier === 0) ?? []
  const newcomer = strangers.find(npc => plots.some(plot => plot.slot_id === npc.slotId))
  if (newcomer) return { kind: 'meet', npcId: newcomer.id }
  if (goal?.short === 0) return { kind: 'build', goal }
  if (strangers.length > 0) return { kind: 'meet', npcId: strangers[0].id }
  if (goal && goal.short <= (goal.cost * policy.near_miss.surface_when_within_percent) / 100) return { kind: 'build', goal }
  const [friend] = [...village.npcs].sort(least)
  return friend ? { kind: 'talk', npcId: friend.id } : null
}
