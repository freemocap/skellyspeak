import { DRY, LAKES, LANDMASSES, RANGES, WET, type Patch, type Point } from '@domain/coastline'
import { noise2, noise3 } from '@domain/noise'

/** Throwaway: the land itself, out of outlines, mountain chains and noise. Any point of the globe can be asked, on any map,
 * and always gives the same answer. Nothing in here knows a border. */
export const KM = 15, DEG = 111.2, EARTH = 6371, RAD = Math.PI / 180
export type V3 = readonly [number, number, number]
export interface At { lat: number; lon: number }
export const v3 = (lat: number, lon: number): V3 => { const c = Math.cos(lat * RAD); return [c * Math.cos(lon * RAD), Math.sin(lat * RAD), c * Math.sin(lon * RAD)] }
export const turned = (lon: number) => ((lon + 540) % 360 + 360) % 360 - 180
export const kmTo = (a: At, b: At) => { const s = Math.sin((a.lat - b.lat) * RAD / 2) ** 2 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin((a.lon - b.lon) * RAD / 2) ** 2; return 2 * EARTH * Math.asin(Math.min(1, Math.sqrt(s))) }

export const KINDS = ['ice', 'tundra', 'taiga', 'temperate', 'steppe', 'desert', 'savanna', 'jungle', 'rock', 'snowcap'] as const
export type Kind = typeof KINDS[number]

// What the outline is too coarse for around Central America: two lakes, three small ones, and islands.
const HERE_LAKES: Point[][] = [[[-86.05, 11.75], [-85.7, 12.15], [-85.2, 11.75], [-84.75, 11.2], [-84.85, 10.98], [-85.35, 11.05], [-85.85, 11.35]], [[-86.6, 12.5], [-86.2, 12.45], [-86.15, 12.2], [-86.45, 12.2]]]
const DROPS: [number, number, number][] = [[16.95, -89.89, 2.5], [15.55, -89.15, 1.3], [14.69, -91.05, .9]]
const ISLES: [number, number, number][] = [[16.39, -86.35, 2.1], [17.3, -87.45, 1.6], [11.5, -85.55, 1.5], [16.93, -89.89, 1.35], [20.45, -86.9, 1.8], [12.17, -83.05, 1.1]]
/** Islands and headlands elsewhere that somebody lives on and the outline has left out. */
const MORE: [number, number, number][] = [[-21.14, 55.5, 1.8], [32.46, 139.77, 1.1], [-27.12, -109.36, 1.3], [36.6, 27.84, 1.1], [67.95, 13.2, 1.7], [68.15, 14.1, 1.9], [31.42, -9.5, 2.5], [31.6, -9.2, 2.6], [52.15, -10.1, 1.8]]
const SPINE: Point[] = [[-96, 17], [-94, 16.6], [-92.2, 15.7], [-90.8, 15], [-88.6, 14.7], [-86.6, 14.4], [-85.6, 13.2], [-84.7, 10.6], [-83.6, 9.6], [-82.2, 8.8], [-80.8, 8.5]]

const MW = 4800, MH = 2400
let mask: Uint8Array | null = null
/** Every outline filled in once, so that a point only has to be looked up. */
function outlines(): Uint8Array {
  if (mask) return mask
  mask = new Uint8Array(MW * MH)
  const fill = (ring: readonly Point[], value: number) => {
    const lats = ring.map(p => p[1]), from = Math.max(0, Math.floor((90 - Math.max(...lats)) / 180 * MH)), to = Math.min(MH - 1, Math.ceil((90 - Math.min(...lats)) / 180 * MH))
    for (let row = from; row <= to; row++) {
      const lat = 90 - (row + .5) / MH * 180, cuts: number[] = []
      for (let i = 0; i < ring.length; i++) { const [x1, y1] = ring[i], [x2, y2] = ring[(i + 1) % ring.length]; if ((y1 > lat) !== (y2 > lat)) cuts.push(x1 + (lat - y1) / (y2 - y1) * (x2 - x1)) }
      cuts.sort((a, b) => a - b)
      for (let i = 0; i + 1 < cuts.length; i += 2) for (let x = Math.ceil((cuts[i] + 180) / 360 * MW - .5); x <= Math.floor((cuts[i + 1] + 180) / 360 * MW - .5); x++) mask![row * MW + (x % MW + MW) % MW] = value
    }
  }
  for (const ring of Object.values(LANDMASSES)) fill(ring, 1)
  for (const ring of [...Object.values(LAKES), ...HERE_LAKES]) fill(ring, 0)
  return mask
}

/** Whether a point is land. Shores are looked up a little off, by an amount that drifts, which is what makes coves and capes. */
export function landAt(lat: number, lon: number): boolean {
  const table = outlines(), [x, y, z] = v3(lat, lon), level = Math.max(.16, Math.cos(lat * RAD))
  const la = lat + (noise3(x * 85 + 300, y * 85 + 300, z * 85 + 300, 11) - .5) * 5 * KM / DEG, lo = lon + (noise3(x * 85 + 300, y * 85 + 300, z * 85 + 300, 12) - .5) * 5 * KM / DEG / level
  const row = Math.max(0, Math.min(MH - 1, Math.floor((90 - la) / 180 * MH))), column = (Math.floor((lo + 180) / 360 * MW) % MW + MW) % MW
  let is = table[row * MW + column] === 1
  if (lat > 7 && lat < 22 && lon > -97 && lon < -80) {
    const near = ([a, o, r]: [number, number, number]) => Math.hypot((lat - a) * DEG, (lon - o) * DEG * level) < r * KM
    if (DROPS.some(near)) is = false
    if (ISLES.some(near)) is = true
  }
  for (const [a, o, r] of MORE) if (Math.abs(lat - a) < .5 && Math.hypot((lat - a) * DEG, turned(lon - o) * DEG * level) < r * KM) return true
  return is
}

function toSpine(lon: number, lat: number, spine: readonly Point[]): number {
  const squeeze = Math.cos(lat * RAD); let best = Infinity
  for (let i = 0; i + 1 < spine.length; i++) {
    const [x1, y1] = spine[i], [x2, y2] = spine[i + 1], dx = (x2 - x1) * squeeze, dy = y2 - y1, px = (lon - x1) * squeeze, py = lat - y1
    const t = Math.max(0, Math.min(1, (px * dx + py * dy) / (dx * dx + dy * dy || 1))); best = Math.min(best, Math.hypot(px - dx * t, py - dy * t))
  }
  return best
}
const CHAINS = [...RANGES, { spine: SPINE, reach: 1.05, height: .85 }].map(range => {
  const lons = range.spine.map(p => p[0]), lats = range.spine.map(p => p[1]), margin = range.reach * 2.4
  return { ...range, west: Math.min(...lons) - margin * 1.6, east: Math.max(...lons) + margin * 1.6, south: Math.min(...lats) - margin, north: Math.max(...lats) + margin }
})
const felt = (patches: readonly Patch[], lon: number, lat: number) => patches.reduce((most, p) => Math.max(most, 1 - Math.hypot((lon - p.lon) / p.rx, (lat - p.lat) / p.ry)), -1)

export interface Lie { kind: number; /** 0 is flat, 1 is the top of a mountain chain. */ high: number }
/** How the land lies at a point: what grows there and how high it is. */
export function lieOf(lat: number, lon: number): Lie {
  const [x, y, z] = v3(lat, lon), [sx, sy, sz] = [x * 38 + 60, y * 38 + 60, z * 38 + 60]
  let high = 0
  for (const range of CHAINS) {
    if (lon < range.west || lon > range.east || lat < range.south || lat > range.north) continue
    const away = toSpine(lon, lat, range.spine) / range.reach; if (away < 1.6) high = Math.max(high, range.height * (1 - away * .62) - .06)
  }
  const ragged = noise3(sx * .42, sy * .42, sz * .42, 13) * .6 + noise3(sx * 1.5, sy * 1.5, sz * 1.5, 15) * .4 - .5
  const peak = high > 0 ? Math.max(0, high + (noise3(x * 130 + 400, y * 130 + 400, z * 130 + 400, 14) - .5) * .5) : Math.max(0, (noise3(sx * 1.1, sy * 1.1, sz * 1.1, 16) - .62) * .9)
  return { kind: KINDS.indexOf(climate(lat, lon, peak, ragged)), high: Math.min(1, peak) }
}
function climate(lat: number, lon: number, high: number, ragged: number): Kind {
  const far = Math.abs(lat), cold = far + ragged * 7
  if (lat < -62 || (lat > 59 && lon > -57 && lon < -18 && lat < 84 && (lon < -26 || lat > 67.5)) || lat > 81) return 'ice'
  const dry = felt(DRY, lon, lat) + ragged * .6, wet = felt(WET, lon, lat) + ragged * .6
  // Mountains near the equator stay green to the top; far from it they are bare, and white sooner.
  if (high > .72 + Math.max(0, .34 - far / 100)) return 'snowcap'
  if (high > .42 + (wet > 0 ? .26 : far < 24 ? .14 : 0)) return cold > 58 ? 'snowcap' : 'rock'
  if (cold > 68) return 'tundra'
  if (cold > 53) return 'taiga'
  if (dry > .06 && dry > wet) return 'desert'
  if (dry > -.16 && wet < 0) return far > 30 ? 'steppe' : 'savanna'
  if (wet > .02) return 'jungle'
  if (far < 23 + ragged * 6) return 'savanna'
  if (cold > 44 && lon > 30 + ragged * 34 && lon < 116 + ragged * 34 && lat < 54) return 'steppe'
  return 'temperate'
}

/** The edge of everything that lets go or grows back: no circle, and the same on every map. In tiles. */
export const ragAt = (lat: number, lon: number) => { const [x, y, z] = v3(lat, lon); return (noise3(x * 47 + 200, y * 47 + 200, z * 47 + 200, 21) - .5) * 5.2 + (noise3(x * 118 + 500, y * 118 + 500, z * 118 + 500, 22) - .5) * 1.5 }

// --- The whole globe as one grid, for looking at it from far off ---------------------------------------------------
export interface Globe { width: number; height: number; /** 0 is water, otherwise one more than its kind. */ ground: Uint8Array; relief: Uint8Array; offshore: Uint8Array; /** How large a river runs here, 0 to 9, and which cell it runs on to. */ river: Uint8Array; down: Int32Array }
/** Rain that falls on each kind of land, so that rivers are large where they come from, not where they pass. */
const RAIN = [0, .5, .7, 1, .3, .05, .5, 1.5, .8, .9]
export const GW = 2400, GH = 1200
export const cellAt = (lat: number, lon: number) => Math.max(0, Math.min(GH - 1, Math.floor((90 - lat) / 180 * GH))) * GW + (Math.floor((lon + 180) / 360 * GW) % GW + GW) % GW

export function surveyGlobe(dry: readonly At[] = []): Globe {
  const ground = new Uint8Array(GW * GH), relief = new Uint8Array(GW * GH)
  for (let y = 0; y < GH; y++) { const lat = 90 - (y + .5) / GH * 180; for (let x = 0; x < GW; x++) { const lon = (x + .5) / GW * 360 - 180; if (landAt(lat, lon)) ground[y * GW + x] = 1 } }
  for (const at of dry) ground[cellAt(at.lat, at.lon)] = 1
  for (let y = 0; y < GH; y++) { const lat = 90 - (y + .5) / GH * 180; for (let x = 0; x < GW; x++) { const i = y * GW + x; if (!ground[i]) continue; const lie = lieOf(lat, (x + .5) / GW * 360 - 180); ground[i] = lie.kind + 1; relief[i] = Math.round((lie.high > .2 ? .3 + lie.high * .7 : .1 + noise2(x / 14, y / 14, 9) * .2) * 255) } }
  return { width: GW, height: GH, ground, relief, offshore: shores(ground), ...rivers(ground, relief) }
}
export const parts = { shores: (g: Uint8Array) => shores(g), rivers: (g: Uint8Array, r: Uint8Array) => rivers(g, r) }
function shores(ground: Uint8Array): Uint8Array {
  const far = new Float32Array(GW * GH); for (let i = 0; i < far.length; i++) far[i] = ground[i] ? 0 : 255
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) { const i = y * GW + x, l = x ? i - 1 : i + GW - 1; let v = Math.min(far[i], far[l] + 1); if (y) { v = Math.min(v, far[i - GW] + 1, far[l - GW] + 1.4, far[(x < GW - 1 ? i + 1 : i + 1 - GW) - GW] + 1.4) } far[i] = v }
    for (let y = GH - 1; y >= 0; y--) for (let x = GW - 1; x >= 0; x--) { const i = y * GW + x, r = x < GW - 1 ? i + 1 : i + 1 - GW; let v = Math.min(far[i], far[r] + 1); if (y < GH - 1) { v = Math.min(v, far[i + GW] + 1, far[r + GW] + 1.4, far[(x ? i - 1 : i + GW - 1) + GW] + 1.4) } far[i] = v }
  }
  return Uint8Array.from(far, v => Math.min(255, Math.round(v)))
}
/** Rivers are found backwards: a tree grows inland from every shore, easiest ground first, and all the rain runs down it.
 * So every river reaches the sea, takes others in on its way, and never runs in a circle. */
function rivers(ground: Uint8Array, relief: Uint8Array): { river: Uint8Array; down: Int32Array } {
  const size = GW * GH, down = new Int32Array(size).fill(-1), cost = new Int32Array(size).fill(2 ** 30), order = new Int32Array(size), SPAN = 256, wheel: number[][] = Array.from({ length: SPAN }, () => []); let made = 0, waiting = 0
  const around = (i: number): number[] => { const x = i % GW, l = x ? i - 1 : i + GW - 1, r = x < GW - 1 ? i + 1 : i + 1 - GW; return [l, r, i - GW, i + GW, l - GW, r - GW, l + GW, r + GW] }
  // Valleys wind: a low, narrow band through the noise is far cheaper than the ground beside it.
  const steep = (i: number, slant: boolean) => { const x = i % GW, y = Math.floor(i / GW), valley = Math.min(1, Math.abs(noise2(x / 5.2, y / 5.2, 31) - .5) * 5.2 + Math.abs(noise2(x / 2.3, y / 2.3, 32) - .5) * 1.5); return Math.round((7 + valley * 74 + relief[i] * .38) * (slant ? 1.38 : 1)) }
  for (let i = GW * 40; i < size - GW * 60; i++) if (ground[i]) { const sea = around(i).slice(0, 4).find(n => !ground[n]); if (sea !== undefined) { cost[i] = steep(i, false); down[i] = sea; wheel[cost[i] % SPAN].push(i); waiting++ } }
  for (let at = 0; waiting > 0; at++) { const bucket = wheel[at % SPAN]; for (let n = 0; n < bucket.length; n++) { const i = bucket[n]; waiting--; if (cost[i] !== at) continue; order[made++] = i; const next = around(i); for (let k = 0; k < 8; k++) { const j = next[k]; if (j < 0 || j >= size || !ground[j]) continue; const c = at + steep(j, k > 3); if (c < cost[j]) { cost[j] = c; down[j] = i; wheel[c % SPAN].push(j); waiting++ } } } bucket.length = 0 }
  const flow = new Float32Array(size), river = new Uint8Array(size)
  for (let n = made - 1; n >= 0; n--) { const i = order[n], lat = 90 - (Math.floor(i / GW) + .5) / GH * 180; flow[i] += RAIN[ground[i] - 1] * Math.cos(lat * RAD); if (ground[down[i]]) flow[down[i]] += flow[i]; if (flow[i] > 26) river[i] = Math.min(9, 1 + Math.floor(Math.log2(flow[i] / 26) * 1.15)) }
  return { river, down }
}
/** The same globe, small enough to carry along: which way a river runs on is one of eight, and shores are kept as steps. */
export function packGlobe(g: Globe): Uint8Array {
  const n = GW * GH, out = new Uint8Array(n * 3), ways = (i: number) => { const x = i % GW, l = x ? i - 1 : i + GW - 1, r = x < GW - 1 ? i + 1 : i + 1 - GW; return [l, r, i - GW, i + GW, l - GW, r - GW, l + GW, r + GW] }
  for (let i = 0; i < n; i++) { out[i] = g.ground[i] | g.river[i] << 4; out[n + i] = g.ground[i] ? (g.relief[i] >> 5) << 3 | (g.river[i] ? Math.max(0, ways(i).indexOf(g.down[i])) : 0) : 0; out[n * 2 + i] = i % GW ? (Math.min(60, g.offshore[i]) - Math.min(60, g.offshore[i - 1])) & 255 : Math.min(60, g.offshore[i]) }
  return out
}
export function unpackGlobe(b: Uint8Array): Globe {
  const n = GW * GH, ground = new Uint8Array(n), river = new Uint8Array(n), relief = new Uint8Array(n), offshore = new Uint8Array(n), down = new Int32Array(n).fill(-1); let away = 0
  for (let i = 0; i < n; i++) {
    ground[i] = b[i] & 15; river[i] = b[i] >> 4; relief[i] = (b[n + i] >> 3) * 32 + 16; away = i % GW ? (away + b[n * 2 + i]) & 255 : b[n * 2 + i]; offshore[i] = away
    if (river[i]) { const x = i % GW, l = x ? i - 1 : i + GW - 1, r = x < GW - 1 ? i + 1 : i + 1 - GW; down[i] = [l, r, i - GW, i + GW, l - GW, r - GW, l + GW, r + GW][b[n + i] & 7] }
  }
  return { width: GW, height: GH, ground, relief, offshore, river, down }
}
/** Where a river bends inside its cell, so that it does not run on a grid. */
export const bendOf = (cell: number) => { const x = cell % GW, y = Math.floor(cell / GW), h = Math.imul(cell ^ 0x5bd1e995, 0x27d4eb2d); return { lat: 90 - (y + .5 + (((h >>> 8) & 255) / 255 - .5) * .72) / GH * 180, lon: (x + .5 + (((h >>> 16) & 255) / 255 - .5) * .72) / GW * 360 - 180 } }
