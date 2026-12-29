import { seedFrom } from '../../../domain/world/noise'
import { DOORWAY, layInterior, type Fitting, type RoomRole } from '../../../domain/world/interior'
import { darkness, sunHeight } from '../../../domain/world/sun'
import { TILE } from '../../../domain/world/town'
import type { VillageBuildingView, VillageNpcView, VillageView, WorldCatalog } from '../../../generated/contracts'
import { toCanvas } from '../art/canvas'
import type { Sprite } from '../art/pixels'
import { itemIcon } from '../art/icons'
import { interior } from '../art/interiors'
import { awningCloth } from '../art/wishes'
import { guestsIn, type Sitting } from './guests'
import { extent, pickedOut, type Scenery, type Site, type Thing } from './scenery'

/** What there is to see inside a building of a village at this moment. */
export interface RoomPlan { role: RoomRole; slotId: string; seed: number; night: boolean; goods: readonly string[]; props: readonly Fitting[]; cat: string | null; cloth: string | undefined; served: readonly string[]; guests: readonly Sitting[] }

/** How many of the shop's goods fit on the shelf in the room; the newest are on it. */
const SHELF = 4

/** `served` is what the learner has ordered since they came in. */
export function roomPlan(role: RoomRole, building: VillageBuildingView, village: VillageView, catalog: WorldCatalog, host: VillageNpcView | undefined, now: Date, served: readonly string[] = []): RoomPlan {
  const wishes = Object.fromEntries(village.wishes.map(({ id, option }) => [id, option]))
  return {
    role, slotId: building.slotId, seed: seedFrom(village.id) % 1000, night: darkness(sunHeight(village.globeLat, village.globeLon, now)) > 0.6,
    goods: role === 'shop' ? catalog.templates.shop_items.filter(item => item.required_shop_tier <= building.tier).map(item => item.id).slice(-SHELF) : [],
    props: (host?.room?.shows ?? []) as readonly Fitting[], served, guests: guestsIn(village, building.slotId),
    cat: role === 'home' ? wishes.cat ?? null : null, cloth: role === 'shop' ? awningCloth(wishes) : undefined,
  }
}
export const roomKey = (plan: RoomPlan): string => JSON.stringify(plan)

/** Draws a room, in the shape of a very small village: its things are places to walk up to. */
export function raiseRoom(plan: RoomPlan, village: VillageView, catalog: WorldCatalog): Scenery {
  const { role, goods, props, cat, cloth, served, guests } = plan
  const { look } = village
  const laid = layInterior(role, { goods, props, cat: cat !== null, served, guests })
  const category = (id: string) => catalog.templates.shop_items.find(item => item.id === id)?.category ?? ''
  const drawn = interior(role, laid, {
    look: cloth ? { ...look, accents: [cloth as typeof look.accents[number], ...look.accents.slice(1)] } : look, seed: plan.seed, night: plan.night,
    goods: goods.map(id => itemIcon(id, category(id))),
  }, { guests, ...cat ? { cat } : {} })
  // A guest does the same few things over and over, and each picture of it is made once.
  const made = new Map<Sprite, HTMLCanvasElement>()
  const canvasOf = (art: Sprite) => { const canvas = made.get(art) ?? toCanvas(art); made.set(art, canvas); return canvas }
  const things = drawn.items.map((item): Thing => ({ ...item, frames: item.frames.map(canvasOf), glow: null, flowering: null, box: extent(item.frames[0], item.anchor) }))
  const signs = new Map<string, Site>(laid.named.map(({ id, left, top, width, height }) => [id, { x: Math.round(left + width / 2), y: top + height, box: { left: -width / 2, top: -height, width, height } }]))
  const out = laid.map.arrival
  signs.set(DOORWAY, { x: out.x * TILE + TILE / 2, y: (out.y + 1) * TILE, box: { left: -16, top: -20, width: 32, height: 20 } })
  const land = toCanvas(drawn.land)
  return {
    map: laid.map, roam: laid.map, land, whole: { left: 0, top: 0, width: drawn.land.width, height: drawn.land.height }, waves: [], waterBounds: null, things, ...pickedOut(things), signs, sites: signs, air: { snowy: false, petals: false, leaves: false, creatures: false },
    overgrown: new Uint8Array(laid.map.width * laid.map.height), held: new Uint8Array(laid.map.width * laid.map.height), entry: laid.entry, stuck: new Map(),
    indoors: { keeper: laid.keeper, meet: laid.meet, seated: new Map(laid.seated.map(({ id, x, y, flip, stop }) => [id, { at: { x, y }, looksLeft: flip, stop }])) },
  }
}
