import { KINDS, WHITE, type At, type Kind } from '../../../domain/world/land'
import { hash2 } from '../../../domain/world/noise'
import { asOnMap, layOutskirts, type Around } from '../../../domain/world/outskirts'
import type { Tile } from '../../../domain/world/route'
import { postFor } from '../../../domain/world/post'
import { overgrow } from '../../../domain/world/thorns'
import { TILE, layTown, type Plot, type TownMap, type TownPlan } from '../../../domain/world/town'
import { standAt, type Point } from '../../../domain/world/walker'
import { layWild, wildLookFor, woodsOf, type SeaHint } from '../../../domain/world/wild'
import { paced } from '../../../domain/world/work'
import type { RegionLook } from '../../../generated/contracts'
import { largeSheetOf, sheetOf, toCanvas } from '../art/canvas'
import type { CityLook } from '../art/cityscape'
import { famous, shapeOf, type Famous } from '../art/famous'
import type { Landmark } from '../art/landmarks'
import { CLEAR } from '../art/palette'
import { at, type Sprite } from '../art/pixels'
import { lifted, sightScene, type Piece } from '../art/sights'
import type { Drawn } from '../art/sights/heap'
import { dressingStage, underBrambles, type Outside, type StageItem } from '../art/stage'
import { thingSprite } from '../art/things'
import type { Rising } from './camera'
import { landOrder } from './land'
import { layLand } from './land-worker'

/** A village drawn and ready to be put on screen. */

export interface Box { left: number; top: number; width: number; height: number }

export interface Thing extends Omit<StageItem, 'frames' | 'glow' | 'flowering'> {
  frames: readonly HTMLCanvasElement[]
  glow: HTMLCanvasElement | null
  /** What a bramble turns into before it lets go; null for everything else. */
  flowering: HTMLCanvasElement | null
  /** What its picture covers, relative to where it stands. */
  box: Box
}

/** An area of the village, measured like a thing's box from the point it stands on. */
export interface Site extends Pick<Thing, 'x' | 'y' | 'box'> {}

export interface Scenery {
  /** The village as the people in it can walk it. */
  map: TownMap
  /** The same for the learner, whom no bramble can hold. */
  roam: TownMap
  /** The building that the whole world knows this city by. */
  grand?: Site | null
  /** What rises behind the clearing of a sight, which whoever stands before it has to see. */
  high?: Rising | null
  /** The ground, village and country, with all the shade that lies on it. */
  land: HTMLCanvasElement
  /** Where that lies, counted from the corner of the village. For a room it is the room. */
  whole: Box
  /** What moves of the water in the village itself, from its corner on. */
  waves: readonly HTMLCanvasElement[]
  /** Tight world-pixel bounds of animated water pixels, or null when no waves exist. */
  waterBounds: Box | null
  /** Farthest from the viewer first. */
  things: readonly Thing[]
  /** Pre-filtered subsets so per-frame and 120ms scans skip irrelevant props. */
  lights: readonly Thing[]
  glows: readonly Thing[]
  smokes: readonly Thing[]
  fountains: readonly Thing[]
  swayers: readonly Thing[]
  veilers: readonly Thing[]
  brambles: readonly Thing[]
  /** What can be pressed to visit each plot. */
  signs: ReadonlyMap<string, Site>
  /** Where the work happens when a plot is improved. */
  sites: ReadonlyMap<string, Site>
  /** What is in the air here. */
  air: { snowy: boolean; petals: boolean; leaves: boolean; creatures: boolean }
  /** 1 on every tile the brambles have, in the village and in all of the land. */
  overgrown: Uint8Array
  held: Uint8Array
  /** Where somebody who walks in is headed. */
  entry: Tile
  /** Where whoever is stuck at a closed place is waiting, by the place. */
  stuck: ReadonlyMap<string, Tile>
  /** Set for a room: where whoever it belongs to stands, and where to stand to talk with them. The same for everybody
   * who sits at a table, whom the picture of the room has already. */
  indoors?: { keeper: Tile; meet: Tile; seated: ReadonlyMap<string, { at: Point; looksLeft: boolean; stop: Tile }> }
}

/** The part of a picture that has anything in it, measured from its foot. */
export function extent(art: Sprite, anchor: { x: number; y: number }): Box {
  let [left, top, right, bottom] = [art.width, art.height, -1, -1]
  art.data.forEach((tone, index) => {
    if (tone === CLEAR) return
    const x = index % art.width
    const y = (index - x) / art.width
    left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y)
  })
  return right < 0 ? { left: 0, top: 0, width: 0, height: 0 } : { left: left - anchor.x, top: top - anchor.y, width: right - left + 1, height: bottom - top + 1 }
}

/** Everything in a group, as one area standing on the group's lowest point. */
function around(things: readonly Thing[]): Site {
  const left = Math.min(...things.map(thing => thing.x + thing.box.left))
  const right = Math.max(...things.map(thing => thing.x + thing.box.left + thing.box.width))
  const top = Math.min(...things.map(thing => thing.y + thing.box.top))
  const bottom = Math.max(...things.map(thing => thing.y + thing.box.top + thing.box.height))
  const [x, y] = [Math.round((left + right) / 2), Math.max(...things.map(thing => thing.y))]
  return { x, y, box: { left: left - x, top: top - y, width: right - left, height: bottom - top } }
}

function areas(map: TownMap, things: readonly Thing[], belongs: (thing: Thing) => boolean): Map<string, Site> {
  return new Map(map.plots.flatMap(({ slotId }) => {
    const group = things.filter(thing => thing.slotId === slotId && belongs(thing))
    return group.length > 0 ? [[slotId, around(group)] as const] : []
  }))
}

const CENTREPIECES = ['well', 'fountain', 'plot']

export interface WildScenerySpec {
  kind: Kind | 'sea'
  high: number
  sea: SeaHint | null
  river: number
  west: boolean
  /** Prop keys from `art/things.ts` keyed by `slotId`. */
  props: Readonly<Record<string, string>>
  /** Centerpiece prop key drawn near the clearing center (for planted flags). */
  centerpiece?: string
  /** What there is to see: it stands behind the clearing, as large as a hill. */
  sight?: { kind: Landmark; look: CityLook; warm: boolean; at: At }
}
/** `wishes` is what the learner has decided for people here, as phrases of the phrasebook. */
export interface SceneryPlan extends TownPlan {
  look: RegionLook
  snowy: boolean
  wishes: Readonly<Record<string, string>>
  /** Present for wilderness flags (`kind === 'flag'`) and scenic sights (`kind === 'sight'`). */
  wild?: WildScenerySpec
  /** Distinctive village craft prop drawn beside the square when known. */
  centerpiece?: string
  /** What the whole world knows this city by. */
  famous?: Famous
  /** What the map has here. */
  around?: Around
  /** Where on the globe it lies. */
  at?: At
}
/** As large as it is drawn in its city, in pixels, and in what shares of that where there is less room. */
const GRAND = { wide: 176, high: 150, shares: [1, 0.9, 0.8, 0.7, 0.6] }
const grandHigh = (kind: Famous, share: number) => Math.floor(Math.min(GRAND.high, GRAND.wide / shapeOf(kind).wide) * share)
const grandSizes = (kind: Famous) => GRAND.shares.map(share => { const high = grandHigh(kind, share); return { wide: Math.ceil(high * shapeOf(kind).wide / TILE), high: Math.ceil(high / TILE), share } })
/** What the road out of that village goes by, among its places. */
export const ROAD = 'road'

/** What is looked through many times a second, picked out once. */
export const pickedOut = (things: readonly Thing[]): Pick<Scenery, 'lights' | 'glows' | 'smokes' | 'fountains' | 'swayers' | 'veilers' | 'brambles'> => ({
  lights: things.filter(thing => thing.light > 0),
  glows: things.filter(thing => thing.glow !== null),
  smokes: things.filter(thing => thing.smoke !== null),
  fountains: things.filter(({ key }) => key.startsWith('fountain') || key === 'sight-spray'),
  swayers: things.filter(thing => thing.sway > 0 && thing.box.height < 26),
  veilers: things.filter(thing => !thing.flowering && thing.box.height > 34),
  // Brambles are seen through only right around the learner.
  brambles: things.filter(thing => thing.flowering !== null && thing.depth > 0),
})

function thingStageItem(kind: string, x: number, y: number, seed: number, slotId: string | null): StageItem | null {
  const art = thingSprite(kind, seed)
  if (!art) return null
  return {
    key: `thing-${kind}-${x}-${y}`,
    frames: art.frames,
    glow: null,
    x,
    y,
    depth: y,
    anchor: { x: art.ax, y: art.ay },
    sway: 0,
    shade: Math.max(12, Math.round(art.frames[0].width * 0.55)),
    light: 0,
    lightRise: 0,
    bobbing: false,
    slotId,
    sign: false,
    smoke: null,
    flowering: null,
  }
}

/** One of the things that a sight is made of. `edge` is the middle of the front edge of its ground. */
function sightPiece({ key, x, back, up = 0, behind = back, draw, sway = 0, shade = 0, light = 0, rise = 0, bobbing = false, smoke }: Piece, edge: Point): StageItem {
  const made = draw(), pictures: readonly Drawn[] = 'art' in made ? [made] : made, [{ ax, ay, glow }] = pictures
  return { key: `sight-${key}`, frames: pictures.map(({ art }) => art), glow: glow ?? null, x: Math.round(edge.x + x), y: Math.round(edge.y - back) - lifted(up), depth: edge.y - behind, anchor: { x: ax, y: ay }, sway, shade, light, lightRise: rise, bobbing, slotId: null, sign: false, smoke: smoke ?? null, flowering: null }
}

export async function raiseScenery(plan: SceneryPlan, breathe: () => Promise<void>): Promise<Scenery> {
  const { seed } = plan
  const scene = plan.wild?.sight ? sightScene(plan.wild.sight.kind, { ...plan.wild.sight, land: plan.wild.kind, snowy: plan.wild.kind === 'ice' || plan.wild.kind === 'snowcap', trees: wildLookFor({ ...plan.wild, seed }).trees, seed }) : null
  const wildLayout = plan.wild
    ? layWild({
      seed,
      kind: plan.wild.kind,
      high: plan.wild.high,
      sea: plan.wild.sea,
      river: plan.wild.river,
      west: plan.wild.west,
      ...(scene ? { sight: scene } : {}),
      slots: plan.slots,
    })
    : null
  const look = wildLayout ? wildLayout.look : plan.look
  const snowy = wildLayout ? wildLayout.snowy : plan.snowy
  const laid = wildLayout ? wildLayout.map : layTown({ ...plan, ...plan.famous ? { grand: grandSizes(plan.famous) } : {} })
  const stuck = wildLayout
    ? new Map(laid.plots.flatMap(plot => {
      const post = wildLayout.posts.get(plot.slotId)
      return plot.thorns && post ? [[plot.slotId, post] as const] : []
    }))
    : new Map(laid.plots.flatMap(plot => plot.thorns ? [[plot.slotId, postFor(laid, plot)] as const] : []))
  const { map, roam, thickets: all, tiles, entry } = overgrow(laid, seed, stuck)
  // Their letters glow in the dark, and none may be seen through a building that they stand behind.
  const { grand: stood } = laid
  const thickets = stood ? all.filter(({ x, y }) => y >= stood.y * TILE || y < (stood.y - stood.high) * TILE || Math.abs(x - (stood.x + 0.5) * TILE) > (stood.wide / 2 + 1) * TILE) : all
  await breathe()
  const country = layOutskirts(map, tiles, seed, thickets, plan.around, wildLayout?.beyond), { width: across, height: down } = country.map
  const whole: Box = { left: -country.left * TILE, top: -country.top * TILE, width: across * TILE, height: down * TILE }
  const has = (x: number, y: number) => country.held[Math.max(0, Math.min(down - 1, Math.floor(y / TILE) + country.top)) * across + Math.max(0, Math.min(across - 1, Math.floor(x / TILE) + country.left))] === 1
  await breathe()
  let high: Rising | null = null
  const { onMap } = country
  // Not all trees change at the same distance.
  const outside: Outside | undefined = onMap && !wildLayout ? (x, y) => {
    if (asOnMap(x / TILE - 0.5, y / TILE - 1, map, seed) <= 0.3 + hash2(x, y, seed + 421) * 0.4) return null
    const kind = KINDS[onMap.kinds[Math.max(0, Math.min(down - 1, Math.floor((y - 1) / TILE) + country.top)) * across + Math.max(0, Math.min(across - 1, Math.floor(x / TILE) + country.left))]]
    return { trees: woodsOf(kind).trees, snowy: WHITE.has(kind) }
  } : undefined
  let dressed = await paced(dressingStage({ ...map, props: [...map.props, ...country.map.props] }, look, seed, snowy, plan.wishes, outside), breathe)
  if (wildLayout && plan.wild) {
    // Draw each wilderness traveler's prop right beside their post, plus any sight/flag centerpiece.
    for (const [slotId, propKey] of Object.entries(plan.wild.props)) {
      const post = wildLayout.posts.get(slotId)
      if (!post) continue
      const item = thingStageItem(propKey, (post.x + 2) * TILE + 4, (post.y + 1) * TILE - 2, seed + post.x, slotId)
      if (item) dressed.push(item)
    }
    if (scene && wildLayout.sight) {
      const edge = { x: (wildLayout.sight.x + 0.5) * TILE, y: (wildLayout.sight.y + 1) * TILE }
      const made: StageItem[] = []
      for (const piece of scene.pieces) { made.push(sightPiece(piece, edge)); await breathe() }
      high = { ...edge, tall: Math.max(...made.map(({ y, anchor }) => edge.y - y + anchor.y)) }
      // Of a tree right behind a mountain only the top would show, as if it stood on its peak.
      const covers = ({ x, y, depth }: StageItem) => made.some(one => one.depth > depth && at(one.frames[0], x - one.x + one.anchor.x, y - one.y + one.anchor.y - 2) !== CLEAR)
      dressed = [...dressed.filter(item => !covers(item)), ...made]
    }
    if (plan.wild.centerpiece) {
      const mid = wildLayout.middle
      const item = thingStageItem(plan.wild.centerpiece, (mid.x + 2) * TILE, (mid.y - 1) * TILE, seed + 19, null)
      if (item) dressed.push(item)
    }
    dressed.sort((a, b) => a.depth - b.depth)
  } else if (plan.centerpiece && plan.centerpiece !== 'well') {
    const plaza = map.plots.find(p => p.archetypeId === 'plaza')
    if (plaza && !plaza.thorns) {
      const item = thingStageItem(plan.centerpiece, (plaza.door.x + 3) * TILE, (plaza.door.y + 1) * TILE, seed + 23, plaza.slotId)
      if (item) {
        dressed.push(item)
        dressed.sort((a, b) => a.depth - b.depth)
      }
    }
  }
  if (laid.indexicalProps?.length) {
    let added = false
    for (let i = 0; i < laid.indexicalProps.length; i += 1) {
      const prop = laid.indexicalProps[i]
      const item = thingStageItem(prop.kind, prop.x, prop.y, seed + i + 31, null)
      if (item) { dressed.push(item); added = true }
    }
    if (added) dressed.sort((a, b) => a.depth - b.depth)
  }
  if (plan.famous && laid.grand) {
    const art = famous(plan.famous, grandHigh(plan.famous, laid.grand.share)), y = laid.grand.y * TILE
    dressed.push({ key: `famous-${plan.famous}`, frames: [art], glow: null, x: (laid.grand.x + (laid.grand.wide % 2 ? 0.5 : 0)) * TILE, y, depth: y, anchor: { x: art.width >> 1, y: art.height - 2 }, sway: 0, shade: Math.round(art.width * 0.9), light: Math.round(Math.max(art.width, art.height) * 0.5), lightRise: Math.round(art.height * 0.24), bobbing: false, slotId: null, sign: false, smoke: null, flowering: null })
    dressed.sort((a, b) => a.depth - b.depth)
  }
  const overrun = country.thickets.length > 0
  const items = overrun ? await paced(underBrambles(dressed, country.thickets, look, has), breathe) : dressed
  const painted = layLand(landOrder(country, map, { look, seed, snowy, overrun, shades: items.flatMap(({ x, y, shade }) => shade > 0 ? [{ x, y, shade }] : []) }), breathe)
  await breathe()
  const measured = new Map<Sprite, Box>()
  const things = items.map((item): Thing => {
    const box = measured.get(item.frames[0]) ?? extent(item.frames[0], item.anchor)
    measured.set(item.frames[0], box)
    return { ...item, frames: item.frames.map(toCanvas), glow: item.glow && toCanvas(item.glow), flowering: item.flowering && toCanvas(item.flowering), box }
  })
  const asleep = map.plots.some(plot => plot.archetypeId === 'plaza' && plot.thorns)
  const air = { snowy, petals: !asleep && look.trees.includes('blossom'), leaves: !asleep && look.trees.includes('maple'), creatures: !asleep }
  const signs = areas(map, things, thing => thing.sign)
  // Nobody visits a closed place. They talk with whoever is stuck there.
  for (const { slotId, thorns } of map.plots) if (thorns) signs.delete(slotId)
  // The road out can be walked up to like any other place.
  const exitTile = wildLayout ? wildLayout.exit : map.arrival
  const out: Plot = { slotId: ROAD, archetypeId: ROAD, x: 0, y: 0, tier: 1, door: exitTile, stop: exitTile, foot: standAt(exitTile) }
  signs.set(ROAD, { ...standAt(exitTile), box: { left: -26, top: -30, width: 52, height: 40 } })
  const sites = areas(map, things, thing => CENTREPIECES.some(kind => thing.key.startsWith(kind)))
  const withRoad = (of: TownMap): TownMap => ({ ...of, plots: [...of.plots, out] })
  const grand = things.find(({ key }) => key.startsWith('famous-')) ?? null
  const { land, waves, waterBounds } = await painted
  return { map: withRoad(map), roam: withRoad(roam), signs, grand, high, sites: new Map([...signs, ...sites]), land: await largeSheetOf(land, breathe), whole, waves: waterBounds ? waves.map(sheetOf) : [], waterBounds, things, ...pickedOut(things), air, overgrown: tiles, held: country.held, entry, stuck }
}
