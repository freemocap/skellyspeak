import { noise3 } from './noise'

/** Distances on the Earth, and what can grow on it. Where land is, `outlines.ts` knows, and `globe-grid.ts` what it is like. */

export const KM = 15
export const DEG = 111.2
export const EARTH = 6371
export const RAD = Math.PI / 180

export type V3 = readonly [number, number, number]
export interface At { lat: number; lon: number }

export const KINDS = [
  'ice', 'tundra', 'taiga', 'temperate', 'steppe',
  'desert', 'savanna', 'jungle', 'rock', 'snowcap',
] as const
export type Kind = typeof KINDS[number]
/** Where people grow anything around a village. */
export const TILLED: ReadonlySet<Kind> = new Set(['temperate', 'steppe', 'savanna', 'jungle', 'taiga'])
/** Where snow lies all year. */
export const WHITE: ReadonlySet<Kind> = new Set(['ice', 'snowcap'])

export function v3(lat: number, lon: number): V3 {
  const cos = Math.cos(lat * RAD)
  return [cos * Math.cos(lon * RAD), Math.sin(lat * RAD), cos * Math.sin(lon * RAD)]
}

/** Wraps any longitude into [-180, 180). */
export function turned(lon: number): number {
  return ((lon + 540) % 360 + 360) % 360 - 180
}

/** Great-circle distance in kilometers on a sphere of radius 6,371 km. */
export function kmTo(a: At, b: At): number {
  const s = Math.sin((a.lat - b.lat) * RAD / 2) ** 2
    + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin((a.lon - b.lon) * RAD / 2) ** 2
  return 2 * EARTH * Math.asin(Math.min(1, Math.sqrt(s)))
}

/** Where free land ends on every map, in tiles from its ragged edge: there runs the line of light, and the brambles begin. */
export const LINE = -0.35

/** How far a circle on the globe reaches to each side of its middle at a latitude, in degrees: half of the way round where
 * it lies over a pole, and -1 where it does not get to. */
export function sidesAt(middle: At, km: number, lat: number): number {
  const [a, b] = [lat * RAD, middle.lat * RAD], out = Math.cos(a) * Math.cos(b)
  const turn = (Math.cos(km / EARTH) - Math.sin(a) * Math.sin(b)) / Math.max(1e-12, out)
  return turn > 1 ? -1 : turn <= -1 ? 180 : Math.acos(turn) / RAD
}

/** The ragged offset of ring edges in tiles, consistent on every map. */
export function ragAt(lat: number, lon: number): number {
  const [x, y, z] = v3(lat, lon)
  return (noise3(x * 47 + 200, y * 47 + 200, z * 47 + 200, 21) - 0.5) * 5.2
    + (noise3(x * 118 + 500, y * 118 + 500, z * 118 + 500, 22) - 0.5) * 1.5
}
