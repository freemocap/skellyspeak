import { layTown, type TownMap, type TownPlan } from '../../../domain/world/town'
import { paced } from '../../../domain/world/work'
import type { RegionLook } from '../../../generated/contracts'
import { toCanvas } from '../art/canvas'
import { groundShadow } from '../art/furniture'
import { paintingGround } from '../art/ground'
import { CLEAR } from '../art/palette'
import { glaze, type Sprite } from '../art/pixels'
import { dressingStage, type StageItem } from '../art/stage'

/** A village drawn and ready to be put on screen. */

export interface Box { left: number; top: number; width: number; height: number }

export interface Thing extends Omit<StageItem, 'frames' | 'glow'> {
  frames: readonly HTMLCanvasElement[]
  glow: HTMLCanvasElement | null
  /** What its picture covers, relative to where it stands. */
  box: Box
}

/** An area of the village, measured like a thing's box from the point it stands on. */
export interface Site extends Pick<Thing, 'x' | 'y' | 'box'> {}

export interface Scenery {
  map: TownMap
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
  /** What can be pressed to visit each plot. */
  signs: ReadonlyMap<string, Site>
  /** Where the work happens when a plot is improved. */
  sites: ReadonlyMap<string, Site>
  /** What is in the air here. */
  air: { snowy: boolean; petals: boolean; leaves: boolean }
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

export interface SceneryPlan extends TownPlan { look: RegionLook; snowy: boolean }

export async function raiseScenery(plan: SceneryPlan, breathe: () => Promise<void>): Promise<Scenery> {
  const { look, seed, snowy } = plan
  const map = layTown(plan)
  await breathe()
  const ground = await paced(paintingGround(map, look, seed, snowy), breathe)
  const items = await paced(dressingStage(map, look, seed, snowy), breathe)
  const bare = toCanvas(ground.land)
  for (const item of items) if (item.shade > 0) castShade(ground.land, item)
  await breathe()
  const measured = new Map<Sprite, Box>()
  const things = items.map((item): Thing => {
    const box = measured.get(item.frames[0]) ?? extent(item.frames[0], item.anchor)
    measured.set(item.frames[0], box)
    return { ...item, frames: item.frames.map(toCanvas), glow: item.glow && toCanvas(item.glow), box }
  })
  const air = { snowy, petals: look.trees.includes('blossom'), leaves: look.trees.includes('maple') }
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
  const signs = areas(map, things, thing => thing.sign)
  const sites = areas(map, things, thing => CENTREPIECES.some(kind => thing.key.startsWith(kind)))
  const lights = things.filter(thing => thing.light > 0)
  const glows = things.filter(thing => thing.glow !== null)
  const smokes = things.filter(thing => thing.smoke !== null)
  const fountains = things.filter(thing => thing.key.startsWith('fountain'))
  const swayers = things.filter(thing => thing.sway > 0 && thing.box.height < 26)
  const veilers = things.filter(thing => thing.box.height > 34)
  return { map, signs, sites: new Map([...signs, ...sites]), land: toCanvas(land), bare, waves: ground.waves.map(toCanvas), waterBounds, things, lights, glows, smokes, fountains, swayers, veilers, air }
}
