import { hash2 } from '../../../domain/world/noise'
import { TILE } from '../../../domain/world/town'
import type { Point } from '../../../domain/world/walker'
import type { Scenery, Thing } from './scenery'

/** A village on its way from how it was to how it is. The change begins at one point and runs
 * outward: each bramble flowers as it is reached and then lets go, the color comes back into
 * whatever stood under it, and what is new springs up. */

export interface Turning {
  x: number
  y: number
  /** Where it comes in the order of drawing. */
  depth: number
  was: Thing | null
  is: Thing | null
  /** Seconds after the beginning at which it is reached. */
  at: number
}

export interface Turn {
  age: number
  /** When the last of it is done. */
  ends: number
  /** Everything there was or is, farthest from the viewer first. */
  things: readonly Turning[]
  /** The ground as far as it has come. */
  land: HTMLCanvasElement
  /** When it reaches a point on the ground. */
  reaches: (at: Point) => number
}

/** World pixels a second. Far out in the country, where nobody lives, it goes faster. */
const PACE = 165
const FAR = { from: 300, pace: 460 }
/** How long a bramble stays in flower, and how long it then takes to sink away. */
export const FLOWERING = 0.6
export const SINKING = 0.42
/** The ground changes in squares this large. */
const PATCH = 8

interface Patch { x: number; y: number; at: number }
const waiting = new WeakMap<Turn, { patches: Patch[]; next: number; from: HTMLCanvasElement }>()

export function turnFrom(was: Scenery, is: Scenery, from: Point): Turn {
  const reaches = ({ x, y }: Point) => { const far = Math.hypot(x - from.x, (y - from.y) * 1.2); return Math.min(far, FAR.from) / PACE + Math.max(0, far - FAR.from) / FAR.pace }
  const after = new Map(is.things.map(thing => [thing.key, thing]))
  const before = new Set(was.things.map(thing => thing.key))
  const moment = (thing: Thing) => reaches(thing) + hash2(thing.x, thing.y, 7) * 0.16
  const things: Turning[] = [
    ...was.things.map(thing => ({ x: thing.x, y: thing.y, depth: thing.depth, was: thing, is: after.get(thing.key) ?? null, at: moment(thing) })),
    ...is.things.filter(thing => !before.has(thing.key)).map(thing => ({ x: thing.x, y: thing.y, depth: thing.depth, was: null, is: thing, at: moment(thing) + 0.3 })),
  ].sort((a, b) => a.depth - b.depth || a.y - b.y || a.x - b.x)

  const land = document.createElement('canvas')
  land.width = was.land.width
  land.height = was.land.height
  land.getContext('2d')?.drawImage(was.land, 0, 0)
  const { left, top, width: wide, height: high } = is.whole, [width, height] = [wide / TILE, high / TILE]
  /** Whether anything near this tile has changed hands. */
  const changed = (tx: number, ty: number) => {
    for (let y = Math.max(0, ty - 2); y <= Math.min(height - 1, ty + 2); y += 1) for (let x = Math.max(0, tx - 2); x <= Math.min(width - 1, tx + 2); x += 1)
      if (was.held[y * width + x] !== is.held[y * width + x]) return true
    return false
  }
  const patches: Patch[] = []
  for (let ty = 0; ty < height; ty += 1) for (let tx = 0; tx < width; tx += 1) if (changed(tx, ty))
    for (let y = ty * TILE; y < (ty + 1) * TILE; y += PATCH) for (let x = tx * TILE; x < (tx + 1) * TILE; x += PATCH) patches.push({ x, y, at: reaches({ x: x + left, y: y + top }) + hash2(x, y, 11) * 0.34 })
  patches.sort((a, b) => a.at - b.at)
  const last = things.reduce((most, { was: old, is: now, at }) => old === now || (old && now && !old.flowering) ? most : Math.max(most, at), 0)
  const turn: Turn = { age: 0, ends: Math.max(last + FLOWERING + SINKING, patches.at(-1)?.at ?? 0), things, land, reaches }
  waiting.set(turn, { patches, next: 0, from: is.land })
  return turn
}

/** Moves it on, and hands over whatever was reached in this moment. */
export function carryOn(turn: Turn, seconds: number): Turning[] {
  const before = turn.age
  turn.age += seconds
  const ground = waiting.get(turn)!
  const paper = turn.land.getContext('2d')
  while (ground.next < ground.patches.length && ground.patches[ground.next].at <= turn.age) {
    const { x, y } = ground.patches[ground.next++]
    paper?.drawImage(ground.from, x, y, PATCH, PATCH, x, y, PATCH, PATCH)
  }
  return turn.things.filter(({ at }) => at > before && at <= turn.age)
}
