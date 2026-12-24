import { seedFrom } from '../../../domain/world/noise'
import { isWinter } from '../../../domain/world/sun'
import type { VillageView, WorldCatalog } from '../../../generated/contracts'
import { breathe } from '../art/canvas'
import { regionOf } from '../residents'
import { raiseScenery, type Scenery, type SceneryPlan } from './scenery'

/** What a village looks like right now, or would look like with one more thing built. */
export function sceneryPlan(village: VillageView, catalog: WorldCatalog, now: Date, planned?: { slotId: string; tier: number }): SceneryPlan {
  const { look } = regionOf(catalog, village)
  const template = catalog.templates.templates.find(entry => entry.id === village.templateId)
  if (!template) throw new Error(`The village ${village.name} was laid out from a template that is no longer bundled: ${village.templateId}`)
  const tiers = new Map(village.buildings.map(building => [building.slotId, building.tier]))
  if (planned) tiers.set(planned.slotId, planned.tier)
  return {
    setting: template.setting,
    seed: seedFrom(village.id) % 100000,
    look,
    snowy: look.snowy_winter && isWinter(village.globeLat, now),
    slots: template.layout_slots.map(slot => ({ slotId: slot.slot_id, archetypeId: slot.archetype_id, x: slot.x, y: slot.y, tier: tiers.get(slot.slot_id) ?? slot.initial_tier })),
  }
}

/** Everything the drawing depends on, so no village is ever shown another one's. */
export const planKey = (plan: SceneryPlan): string => JSON.stringify([plan.seed, plan.setting, plan.snowy, plan.look, plan.slots])

const KEPT = 4
const drawn = new Map<string, Promise<Scenery>>()

/** Draw a village, or hand over the drawing if it was made a moment ago. The
 * picture in an improvement's plan is the village it leads to, so by the time it
 * is paid for there is nothing left to wait for. */
export function drawVillage(plan: SceneryPlan): Promise<Scenery> {
  const key = planKey(plan)
  const scenery = drawn.get(key) ?? raiseScenery(plan, breathe)
  drawn.delete(key)
  drawn.set(key, scenery)
  scenery.catch(() => drawn.delete(key))
  if (drawn.size > KEPT) drawn.delete(drawn.keys().next().value!)
  return scenery
}
