/** Coasts, lakes and rivers out of Natural Earth, as simple as they can be without looking any different. */
import type { Drawn } from '../../src/domain/world/outlines'
import { features, linesOf, type Ring } from './raw'

const RAD = Math.PI / 180, KM = 111.2

/** What a line may stray from the real one, in degrees: about 400 meters, less than a pixel of the map one walks on. */
const STRAY = 0.004
/** Smaller islands and lakes would be a single pixel. In square kilometers. */
const LEAST = { island: 1.6, lake: 14 }
/** Rivers from the largest (0) to those of this rank. */
const LEAST_RIVER = 8

/** Square kilometers inside of an outline. */
export function areaOf(ring: Ring): number {
  let sum = 0
  for (let nth = 0; nth < ring.length; nth += 1) {
    const [x1, y1] = ring[nth], [x2, y2] = ring[(nth + 1) % ring.length]
    sum += ((x1 + x2) / 2 - ring[0][0]) * (y2 - y1) * Math.cos((y1 + y2) / 2 * RAD)
  }
  return Math.abs(sum) * KM * KM
}

/** Leaves out every point that the line would pass closer than `stray` without it (Douglas and Peucker). Degrees of longitude
 * count for as much as they are long there. */
export function simplified(points: Ring, stray: number): Ring {
  if (points.length < 4) return points
  const keep = new Uint8Array(points.length)
  keep[0] = keep[points.length - 1] = 1
  // What closes on itself has no two ends to begin with: its farthest point is one.
  const waiting: [number, number][] = []
  const closed = points[0][0] === points.at(-1)![0] && points[0][1] === points.at(-1)![1]
  if (closed) {
    let [far, most] = [0, -1]
    points.forEach(([x, y], nth) => { const away = Math.hypot((x - points[0][0]) * Math.cos(y * RAD), y - points[0][1]); if (away > most) [far, most] = [nth, away] })
    keep[far] = 1
    waiting.push([0, far], [far, points.length - 1])
  } else waiting.push([0, points.length - 1])
  while (waiting.length > 0) {
    const [from, to] = waiting.pop()!
    if (to - from < 2) continue
    const squeeze = Math.cos((points[from][1] + points[to][1]) / 2 * RAD)
    const [ax, ay] = [points[from][0] * squeeze, points[from][1]], [bx, by] = [points[to][0] * squeeze - ax, points[to][1] - ay]
    const long = bx * bx + by * by
    let [far, most] = [-1, stray]
    for (let nth = from + 1; nth < to; nth += 1) {
      const [px, py] = [points[nth][0] * squeeze - ax, points[nth][1] - ay]
      const along = long > 0 ? Math.max(0, Math.min(1, (px * bx + py * by) / long)) : 0
      const away = Math.hypot(px - along * bx, py - along * by)
      if (away > most) [far, most] = [nth, away]
    }
    if (far >= 0) { keep[far] = 1; waiting.push([from, far], [far, to]) }
  }
  return points.filter((_, nth) => keep[nth])
}

const open = (ring: Ring): Ring => ring.length > 1 && ring[0][0] === ring.at(-1)![0] && ring[0][1] === ring.at(-1)![1] ? ring.slice(0, -1) : ring

export function drawnWorld(): Drawn[] {
  const land = (['ne_10m_land', 'ne_10m_minor_islands', 'ne_10m_antarctic_ice_shelves_polys'] as const).flatMap(features).flatMap(linesOf)
  const lakes = features('ne_10m_lakes').flatMap(linesOf)
  const areas = (rings: Ring[], kind: number, least: number) => rings.filter(ring => areaOf(ring) >= least).map(ring => ({ kind, points: open(simplified(ring, STRAY)) })).filter(({ points }) => points.length > 2)
  const rivers = features('ne_10m_rivers_lake_centerlines').filter(({ properties }) => Number(properties.scalerank) <= LEAST_RIVER)
    .flatMap(river => linesOf(river).map(line => ({ kind: 1 + Math.max(1, 9 - Number(river.properties.scalerank)), points: simplified(line, STRAY * 2) }))).filter(({ points }) => points.length > 1)
  return [...areas(land, 0, LEAST.island), ...areas(lakes, 1, LEAST.lake), ...rivers]
}
