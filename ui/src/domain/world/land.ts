import { DRY, LAKES, LANDMASSES, RANGES, WET, type Patch, type Point } from './coastline'
import { noise3 } from './noise'

/** The land itself, derived from outlines, mountain chains and noise. Any point on the
 * globe can be asked, on any map, and always gives the same answer. Nothing here knows a border. */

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

export interface Lie {
  /** Index into `KINDS`. */
  kind: number
  /** 0 is flat, 1 is the top of a mountain chain. */
  high: number
}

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

// Details too fine for the coarse continental outlines around Central America: two lakes,
// three small lagoons/lakes, and islands.
const HERE_LAKES: readonly (readonly Point[])[] = [
  [[-86.05, 11.75], [-85.7, 12.15], [-85.2, 11.75], [-84.75, 11.2], [-84.85, 10.98], [-85.35, 11.05], [-85.85, 11.35]],
  [[-86.6, 12.5], [-86.2, 12.45], [-86.15, 12.2], [-86.45, 12.2]],
]
const DROPS: readonly (readonly [number, number, number])[] = [
  [16.95, -89.89, 2.5],
  [15.55, -89.15, 1.3],
  [14.69, -91.05, 0.9],
]
const ISLES: readonly (readonly [number, number, number])[] = [
  [16.39, -86.35, 2.1],
  [17.3, -87.45, 1.6],
  [11.5, -85.55, 1.5],
  [16.93, -89.89, 1.35],
  [20.45, -86.9, 1.8],
  [12.17, -83.05, 1.1],
]
/** Islands and headlands elsewhere that people live on and the coarse outline leaves out. */
const MORE: readonly (readonly [number, number, number])[] = [
  [-21.14, 55.5, 1.8],
  [32.46, 139.77, 1.1],
  [-27.12, -109.36, 1.3],
  [36.6, 27.84, 1.1],
  [67.95, 13.2, 1.7],
  [68.15, 14.1, 1.9],
  [31.42, -9.5, 2.5],
  [31.6, -9.2, 2.6],
  [52.15, -10.1, 1.8],
]
const SPINE: readonly Point[] = [
  [-96, 17], [-94, 16.6], [-92.2, 15.7], [-90.8, 15], [-88.6, 14.7],
  [-86.6, 14.4], [-85.6, 13.2], [-84.7, 10.6], [-83.6, 9.6], [-82.2, 8.8], [-80.8, 8.5],
]

const MW = 4800
const MH = 2400
let mask: Uint8Array | null = null

/** Rasterizes every landmass and lake outline once so point queries are O(1). */
function outlines(): Uint8Array {
  if (mask) return mask
  mask = new Uint8Array(MW * MH)
  const fill = (ring: readonly Point[], value: number) => {
    const lats = ring.map(p => p[1])
    const from = Math.max(0, Math.floor((90 - Math.max(...lats)) / 180 * MH))
    const to = Math.min(MH - 1, Math.ceil((90 - Math.min(...lats)) / 180 * MH))
    for (let row = from; row <= to; row += 1) {
      const lat = 90 - (row + 0.5) / MH * 180
      const cuts: number[] = []
      for (let i = 0; i < ring.length; i += 1) {
        const [x1, y1] = ring[i]
        const [x2, y2] = ring[(i + 1) % ring.length]
        if ((y1 > lat) !== (y2 > lat)) cuts.push(x1 + (lat - y1) / (y2 - y1) * (x2 - x1))
      }
      cuts.sort((a, b) => a - b)
      for (let i = 0; i + 1 < cuts.length; i += 2) {
        const start = Math.ceil((cuts[i] + 180) / 360 * MW - 0.5)
        const end = Math.floor((cuts[i + 1] + 180) / 360 * MW - 0.5)
        for (let x = start; x <= end; x += 1) {
          mask![row * MW + ((x % MW) + MW) % MW] = value
        }
      }
    }
  }
  for (const ring of Object.values(LANDMASSES)) fill(ring, 1)
  for (const ring of [...Object.values(LAKES), ...HERE_LAKES]) fill(ring, 0)
  return mask
}

/** Whether a point is land. Shores are sampled with slight domain warp to produce coves and capes. */
export function landAt(lat: number, lon: number): boolean {
  const table = outlines()
  const [x, y, z] = v3(lat, lon)
  const level = Math.max(0.16, Math.cos(lat * RAD))
  const la = lat + (noise3(x * 85 + 300, y * 85 + 300, z * 85 + 300, 11) - 0.5) * 5 * KM / DEG
  const lo = lon + (noise3(x * 85 + 300, y * 85 + 300, z * 85 + 300, 12) - 0.5) * 5 * KM / DEG / level
  const row = Math.max(0, Math.min(MH - 1, Math.floor((90 - la) / 180 * MH)))
  const column = (Math.floor((lo + 180) / 360 * MW) % MW + MW) % MW
  let is = table[row * MW + column] === 1
  if (lat > 7 && lat < 22 && lon > -97 && lon < -80) {
    const near = ([a, o, r]: readonly [number, number, number]) =>
      Math.hypot((lat - a) * DEG, (lon - o) * DEG * level) < r * KM
    if (DROPS.some(near)) is = false
    if (ISLES.some(near)) is = true
  }
  for (const [a, o, r] of MORE) {
    if (Math.abs(lat - a) < 0.5 && Math.hypot((lat - a) * DEG, turned(lon - o) * DEG * level) < r * KM) {
      return true
    }
  }
  return is
}

function toSpine(lon: number, lat: number, spine: readonly Point[]): number {
  const squeeze = Math.cos(lat * RAD)
  let best = Infinity
  for (let i = 0; i + 1 < spine.length; i += 1) {
    const [x1, y1] = spine[i]
    const [x2, y2] = spine[i + 1]
    const dx = (x2 - x1) * squeeze
    const dy = y2 - y1
    const px = (lon - x1) * squeeze
    const py = lat - y1
    const t = Math.max(0, Math.min(1, (px * dx + py * dy) / (dx * dx + dy * dy || 1)))
    best = Math.min(best, Math.hypot(px - dx * t, py - dy * t))
  }
  return best
}

const CHAINS = [...RANGES, { spine: SPINE, reach: 1.05, height: 0.85 }].map(range => {
  const lons = range.spine.map(p => p[0])
  const lats = range.spine.map(p => p[1])
  const margin = range.reach * 2.4
  return {
    ...range,
    west: Math.min(...lons) - margin * 1.6,
    east: Math.max(...lons) + margin * 1.6,
    south: Math.min(...lats) - margin,
    north: Math.max(...lats) + margin,
  }
})

const felt = (patches: readonly Patch[], lon: number, lat: number): number =>
  patches.reduce((most, p) => Math.max(most, 1 - Math.hypot((lon - p.lon) / p.rx, (lat - p.lat) / p.ry)), -1)

function climate(lat: number, lon: number, high: number, ragged: number): Kind {
  const far = Math.abs(lat)
  const cold = far + ragged * 7
  if (lat < -62 || (lat > 59 && lon > -57 && lon < -18 && lat < 84 && (lon < -26 || lat > 67.5)) || lat > 81) {
    return 'ice'
  }
  const dry = felt(DRY, lon, lat) + ragged * 0.6
  const wet = felt(WET, lon, lat) + ragged * 0.6
  // Mountains near the equator stay green to the top; far from it they are bare, and white sooner.
  if (high > 0.72 + Math.max(0, 0.34 - far / 100)) return 'snowcap'
  if (high > 0.42 + (wet > 0 ? 0.26 : far < 24 ? 0.14 : 0)) return cold > 58 ? 'snowcap' : 'rock'
  if (cold > 68) return 'tundra'
  if (cold > 53) return 'taiga'
  if (dry > 0.06 && dry > wet) return 'desert'
  if (dry > -0.16 && wet < 0) return far > 30 ? 'steppe' : 'savanna'
  if (wet > 0.02) return 'jungle'
  if (far < 23 + ragged * 6) return 'savanna'
  if (cold > 44 && lon > 30 + ragged * 34 && lon < 116 + ragged * 34 && lat < 54) return 'steppe'
  return 'temperate'
}

/** How the land lies at a point: what grows there and how high it is. */
export function lieOf(lat: number, lon: number): Lie {
  const [x, y, z] = v3(lat, lon)
  const [sx, sy, sz] = [x * 38 + 60, y * 38 + 60, z * 38 + 60]
  let high = 0
  for (const range of CHAINS) {
    if (lon < range.west || lon > range.east || lat < range.south || lat > range.north) continue
    const away = toSpine(lon, lat, range.spine) / range.reach
    if (away < 1.6) high = Math.max(high, range.height * (1 - away * 0.62) - 0.06)
  }
  const ragged = noise3(sx * 0.42, sy * 0.42, sz * 0.42, 13) * 0.6
    + noise3(sx * 1.5, sy * 1.5, sz * 1.5, 15) * 0.4 - 0.5
  const peak = high > 0
    ? Math.max(0, high + (noise3(x * 130 + 400, y * 130 + 400, z * 130 + 400, 14) - 0.5) * 0.5)
    : Math.max(0, (noise3(sx * 1.1, sy * 1.1, sz * 1.1, 16) - 0.62) * 0.9)
  return { kind: KINDS.indexOf(climate(lat, lon, peak, ragged)), high: Math.min(1, peak) }
}

/** The ragged offset of ring edges in tiles, consistent on every map. */
export function ragAt(lat: number, lon: number): number {
  const [x, y, z] = v3(lat, lon)
  return (noise3(x * 47 + 200, y * 47 + 200, z * 47 + 200, 21) - 0.5) * 5.2
    + (noise3(x * 118 + 500, y * 118 + 500, z * 118 + 500, 22) - 0.5) * 1.5
}
