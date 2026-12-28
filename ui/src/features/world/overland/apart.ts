import { DEG, KM, RAD, turned, type At } from '../../../domain/world/land'
import type { CitySize } from '../art/cityscape'

/** A large city is drawn much larger than it is, so that it looks as large as it is next to a village. What
 * lies around it moves out of its way, and where cities crowd each other, the smaller ones are drawn smaller. */

/** Half of how wide the picture of each size is, and how far it reaches up behind its foot, in tiles. */
const ROOM: Readonly<Record<CitySize, readonly [number, number]>> = { 0: [1.1, 1.7], 1: [1.7, 2.5], 2: [2.5, 3.4], 3: [3.2, 4.2], 4: [4.1, 5.3], 5: [5.2, 6.8] }
/** Farther than this from where it really is nothing is ever drawn, in tiles. */
const MOST = 6

interface Placed extends At { size: CitySize }

/** What was asked last, and the answer. The map opens again and again with the same places. */
let last: { places: readonly Placed[]; moved: Placed[] } | null = null

/** `places` in the order in which they matter. Gives where each of them is drawn, and how large. */
export function moveApart(places: readonly Placed[]): Placed[] {
  if (last && last.places.length === places.length && last.places.every(({ lat, lon, size }, nth) => lat === places[nth].lat && lon === places[nth].lon && size === places[nth].size)) return last.moved
  const moved = apart(places)
  last = { places, moved }
  return moved
}
function apart(places: readonly Placed[]): Placed[] {
  const cells = new Map<number, { x: number; y: number; size: CitySize; k: number }[]>()
  const cell = (lat: number, lon: number) => [Math.floor((lat + 90) / 2), Math.floor((turned(lon) + 180) / 2)] as const
  return places.map(({ lat, lon, size: wished }) => {
    const k = Math.max(0.1, Math.cos(lat * RAD)) * DEG / KM
    const [row, column] = cell(lat, lon)
    const wide = Math.min(90, Math.ceil(1.4 / Math.max(0.1, Math.cos(lat * RAD))))
    // Everything in tiles from here on, `x` to the east and `y` to the south of the place itself.
    const others: { x: number; y: number; size: CitySize }[] = []
    for (let r = row - 1; r <= row + 1; r += 1) for (let c = column - wide; c <= column + wide; c += 1) for (const other of cells.get(r * 180 + (c + 180) % 180) ?? []) others.push({ x: turned(other.x - lon) * k, y: (lat - other.y) * DEG / KM, size: other.size })
    const free = (dx: number, dy: number, size: CitySize) => others.every(({ x, y, size: beside }) => {
      const [[half, up], [otherHalf, otherUp]] = [ROOM[size], ROOM[beside]]
      return Math.abs(dx - x) >= half + otherHalf || dy <= y - otherUp || y <= dy - up
    })
    const keep = (dx: number, dy: number, size: CitySize): Placed => {
      const at = dx || dy ? { lat: Math.max(-84, Math.min(84, lat - dy * KM / DEG)), lon: turned(lon + dx / k), size } : { lat, lon, size }
      const [r, c] = cell(at.lat, at.lon)
      const list = cells.get(r * 180 + c)
      const entry = { x: at.lon, y: at.lat, size, k }
      if (list) list.push(entry); else cells.set(r * 180 + c, [entry])
      return at
    }
    for (let size = wished; ; size = (size - 1) as CitySize) {
      if (free(0, 0, size)) return keep(0, 0, size)
      const reach = size > 1 ? 2.5 : MOST
      for (let far = 0.5; far <= reach; far += 0.5) for (let turn = 0; turn < 12; turn += 1) {
        const [dx, dy] = [Math.cos(turn / 12 * Math.PI * 2) * far, Math.sin(turn / 12 * Math.PI * 2) * far]
        if (free(dx, dy, size)) return keep(dx, dy, size)
      }
      // Nowhere at all: it stays where it is.
      if (size === 0) return { lat, lon, size }
    }
  })
}
