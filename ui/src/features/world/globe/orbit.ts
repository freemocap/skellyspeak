import type { Covered } from '../covered'

/** Where the viewer hangs over the planet, and how they get from one place to
 * another. Pure numbers, so every flight can be checked without a screen. */

export interface Orbit {
  lat: number
  /** Keeps counting past 180 degrees, so nothing that follows it ever jumps. */
  lon: number
  /** 1 shows the whole planet; more leans in. */
  close: number
  /** How far the middle of the planet is pushed aside, in art pixels. */
  dx: number
  dy: number
}

const PARTS = ['lat', 'lon', 'close', 'dx', 'dy'] as const
/** Differences too small to see: degrees, closeness, art pixels. */
const SETTLED: Orbit = { lat: 0.02, lon: 0.02, close: 0.002, dx: 0.1, dy: 0.1 }

export const LEAN = { rest: 1, place: 1.7, most: 2.8, landing: 5 } as const
const POLES = { south: -58, north: 68 }

export const newOrbit = (lat: number, lon: number, close: number = LEAN.rest): Orbit => ({ lat, lon, close, dx: 0, dy: 0 })
export const REST: Orbit = { lat: 0, lon: 0, close: 0, dx: 0, dy: 0 }
export const steady = (lat: number): number => Math.max(POLES.south, Math.min(POLES.north, lat))

/** The same meridian, counted so that it is the short way round from `from`. */
export const nearestTurn = (from: number, to: number): number => from + ((((to - from) % 360) + 540) % 360) - 180

/** Move towards a goal like a weight on a soft spring: it sets off gently, arrives
 * without swinging past, and can be sent somewhere else halfway without a jerk.
 * Changes `orbit` and `speed`; returns whether there is still some way to go. */
export function approach(orbit: Orbit, speed: Orbit, goal: Orbit, rate: number, seconds: number): boolean {
  let moving = false
  const fade = Math.exp(-rate * seconds)
  for (const part of PARTS) {
    const away = orbit[part] - goal[part]
    const pull = (speed[part] + rate * away) * seconds
    speed[part] = (speed[part] - rate * pull) * fade
    orbit[part] = goal[part] + (away + pull) * fade
    if (Math.abs(orbit[part] - goal[part]) > SETTLED[part] || Math.abs(speed[part]) > SETTLED[part] * 4) moving = true
  }
  if (!moving) { Object.assign(orbit, goal); Object.assign(speed, REST) }
  return moving
}

/** How the scene is divided into art pixels. */
export interface Stage {
  /** Device pixels to one art pixel, always whole. */
  zoom: number
  width: number
  height: number
  /** The planet's radius when all of it shows. */
  radius: number
  /** Where its middle rests. */
  cx: number
  cy: number
}

/** Art pixels across the planet that look best: enough to tell coasts apart, few
 * enough to read as drawn. */
const ACROSS = 210

/** Fit the planet above whatever always stands along the foot of the scene, all in
 * CSS pixels. `head` is the row of controls along the top. */
export function fitStage(scene: { width: number; height: number }, ratio: number, head: number, foot: number): Stage {
  const room = Math.max(120, scene.height - head - foot)
  const across = Math.max(120, Math.min(scene.width * 0.96, room * 1.02))
  const zoom = Math.max(1, Math.round(Math.max(2, Math.min(6, Math.round(across / ACROSS))) * ratio))
  const art = (length: number) => (length * ratio) / zoom
  return { zoom, width: Math.ceil(art(scene.width)), height: Math.ceil(art(scene.height)), radius: art(across) / 2, cx: art(scene.width) / 2, cy: art(head + room / 2) }
}

/** Where to hang so a place shows clearly in what a panel leaves uncovered. */
export function over(place: { lat: number; lon: number }, from: Orbit, close: number, covered: Covered, stage: Stage, ratio: number): Orbit {
  const art = (length: number) => (length * ratio) / stage.zoom
  const free = { x: (stage.width + art(covered.left - covered.right)) / 2, y: covered.bottom > 0 ? (stage.height - art(covered.bottom)) / 2 : stage.cy }
  return { lat: steady(place.lat), lon: nearestTurn(from.lon, place.lon), close, dx: free.x - stage.cx, dy: free.y - stage.cy }
}
