import type { Atlas } from './atlas'
import { hash2, noise2, noise3 } from './noise'

/** Which land the brambles have: all of it, except around the places where somebody new is
 * understood. No colors here, only kinds of ground, like the rest of the atlas. */

/** Around a place they have let go of everything within so many degrees. */
export interface Clearing { lat: number; lon: number; reach: number }

/** What of theirs is on the land: nothing, stems at three depths, or what is in flower along
 * the edge of a clearing. */
export const GROWN = { free: 0, deep: 1, stem: 2, lit: 3, leaf: 4, flower: 5 } as const

const RAD = Math.PI / 180
/** Where the flowers end, as a share of a clearing's reach. */
const IN_FLOWER = 1.24
/** How ragged the edge is, as such a share. */
const RAGGED = 0.5

/** A mat of stems that wind over and under each other. */
function matted(column: number, row: number): number {
  const strand = Math.sin(column * 0.8 + noise2(column / 6, row / 6, 8) * 9) + Math.sin(row * 0.95 + noise2(column / 5, row / 7, 9) * 8)
  return strand > 1.05 ? GROWN.lit : strand > 0.1 ? GROWN.stem : GROWN.deep
}

/** One kind for every cell of the atlas. */
export function overgrowth({ width, height, ground }: Pick<Atlas, 'width' | 'height' | 'ground'>, clearings: readonly Clearing[]): Uint8Array {
  const kinds = new Uint8Array(width * height)
  const around = clearings.map(({ lat, lon, reach }) => ({ x: Math.cos(lat * RAD) * Math.cos(lon * RAD), y: Math.sin(lat * RAD), z: Math.cos(lat * RAD) * Math.sin(lon * RAD), reach }))
  for (let row = 0; row < height; row += 1) {
    const lat = (90 - ((row + 0.5) / height) * 180) * RAD
    const [y, level] = [Math.sin(lat), Math.cos(lat)]
    for (let column = 0; column < width; column += 1) {
      const cell = row * width + column
      if (ground[cell] === 0) continue
      const lon = (((column + 0.5) / width) * 360 - 180) * RAD
      const [x, z] = [level * Math.cos(lon), level * Math.sin(lon)]
      let away = Infinity
      for (const near of around) away = Math.min(away, Math.acos(Math.min(1, x * near.x + y * near.y + z * near.z)) / RAD / near.reach)
      if (away < IN_FLOWER + RAGGED / 2) away += (noise3(x * 9 + 20, y * 9 + 20, z * 9 + 20, 5) - 0.5) * RAGGED
      if (away < 1) continue
      if (away < IN_FLOWER) { kinds[cell] = hash2(column, row, 3) > 0.62 ? GROWN.flower : GROWN.leaf; continue }
      kinds[cell] = matted(column, row)
    }
  }
  return kinds
}

/** How much farther from where they come from they have to be before the one runs ahead of the other. */
const AHEAD = 6

/** How they came: outward from one place, faster here and slower there, until they had everything.
 * What is worked out once answers for every moment after, from none of the land at 0 to all of it
 * at 1. */
export function overrun({ width, height, ground }: Pick<Atlas, 'width' | 'height' | 'ground'>, from: { lat: number; lon: number }): (share: number) => Uint8Array {
  const kinds = new Uint8Array(width * height)
  const due = new Float32Array(width * height).fill(2)
  const at = { x: Math.cos(from.lat * RAD) * Math.cos(from.lon * RAD), y: Math.sin(from.lat * RAD), z: Math.cos(from.lat * RAD) * Math.sin(from.lon * RAD) }
  for (let row = 0; row < height; row += 1) {
    const lat = (90 - ((row + 0.5) / height) * 180) * RAD
    const [y, level] = [Math.sin(lat), Math.cos(lat)]
    for (let column = 0; column < width; column += 1) {
      const cell = row * width + column
      if (ground[cell] === 0) continue
      const lon = (((column + 0.5) / width) * 360 - 180) * RAD
      const [x, z] = [level * Math.cos(lon), level * Math.sin(lon)]
      const away = Math.acos(Math.max(-1, Math.min(1, x * at.x + y * at.y + z * at.z))) / Math.PI
      kinds[cell] = matted(column, row)
      const ragged = noise3(x * 4 + 11, y * 4 + 11, z * 4 + 11, 6) * 0.2 + noise3(x * 16 + 30, y * 16 + 30, z * 16 + 30, 7) * 0.06
      due[cell] = Math.min(1, away * 0.86 + ragged * Math.min(1, away * AHEAD))
    }
  }
  return share => {
    const now = new Uint8Array(width * height)
    if (share > 0) for (let cell = 0; cell < now.length; cell += 1) if (due[cell] <= share) now[cell] = kinds[cell]
    return now
  }
}
