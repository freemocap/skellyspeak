import type { Kind } from '../../../domain/world/land'
import { noise2 } from '../../../domain/world/noise'
import type { Tile } from '../../../domain/world/route'
import { postFor } from '../../../domain/world/post'
import { overgrow } from '../../../domain/world/thorns'
import { TILE, layTown, type Plot, type TownMap, type TownPlan } from '../../../domain/world/town'
import { standAt, type Point } from '../../../domain/world/walker'
import { layWild, type SeaHint } from '../../../domain/world/wild'
import { paced } from '../../../domain/world/work'
import type { RegionLook } from '../../../generated/contracts'
import { sheetOf, toCanvas } from '../art/canvas'
import type { CityLook } from '../art/cityscape'
import { groundShadow } from '../art/furniture'
import { paintingGround } from '../art/ground'
import { famous, shapeOf, type Famous } from '../art/famous'
import { framesOf, landmark, type Landmark } from '../art/landmarks'
import { CLEAR } from '../art/palette'
import { glaze, type Sprite } from '../art/pixels'
import { dressingStage, underBrambles, type StageItem } from '../art/stage'
import { thingSprite } from '../art/things'
import { HUSHED, hush } from '../art/thorns'
import { growWilds, type Wilds } from './wilds'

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
  land: HTMLCanvasElement
  /** The same ground before anything stood on it: no shade, for where nothing casts any. */
  bare: HTMLCanvasElement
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
  /** 1 on every tile the brambles have. */
  overgrown: Uint8Array
  /** Where somebody who walks in is headed. */
  entry: Tile
  /** Where whoever is stuck at a closed place is waiting, by the place. */
  stuck: ReadonlyMap<string, Tile>
  /** What lies around it. Around a room there is only the dark. */
  wilds: Wilds | null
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

/** Shade lies on the ground, a little to the right of whatever casts it. */
function castShade(land: Sprite, item: StageItem): void {
  const shade = groundShadow(item.shade, Math.round(item.shade * 0.3) + 2)
  const left = item.x - (shade.width >> 1) + 3
  const top = item.y - (shade.height >> 1)
  for (let y = 0; y < shade.height; y += 1) for (let x = 0; x < shade.width; x += 1) {
    const tone = shade.data[y * shade.width + x]
    if (tone !== CLEAR) glaze(land, left + x, top + y, tone)
  }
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
  sight?: { kind: Landmark; look: CityLook; warm: boolean }
}
/** How tall a sight is where one walks up to it, in pixels. */
const SIGHT_HIGH = 92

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
}
/** As large as it is drawn in its city, in pixels, and in what shares of that where there is less room. */
const GRAND = { wide: 176, high: 150, shares: [1, 0.9, 0.8, 0.7, 0.6] }
const grandHigh = (kind: Famous, share: number) => Math.floor(Math.min(GRAND.high, GRAND.wide / shapeOf(kind).wide) * share)
const grandSizes = (kind: Famous) => GRAND.shares.map(share => { const high = grandHigh(kind, share); return { wide: Math.ceil(high * shapeOf(kind).wide / TILE), high: Math.ceil(high / TILE), share } })
/** What the road out of that village goes by, among its places. */
export const ROAD = 'road'

/** How far the brambles have the land at a pixel, from 0 to 1, with a ragged edge. */
function hold(tiles: Uint8Array, { width, height }: TownMap): (x: number, y: number) => number {
  const has = (x: number, y: number) => tiles[Math.max(0, Math.min(height - 1, y)) * width + Math.max(0, Math.min(width - 1, x))]
  return (x, y) => {
    const u = x / TILE - 0.5 + (noise2(x / 9, y / 9, 71) - 0.5) * 1.4
    const v = y / TILE - 0.5 + (noise2(x / 9, y / 9, 72) - 0.5) * 1.4
    // Out at sea they lose it again.
    const out = Math.max(0, (v + 0.5 - height) / 2)
    if (out >= 1) return 0
    const [left, top] = [Math.floor(u), Math.floor(v)]
    const [across, down] = [u - left, v - top]
    const upper = has(left, top) * (1 - across) + has(left + 1, top) * across
    const lower = has(left, top + 1) * (1 - across) + has(left + 1, top + 1) * across
    return Math.max(0, Math.min(1, (upper * (1 - down) + lower * down - 0.25) / 0.5)) * (1 - out)
  }
}

const ROWS = 24
/** The color goes out of the ground wherever they have it. */
function* fading(pictures: readonly Sprite[], held: (x: number, y: number) => number): Generator<void, void, void> {
  const [{ width, height }] = pictures
  for (let y = 0; y < height; y += 1) {
    if (y % ROWS === 0) yield
    for (let x = 0; x < width; x += 1) {
      const amount = held(x, y) * HUSHED
      if (amount > 0) for (const { data } of pictures) data[y * width + x] = hush(data[y * width + x], amount)
    }
  }
}

/** What is looked through many times a second, picked out once. */
export const pickedOut = (things: readonly Thing[]): Pick<Scenery, 'lights' | 'glows' | 'smokes' | 'fountains' | 'swayers' | 'veilers' | 'brambles'> => ({
  lights: things.filter(thing => thing.light > 0),
  glows: things.filter(thing => thing.glow !== null),
  smokes: things.filter(thing => thing.smoke !== null),
  fountains: things.filter(thing => thing.key.startsWith('fountain')),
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

/** The sight itself, in as many pictures as it moves in. */
function sightStageItem({ kind, look, warm }: NonNullable<WildScenerySpec['sight']>, land: string, seed: number): StageItem {
  const frames = Array.from({ length: framesOf(kind) }, (_, frame) => landmark(kind, SIGHT_HIGH, seed, { look, warm, land, grounded: true }, frame)), [{ width, height }] = frames
  const lamp = kind === 'lighthouse' || kind === 'volcano' || kind === 'ash'
  return { key: `sight-${kind}`, frames, glow: null, x: 0, y: 0, depth: 0, anchor: { x: width >> 1, y: height - 2 }, sway: 0, shade: Math.round(width * 0.5), light: lamp ? 46 : 0, lightRise: lamp ? Math.round(height * 0.78) : 0, bobbing: false, slotId: null, sign: false, smoke: null, flowering: null }
}

export async function raiseScenery(plan: SceneryPlan, breathe: () => Promise<void>): Promise<Scenery> {
  const { seed } = plan
  const sight = plan.wild?.sight ? sightStageItem(plan.wild.sight, plan.wild.kind, seed) : null
  const wildLayout = plan.wild
    ? layWild({
      seed,
      kind: plan.wild.kind,
      high: plan.wild.high,
      sea: plan.wild.sea,
      river: plan.wild.river,
      west: plan.wild.west,
      ...(sight ? { sight: Math.ceil(sight.frames[0].width / TILE) } : {}),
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
  const ground = await paced(paintingGround(map, look, seed, snowy), breathe)
  const has = (x: number, y: number) => tiles[Math.max(0, Math.min(map.height - 1, Math.floor(y / TILE))) * map.width + Math.max(0, Math.min(map.width - 1, Math.floor(x / TILE)))] === 1
  const dressed = await paced(dressingStage(map, look, seed, snowy, plan.wishes), breathe)
  if (wildLayout && plan.wild) {
    // Draw each wilderness traveler's prop right beside their post, plus any sight/flag centerpiece.
    for (const [slotId, propKey] of Object.entries(plan.wild.props)) {
      const post = wildLayout.posts.get(slotId)
      if (!post) continue
      const item = thingStageItem(propKey, (post.x + 2) * TILE + 4, (post.y + 1) * TILE - 2, seed + post.x, slotId)
      if (item) dressed.push(item)
    }
    if (sight && wildLayout.sight) { const y = (wildLayout.sight.y + 1) * TILE; dressed.push({ ...sight, x: (wildLayout.sight.x + 0.5) * TILE, y, depth: y }) }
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
  const items = thickets.length > 0 ? await paced(underBrambles(dressed, thickets, look, has), breathe) : dressed
  const open: Sprite = { ...ground.land, data: ground.land.data.slice() }
  for (const item of items) if (item.shade > 0) castShade(ground.land, item)
  if (thickets.length > 0) await paced(fading([ground.land, open, ...ground.waves], hold(tiles, map)), breathe)
  const bare = sheetOf(open)
  await breathe()
  const measured = new Map<Sprite, Box>()
  const things = items.map((item): Thing => {
    const box = measured.get(item.frames[0]) ?? extent(item.frames[0], item.anchor)
    measured.set(item.frames[0], box)
    return { ...item, frames: item.frames.map(toCanvas), glow: item.glow && toCanvas(item.glow), flowering: item.flowering && toCanvas(item.flowering), box }
  })
  const asleep = map.plots.some(plot => plot.archetypeId === 'plaza' && plot.thorns)
  const air = { snowy, petals: !asleep && look.trees.includes('blossom'), leaves: !asleep && look.trees.includes('maple'), creatures: !asleep }
  const { land } = ground
  let [wLeft, wTop, wRight, wBottom] = [land.width, land.height, -1, -1]
  for (const frame of ground.waves) {
    const { width, height, data } = frame
    for (let y = 0; y < height; y += 1) {
      const row = y * width
      for (let x = 0; x < width; x += 1) {
        if (data[row + x] === CLEAR) continue
        if (x < wLeft) wLeft = x
        if (x > wRight) wRight = x
        if (y < wTop) wTop = y
        if (y > wBottom) wBottom = y
      }
    }
  }
  const waterBounds = wRight < 0 ? null : { left: wLeft, top: wTop, width: wRight - wLeft + 1, height: wBottom - wTop + 1 }
  await breathe()
  const wilds = growWilds(map)
  const signs = areas(map, things, thing => thing.sign)
  // Nobody visits a closed place. They talk with whoever is stuck there.
  for (const { slotId, thorns } of map.plots) if (thorns) signs.delete(slotId)
  // The road out can be walked up to like any other place.
  const exitTile = wildLayout ? wildLayout.exit : map.arrival
  const out: Plot = { slotId: ROAD, archetypeId: ROAD, x: 0, y: 0, tier: 1, door: exitTile, stop: exitTile, foot: standAt(exitTile) }
  signs.set(ROAD, { ...standAt(exitTile), box: { left: -26, top: -30, width: 52, height: 40 } })
  const sites = areas(map, things, thing => CENTREPIECES.some(kind => thing.key.startsWith(kind)))
  const whole = (of: TownMap): TownMap => ({ ...of, plots: [...of.plots, out] })
  const grand = things.find(({ key }) => key.startsWith('famous-')) ?? null
  return { map: whole(map), roam: whole(roam), signs, grand, sites: new Map([...signs, ...sites]), land: sheetOf(land), bare, waves: waterBounds ? ground.waves.map(sheetOf) : [], waterBounds, things, ...pickedOut(things), air, overgrown: tiles, entry, stuck, wilds }
}
