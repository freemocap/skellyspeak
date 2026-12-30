import { noise2 } from '../../../domain/world/noise'
import type { Placed, Plot, TownMap } from '../../../domain/world/town'
import type { RegionLook } from '../../../generated/contracts'
import { building, vacantLot, type Building, type BuildingKind, type BuildingLook } from './buildings'
import { plant, type PlantKind } from './flora'
import * as furniture from './furniture'
import type { Prop } from './furniture'
import type { Thicket } from '../../../domain/world/thorns'
import { CLEAR, RAMPS } from './palette'
import { at, put, shade, type Sprite } from './pixels'
import { climbers, creeper, hushed, overlay, thicket } from './thorns'
import { awningCloth, chosenCrop, wished, type Wishes } from './wishes'

/** One thing standing on the ground, ready to be drawn in order of `y`. */
export interface StageItem {
  key: string
  frames: readonly Sprite[]
  glow: Sprite | null
  x: number
  y: number
  /** Where it comes in the order of drawing, farthest from the viewer first: usually its foot. */
  depth: number
  anchor: { x: number; y: number }
  /** How far the top bends in the wind, in pixels. */
  sway: number
  /** Width of the soft shade it casts on the ground; 0 casts none. */
  shade: number
  /** Radius of the light it throws after dark; 0 throws none. */
  light: number
  lightRise: number
  bobbing: boolean
  /** The plot it belongs to, if any. */
  slotId: string | null
  /** Whether pressing it means visiting that plot: the house itself, the notice
   * board of the square, the fence and gate of the garden. */
  sign: boolean
  smoke: { x: number; y: number } | null
  /** For a bramble: the flowering hedge it turns into before it lets go. */
  flowering: Sprite | null
}

const PLACES: Record<string, BuildingKind> = { shop: 'shop', home: 'home', cafe: 'cafe', workshop: 'workshop', welcome: 'welcome', gym: 'gym' }

export function buildingLook(look: RegionLook, archetypeId: string, order: number): BuildingLook {
  // One dome is a landmark; four in a row is a pattern.
  const roof = look.roof === 'dome' && archetypeId !== 'cafe' && archetypeId !== 'home' ? 'flat' : look.roof
  return {
    wall: look.wall, roof, roofPaint: look.roof_paint, frame: look.frame, arched: look.arched, chimney: look.chimneys,
    paint: look.paints[order % look.paints.length], accent: look.accents[order % look.accents.length],
  }
}

/** Snow lying on every upward face of a finished picture. */
export function snowed(source: Sprite, seed: number, depth: number): Sprite {
  const result: Sprite = { width: source.width, height: source.height, data: source.data.slice() }
  for (let x = 0; x < source.width; x += 1) {
    let run = -1
    for (let y = 0; y < source.height; y += 1) {
      if (at(source, x, y) === CLEAR) { run = -1; continue }
      run += 1
      if (run === 0) continue
      const drift = depth * (0.6 + noise2(x / 4, 2, seed) * 0.8)
      if (run > drift || y > source.height - 24) { if (run > depth * 1.5) break; continue }
      put(result, x, y, shade(RAMPS.snow, 0.98 - (run / drift) * 0.46))
    }
  }
  return result
}

/** The picture for one building plot at one tier; also used for the upgrade panel. */
export function plotBuilding(plot: Pick<Plot, 'archetypeId'>, tier: number, look: RegionLook, order: number, seed: number, snowy: boolean, wishes: Wishes = {}): Building | null {
  const kind = PLACES[plot.archetypeId]
  if (tier < 1 || plot.archetypeId === 'lot') return vacantLot(seed + order, RAMPS[look.frame])
  if (!kind) return null
  const cloth = kind === 'shop' ? awningCloth(wishes) : undefined
  const drawn = building(kind, tier, { ...buildingLook(look, plot.archetypeId, order), ...cloth ? { accent: cloth } : {} }, seed + order)
  return snowy ? { ...drawn, art: snowed(drawn.art, seed + order, 9) } : drawn
}

const LANDMARKS = { tree: 1.15, fruit: 0.86 }
const GARDEN_SIGNS: ReadonlySet<Placed['kind']> = new Set(['fence', 'post', 'trellis', 'greenhouse'])

/** Pictures repeat: a village has a handful of tree shapes, not one per tree. */
const VARIETY = 9

/** What stands at a point of the land around, wherever the village no longer has a say in that. */
export type Outside = (x: number, y: number) => { trees: RegionLook['trees']; snowy: boolean } | null

/** Stands everything up, one thing at a time, nearest the viewer last. */
export function* dressingStage(map: TownMap, look: RegionLook, seed: number, snowy: boolean, wishes: Wishes = {}, outside?: Outside): Generator<void, StageItem[], void> {
  const cache = new Map<string, Prop>()
  const cached = (key: string, draw: () => Prop): Prop => {
    const known = cache.get(key)
    if (known) return known
    const made = draw()
    cache.set(key, made)
    return made
  }
  const growing = (kind: PlantKind, variant: number, size: number, white = snowy) => cached(`${kind}-${variant % VARIETY}-${size}-${white}`, () => {
    const art = plant(kind, seed + (variant % VARIETY) * 17, size, white)
    return { art, glow: null, anchor: { x: Math.floor(art.width / 2), y: art.height - 2 } }
  })
  const items: StageItem[] = []
  const garden = map.plots.find(plot => plot.archetypeId === 'garden')?.slotId ?? null
  const add = (prop: Placed, art: Prop, extra: Partial<StageItem> = {}) => items.push({
    key: `${prop.kind}-${prop.x}-${prop.y}`, frames: [art.art], glow: art.glow, x: prop.x, y: prop.y, depth: prop.y, anchor: art.anchor,
    sway: 0, shade: 0, light: 0, lightRise: 0, bobbing: false, slotId: prop.slotId, smoke: null, flowering: null,
    sign: prop.kind === 'board' || (prop.slotId === garden && GARDEN_SIGNS.has(prop.kind)), ...extra,
  })
  const accent = RAMPS[look.accents[0]]
  const second = RAMPS[look.accents[look.accents.length - 1]]
  const roofing = RAMPS[look.roof_paint]
  for (const prop of map.props) {
    yield
    const land = outside?.(prop.x, prop.y) ?? { trees: look.trees, snowy }, white = land.snowy
    switch (prop.kind) {
      case 'tree': {
        const kind = land.trees[prop.variant % land.trees.length]
        const size = [0.92, 1.04, LANDMARKS.tree][Math.floor(prop.variant / 7) % 3]
        const art = growing(kind, prop.variant, size, white)
        add(prop, art, { sway: kind === 'cactus' ? 0 : 1, shade: Math.round(art.art.width * 0.62) })
        break
      }
      case 'fruit': add(prop, growing('citrus', prop.variant, LANDMARKS.fruit), { sway: 1, shade: 20 }); break
      case 'bush': { const art = growing(look.shrubs[prop.variant % look.shrubs.length], prop.variant, 1, white); add(prop, art, { shade: Math.round(art.art.width * 0.7) }); break }
      case 'flowers': if (!white) add(prop, growing('flowers', prop.variant, 1, false), { sway: 0.6 }); break
      case 'reeds': add(prop, growing('reeds', prop.variant, 1), { sway: 1 }); break
      case 'rock': add(prop, cached(`rock-${prop.variant % 7}`, () => furniture.rock(prop.variant % 7, RAMPS[look.cliff])), { shade: 14 }); break
      case 'lamp': add(prop, look.lamp === 'paper' ? cached('lantern', () => furniture.paperLantern(accent)) : cached('lamp', furniture.lamp), { shade: 8, light: 46, lightRise: look.lamp === 'paper' ? 26 : 34 }); break
      case 'bench': add(prop, cached('bench', furniture.bench), { shade: 28 }); break
      case 'board': add(prop, cached('board', furniture.noticeBoard), { shade: 26 }); break
      case 'well': add(prop, cached('well', () => furniture.well(roofing)), { shade: 34 }); break
      case 'fountain': {
        const frames = [0, 1, 2, 3].map(frame => furniture.fountain(frame, RAMPS[look.stone]))
        add(prop, frames[0], { frames: frames.map(frame => frame.art), shade: 62 })
        break
      }
      case 'pavilion': add(prop, cached('pavilion', () => furniture.pavilion(roofing, accent)), { shade: 104, light: 70, lightRise: 40 }); break
      case 'flag': {
        const frames = [0, 1, 2, 3].map(frame => furniture.flagpole(prop.variant < 0 ? accent : second, frame))
        add(prop, frames[0], { frames: frames.map(frame => frame.art), shade: 8 })
        break
      }
      case 'table': add(prop, cached(`table-${prop.variant % 2}`, () => furniture.cafeTable(prop.variant % 2 ? second : accent)), { shade: 30 }); break
      case 'woodpile': add(prop, cached('woodpile', furniture.woodpile), { shade: 28 }); break
      case 'haystack': add(prop, cached('haystack', furniture.haystack), { shade: 24 }); break
      case 'fence': add(prop, cached('fence', () => furniture.fence(false)), {}); break
      case 'post': add(prop, cached('post', () => furniture.fence(true)), {}); break
      case 'crop': add(prop, cached(`crop-${prop.variant}`, () => { const stage = snowy ? 0 : prop.variant & 3; return chosenCrop(wishes, prop.variant >> 2, stage) ?? furniture.crop(prop.variant >> 2, stage) }), { sway: 0.6 }); break
      case 'trellis': add(prop, cached('trellis', () => furniture.trellis(RAMPS.pink)), {}); break
      case 'greenhouse': add(prop, cached('greenhouse', () => furniture.greenhouse(RAMPS.white)), { shade: 90, light: 60, lightRise: 24 }); break
      case 'boat': add(prop, cached(`boat-${prop.variant}`, () => furniture.boat(prop.variant % 2 ? accent : second, false)), { bobbing: true }); break
      case 'sailboat': add(prop, cached('sailboat', () => furniture.boat(accent, true)), { bobbing: true }); break
      case 'landmark': {
        if (look.landmark === 'lighthouse') add(prop, cached('lighthouse', () => furniture.lighthouse(accent)), { shade: 40, light: 90, lightRise: 98 })
        else if (look.landmark === 'windmill') {
          add(prop, cached('windmill', () => furniture.windmill(RAMPS[look.paints[0]], RAMPS.thatch)), { shade: 44 })
          const turning = Array.from({ length: 10 }, (_, step) => furniture.sails((step / 10) * (Math.PI / 3)))
          add({ ...prop, y: prop.y + 1 }, turning[0], { key: `sails-${prop.x}`, frames: turning.map(turn => turn.art), anchor: { x: 42, y: 42 + 56 } })
        }
        else if (look.landmark === 'pines') for (const [dx, dy] of [[-18, -6], [14, -10], [0, 6]]) {
          const art = growing(look.trees[0], prop.variant + dx + 40, 1.15)
          add({ ...prop, x: prop.x + dx, y: prop.y + dy }, art, { sway: 1, shade: Math.round(art.art.width * 0.62) })
        }
        break
      }
    }
  }
  const ridges = new Map<Plot, number>()
  for (const [order, plot] of map.plots.entries()) {
    yield
    const drawn = plotBuilding(plot, plot.tier, look, order, seed, snowy, plot.thorns ? {} : wishes)
    if (!drawn) continue
    ridges.set(plot, drawn.ridge)
    items.push({
      key: `plot-${plot.slotId}`, frames: [drawn.art], glow: drawn.glow, x: plot.foot.x, y: plot.foot.y, depth: plot.foot.y, anchor: drawn.anchor,
      sway: 0, shade: plot.tier < 1 ? 0 : drawn.half * 2 + 10, light: plot.tier < 1 ? 0 : 58, lightRise: 12, bobbing: false, slotId: plot.slotId, sign: true, smoke: drawn.smoke, flowering: null,
    })
  }
  for (const item of wished(map, wishes, plot => ridges.get(plot) ?? 0)) { yield; items.push(item) }
  return items.sort((a, b) => a.depth - b.depth || a.y - b.y || a.x - b.x)
}

/** Flowers of the region's own colors, where it has any that flowers come in. */
const FLOWERS: ReadonlySet<string> = new Set(['red', 'orange', 'gold', 'violet', 'pink', 'white', 'rose', 'cream'])
export const petalsOf = (look: RegionLook) => [...new Set([...look.accents.filter(name => FLOWERS.has(name)), 'pink', 'gold', 'white'] as const)].slice(0, 3).map(name => RAMPS[name])

/** Everything as it looks under the brambles, with them standing among it. `has` says whether
 * they have the land at a point. A house in there is grown over, dark and cold. */
export function* underBrambles(items: readonly StageItem[], thickets: readonly Thicket[], look: RegionLook, has: (x: number, y: number) => boolean): Generator<void, StageItem[], void> {
  const pale = new Map<Sprite, Sprite>()
  const dulled = (art: Sprite) => { const known = pale.get(art) ?? hushed(art); pale.set(art, known); return known }
  const known = new Map<string, Prop>()
  const drawn = (key: string, draw: () => Prop) => { const made = known.get(key) ?? draw(); known.set(key, made); return made }
  const petals = petalsOf(look)
  const all: StageItem[] = []
  for (const item of items) {
    yield
    // What people come to see is there to be seen.
    if (item.key.startsWith('sight-') || !has(item.x, item.y - 2)) { all.push(item); continue }
    const house = item.key.startsWith('plot-') && item.light > 0
    // Wrap climbing Babel vines onto overgrown houses AND town-square structures (well, fountain, notice board, pavilion).
    const tangled = house || /^(well|fountain|board|pavilion)-/.test(item.key)
    all.push({ ...item, frames: item.frames.map(art => tangled ? overlay(dulled(art), climbers(art, item.x)) : dulled(art)), glow: null, light: 0, smoke: null, sway: 0, sign: item.sign && !house })
  }
  for (const { kind, x, y, variant, flowering } of thickets) {
    yield
    const turn = variant % VARIETY
    const tint = variant % petals.length
    const hedge = () => drawn(`${kind}-${turn}-${tint}`, () => thicket(kind === 'low' ? 'low' : 'high', turn, petals[tint]))
    const bare = kind === 'creeper' ? drawn(`creeper-${turn}`, () => creeper(turn)) : drawn(`${kind}-${turn}`, () => thicket(kind, turn))
    const shown = flowering ? hedge() : bare
    all.push({
      // A creeper lies on the ground, under whatever stands on it.
      key: `bramble-${x}-${y}`, frames: [shown.art], glow: shown.glow, x, y, depth: kind === 'creeper' ? 0 : y, anchor: shown.anchor, sway: 0, shade: kind === 'creeper' ? 0 : Math.round(shown.art.width * 0.7),
      light: 0, lightRise: 0, bobbing: false, slotId: null, sign: false, smoke: null, flowering: kind === 'creeper' ? bare.art : hedge().art,
    })
  }
  return all.sort((a, b) => a.depth - b.depth || a.y - b.y || a.x - b.x)
}
