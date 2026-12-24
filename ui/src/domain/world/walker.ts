import { findRoute, type Tile } from './route'
import { TILE, canStand, groundAt, type TownMap } from './town'

/** Moving somebody about a village, along a route or steered by hand. */

export type Heading = 'down' | 'up' | 'left' | 'right'

export interface Point { x: number; y: number }

export interface Walker extends Point {
  heading: Heading
  /** Tiles still to cross, nearest first. */
  route: Tile[]
  /** World pixels a second. */
  pace: number
  /** Distance since last standing still, which drives the stride. */
  walked: number
}

/** How far down a tile somebody's feet are. */
const FOOTING = 11
/** World pixels between one footfall and the next. */
const STRIDE = 7

export const standAt = (tile: Tile): Point => ({ x: tile.x * TILE + TILE / 2, y: tile.y * TILE + FOOTING })
export const tileAt = (at: Point): Tile => ({ x: Math.floor(at.x / TILE), y: Math.floor(at.y / TILE) })

export function newWalker(tile: Tile, pace: number, heading: Heading = 'down'): Walker {
  return { ...standAt(tile), heading, route: [], pace, walked: 0 }
}

/** Which way somebody faces when moving by this much. On a diagonal they keep the
 * heading they had if it still fits, so nobody flickers between two drawings. */
export function headingFor(dx: number, dy: number, was: Heading): Heading {
  if (dx === 0 && dy === 0) return was
  const across: Heading = dx < 0 ? 'left' : 'right'
  const along: Heading = dy < 0 ? 'up' : 'down'
  const lean = Math.abs(dx) - Math.abs(dy)
  if (Math.abs(lean) < 0.35 * Math.max(Math.abs(dx), Math.abs(dy)) && (was === across || was === along)) return was
  return lean > 0 ? across : along
}

/** Which walking frame to show: 0 standing, 1 and 3 the two strides. */
export const strideFrame = (walker: Walker): number => walker.walked === 0 ? 0 : (Math.floor(walker.walked / STRIDE) + 1) % 4

/** The closest tile somebody could stand on, searching outwards from the one asked for. */
export function nearestStand(map: TownMap, wanted: Tile, reach = 8): Tile | null {
  let best: Tile | null = null
  let least = Infinity
  for (let y = wanted.y - reach; y <= wanted.y + reach; y += 1) for (let x = wanted.x - reach; x <= wanted.x + reach; x += 1) {
    const away = Math.hypot(x - wanted.x, y - wanted.y)
    if (away >= least || !canStand(map, x, y)) continue
    best = { x, y }
    least = away
  }
  return best
}

const paved = new Set(['path', 'plaza', 'stairs', 'dock'])

/** Set out for a tile, or for the nearest one that can be stood on. Returns whether
 * there is a way there. Paths are a little quicker than grass, so people use them. */
export function sendTo(map: TownMap, walker: Walker, wanted: Tile): boolean {
  const from = tileAt(walker)
  const goal = nearestStand(map, wanted)
  if (!goal) return false
  const route = findRoute(map.width, map.height, from, goal, (x, y) => canStand(map, x, y) ? (paved.has(groundAt(map, x, y)) ? 1 : 1.25) : Infinity)
  if (!route) return false
  walker.route = route.length > 1 ? route.slice(1) : route
  return true
}

/** Walk the route for a moment. Returns whether they moved. */
export function advance(walker: Walker, seconds: number): boolean {
  let left = walker.pace * seconds
  let moved = 0
  while (left > 0 && walker.route.length > 0) {
    const goal = standAt(walker.route[0])
    const dx = goal.x - walker.x
    const dy = goal.y - walker.y
    const away = Math.hypot(dx, dy)
    if (away <= left) {
      walker.x = goal.x
      walker.y = goal.y
      walker.route.shift()
    } else {
      walker.x += (dx / away) * left
      walker.y += (dy / away) * left
    }
    if (away > 0.01) walker.heading = headingFor(dx, dy, walker.heading)
    moved += Math.min(left, away)
    left -= away
  }
  walker.walked = moved > 0 ? walker.walked + moved : 0
  return moved > 0
}

/** Whether a body, a little wider than its feet, fits here. */
const fits = (map: TownMap, x: number, y: number) =>
  [[-4, -3], [4, -3], [-4, 1], [4, 1]].every(([dx, dy]) => canStand(map, Math.floor((x + dx) / TILE), Math.floor((y + dy) / TILE)))

/** Move by hand. Somebody pushing against a wall at an angle slides along it. */
export function steer(map: TownMap, walker: Walker, dx: number, dy: number, seconds: number): boolean {
  const length = Math.hypot(dx, dy)
  walker.route = []
  if (length === 0) { walker.walked = 0; return false }
  walker.heading = headingFor(dx, dy, walker.heading)
  const step = (walker.pace * seconds) / length
  const before = { x: walker.x, y: walker.y }
  if (fits(map, walker.x + dx * step, walker.y)) walker.x += dx * step
  if (fits(map, walker.x, walker.y + dy * step)) walker.y += dy * step
  const moved = Math.hypot(walker.x - before.x, walker.y - before.y)
  walker.walked = moved > 0 ? walker.walked + moved : 0
  return moved > 0
}

/** Turn to look at a point. */
export function lookAt(walker: Walker, at: Point): void {
  walker.heading = headingFor(at.x - walker.x, at.y - walker.y, walker.heading)
}
