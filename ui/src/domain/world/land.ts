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

/** The ragged offset of ring edges in tiles, consistent on every map. */
export function ragAt(lat: number, lon: number): number {
  const [x, y, z] = v3(lat, lon)
  return (noise3(x * 47 + 200, y * 47 + 200, z * 47 + 200, 21) - 0.5) * 5.2
    + (noise3(x * 118 + 500, y * 118 + 500, z * 118 + 500, 22) - 0.5) * 1.5
}
