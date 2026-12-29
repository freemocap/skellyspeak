import { KINDS, WHITE, type Kind } from '../../../domain/world/land'
import { seedFrom } from '../../../domain/world/noise'
import { isWinter } from '../../../domain/world/sun'
import type { SeaHint } from '../../../domain/world/wild'
import { paced } from '../../../domain/world/work'
import type { OverlandPlaceView, VillageView, WorldCatalog } from '../../../generated/contracts'
import { countsFor } from '../../../platform/diagnostics/resources'
import { breathe, bytesIn, letGo } from '../art/canvas'
import { FAMOUS } from '../art/famous'
import { isLandmark } from '../art/landmarks'
import { sightThingFor } from '../art/things'
import { freeAround, landAround } from '../overland/around'
import { localLooks } from '../overland/local'
import { globeNow } from '../overland/project'
import { raiseScenery, type Scenery, type SceneryPlan } from './scenery'

/** Villages from before there was a world around them do not know which land they lie in. */
const readLand = ({ land }: Record<string, unknown>): Kind | 'sea' | null => land === 'sea' || (KINDS as readonly unknown[]).includes(land) ? land as Kind | 'sea' : null

function readSea(flavor: Record<string, unknown>): SeaHint | null {
  const raw = flavor.sea
  if (!raw || typeof raw !== 'object') return null
  const { dx, dy, near } = raw as Record<string, unknown>
  if (typeof dx !== 'number' || typeof dy !== 'number') return null
  return { dx, dy, near: typeof near === 'number' ? near : 0.4 }
}

function readProps(flavor: Record<string, unknown>): Record<string, string> {
  const raw = flavor.props
  if (!raw || typeof raw !== 'object') return {}
  const out: Record<string, string> = {}
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof v === 'string') out[k] = v
  }
  return out
}

/** What a village, sight, or wilderness flag looks like right now, or would look like with one more thing built. `places` are the ones
 * on the map, some of which hold the brambles back; without them all of the land around is taken for free. */
export function sceneryPlan(village: VillageView, catalog: WorldCatalog, now: Date, places: readonly Pick<OverlandPlaceView, 'lat' | 'lon' | 'reachKm'>[] | null, planned?: { slotId: string; tier: number; archetypeId?: string }): SceneryPlan {
  const { look } = village
  const template = catalog.templates.templates.find(entry => entry.id === village.templateId)
  if (!template) throw new Error(`The village ${village.name} was laid out from a template that is no longer bundled: ${village.templateId}`)
  const standing = new Map(village.buildings.map(building => [building.slotId, building]))
  const seed = village.seed > 0 ? village.seed % 100000 : seedFrom(village.id) % 100000
  const flavor = (village.flavor ?? {}) as Record<string, unknown>, land = readLand(flavor)
  const at = { lat: village.globeLat, lon: village.globeLon }, around = { kind: land === 'sea' ? null : land, free: places && freeAround(at, places) }
  const snowy = (look.snowy_winter && isWinter(village.globeLat, now)) || (around.kind !== null && WHITE.has(around.kind))
  const slots = template.layout_slots.map(slot => {
    const built = standing.get(slot.slot_id)
    const archetypeId = planned?.slotId === slot.slot_id && planned.archetypeId
      ? planned.archetypeId
      : (built?.archetypeId ?? slot.archetype_id)
    const { tier = 0, cleared: gone = 0, thorns: all = 1 } = built ?? {}
    const closed = archetypeId !== 'lot' && tier < 1 && planned?.slotId !== slot.slot_id
    return {
      slotId: slot.slot_id,
      archetypeId,
      x: slot.x,
      y: slot.y,
      tier: planned?.slotId === slot.slot_id ? planned.tier : Math.max(1, tier),
      ...closed ? { thorns: { gone, all } } : {},
    }
  })

  if (village.kind === 'flag' || village.kind === 'sight') {
    const icon = typeof flavor.icon === 'string' ? flavor.icon : null
    const knownFor = typeof flavor.knownFor === 'string' ? flavor.knownFor : ''
    const hasOpen = village.buildings.some(b => b.tier > 0)
    return {
      setting: template.setting,
      seed,
      look,
      snowy,
      around,
      at,
      wishes: Object.fromEntries(village.wishes.map(({ id, option }) => [id, option])),
      slots,
      wild: {
        kind: land ?? 'temperate',
        high: typeof flavor.high === 'number' ? flavor.high : 0.15,
        sea: readSea(flavor),
        river: typeof flavor.river === 'number' ? flavor.river : 0,
        west: typeof flavor.west === 'boolean' ? flavor.west : village.globeLon < -30,
        props: readProps(flavor),
        ...(village.kind === 'sight' && isLandmark(icon)
          ? { sight: { kind: icon, look: localLooks(catalog.regions.regions)({ lat: village.globeLat, lon: village.globeLon }), warm: Math.abs(village.globeLat) < 30, at: { lat: village.globeLat, lon: village.globeLon } } }
          : { centerpiece: village.kind === 'sight' ? sightThingFor(icon, knownFor, seed) : hasOpen ? 'flag' : undefined }),
      },
    }
  }

  const icon = typeof flavor.icon === 'string' ? flavor.icon : null
  const knownFor = typeof flavor.knownFor === 'string' ? flavor.knownFor : ''
  const hasIndexical = Boolean(village.indexicalProps?.length)
  // A village plaza already has its own well/fountain centerpiece, and dossier villages place grounded indexical props.
  const pickedCenterpiece = !hasIndexical && knownFor ? sightThingFor(icon, knownFor, seed) : null
  const centerpiece = pickedCenterpiece && pickedCenterpiece !== 'well' ? pickedCenterpiece : undefined
  return {
    setting: village.setting ?? template.setting,
    seed,
    ...(typeof flavor.variant === 'number' && flavor.variant > 0 ? { variant: flavor.variant } : {}),
    look,
    snowy,
    around,
    at,
    wishes: Object.fromEntries(village.wishes.map(({ id, option }) => [id, option])),
    slots,
    ...(hasIndexical ? { indexicalProps: village.indexicalProps } : {}),
    ...(centerpiece ? { centerpiece } : {}),
    ...(FAMOUS[village.regionId] ? { famous: FAMOUS[village.regionId] } : {}),
  }
}

/** Everything the drawing depends on, so no village is ever shown another one's. */
export const planKey = (plan: SceneryPlan): string => JSON.stringify([plan.seed, plan.setting, plan.variant ?? 0, plan.snowy, plan.look, plan.wishes, plan.slots, plan.wild ?? null, plan.centerpiece ?? null, plan.famous ?? null, plan.indexicalProps ?? null, plan.around ?? null, plan.at ?? null])

/** The village that is on screen, and the one that it may turn into. */
const KEPT = 2
const drawn = new Map<string, Promise<Scenery>>()
const ready = new Map<Promise<Scenery>, Scenery>()
/** What only this village has, and none of the drawings that others have as well. */
const groundOf = ({ land, waves }: Scenery) => [land, ...waves]
countsFor('village ground', () => [...ready.values()].reduce((sum, scenery) => sum + bytesIn(...groundOf(scenery)), 0))

/** What the map has around a village is only looked up once it is drawn. */
async function raise({ at, around, ...plan }: SceneryPlan): Promise<Scenery> {
  const globe = globeNow()
  return raiseScenery({ ...plan, around: { ...around, land: at && globe ? await paced(landAround(at, globe), breathe) : null } }, breathe)
}

/** Draw a village, or hand over the drawing if it was made a moment ago. The
 * picture in an improvement's plan is the village it leads to, so by the time it
 * is paid for there is nothing left to wait for. */
export function drawVillage(plan: SceneryPlan): Promise<Scenery> {
  const key = planKey(plan)
  const scenery = drawn.get(key) ?? raise(plan)
  drawn.delete(key)
  drawn.set(key, scenery)
  scenery.then(made => { if (drawn.get(key) === scenery) ready.set(scenery, made) }, () => drawn.delete(key))
  for (const [oldest, last] of drawn) if (drawn.size > KEPT) { drawn.delete(oldest); ready.delete(last) }
  return scenery
}

/** Nobody is in any village now, and nothing on the screen shows one: their ground goes at once. */
export function forgetVillages(): void {
  for (const scenery of ready.values()) letGo(...groundOf(scenery))
  drawn.clear()
  ready.clear()
}
