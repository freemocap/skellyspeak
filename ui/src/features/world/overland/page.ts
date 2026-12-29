import { GH, GW, cellAt, type Globe } from '../../../domain/world/globe-grid'
import { DEG, KINDS, KM, RAD, ragAt, turned, type At, type Kind } from '../../../domain/world/land'
import { isRiver, landIn, shoreIn, sizeOfRiver, type Outline } from '../../../domain/world/outlines'
import { hash2, noise2 } from '../../../domain/world/noise'
import { findRoute } from '../../../domain/world/route'
import { RAMPS, mix, type Color, type Ramp } from '../art/palette'
import { dusk, litter } from '../art/thorns'

/** One page of the overland map: 168 by 128 tiles of 16 pixels (15 km each), so a pixel is a kilometer. Coasts, lakes and
 * rivers run where they really do. Pages overlap along each latitude band, and any point looks identical on both. */

export const T = 16
export const PW = 168
export const PH = 128
export const PXW = PW * T
export const PXH = PH * T
/** The same land from closer by (see `leaf.ts`): so many pixels to a tile, and so many tiles to a leaf across and down. */
export const LT = 64
export const LEAF = 8

const BAND = 8
const STRIDE = 40
const MID = { lat: 14.55, lon: -87.8 }
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))

export interface PageAt {
  key: string
  row: number
  col: number
  lat: number
  lon: number
  /** Degrees of longitude per tile in this latitude band. */
  step: number
  /** Tile column index of this page's left edge within its latitude band. */
  from: number
}

export function pageAt(row: number, col: number): PageAt {
  const lat = MID.lat + row * BAND
  const step = KM / (DEG * Math.cos(lat * RAD))
  const middle = Math.round(MID.lon / step) + col * STRIDE
  return { key: `${row}:${col}`, row, col, lat, lon: turned(middle * step), step, from: middle - PW / 2 }
}

export function pageNear(lat: number, lon: number): PageAt {
  const row = clamp(Math.round((lat - MID.lat) / BAND), -11, 7)
  const { step } = pageAt(row, 0)
  const base = Math.round(MID.lon / step)
  return pageAt(row, Math.round((turned(lon) / step - base) / STRIDE))
}

export function onPage(p: PageAt, lat: number, lon: number): { x: number; y: number } {
  return {
    x: PW / 2 + turned(lon - p.lon) / p.step,
    y: PH / 2 - (lat - p.lat) * DEG / KM,
  }
}

export function offPage(p: PageAt, x: number, y: number): At {
  return {
    lat: p.lat - (y - PH / 2) * KM / DEG,
    lon: turned(p.lon + (x - PW / 2) * p.step),
  }
}

export const GROUND = { sea: 0, sand: 1, land: 2, trail: 3 } as const

export interface Page {
  at: PageAt
  /** One of `GROUND` for each tile. */
  ground: Uint8Array
  /** Index into `KINDS` for each tile. */
  kind: Uint8Array
  /** Elevation 0..100 for each tile. */
  high: Uint8Array
  /** Half-tile grid of ragged edge offsets. */
  rag: Float32Array
  /** For each pixel (PXW x PXH), which of the colors below it has. */
  tones: Uint16Array
  /** The colors of the page (packed RGBA) where the land is free, */
  live: Uint32Array
  /** and what becomes of each of them in the dusk under the brambles. */
  pale: Uint32Array
}

/** The colors of a page. There are a few hundred of them for five million pixels, so a pixel takes two bytes instead of
 * the eight that it had when free land and land under brambles were a picture each. */
class Tones {
  readonly live: Color[] = []
  readonly pale: Color[] = []
  private readonly known = new Map<number, number>()
  /** Neighbors mostly have the same few: the last ones that were asked for. */
  private readonly was = new Uint32Array(KEYS).fill(NONE)
  private readonly now = new Uint16Array(KEYS)

  /** The number of a color that nothing shines through. Water looks the same under brambles. */
  of(tone: Color, wet: boolean): number {
    const key = wet ? tone & 0xffffff : tone, h = Math.imul(key, 0x9e3779b1) >>> 20
    if (this.was[h] === key >>> 0) return this.now[h]
    this.was[h] = key
    return this.now[h] = this.both(tone, wet ? tone : dusk(tone))
  }
  /** The same with something lying on it, under the brambles only. */
  strewn(nth: number, tone: Color): number { return this.both(this.live[nth], mix(this.pale[nth], tone, 0.26)) }
  isWet(nth: number): boolean { return this.live[nth] === this.pale[nth] }

  private both(live: Color, pale: Color): number {
    const key = (live & 0xffffff) * 0x1000000 + (pale & 0xffffff), known = this.known.get(key)
    if (known !== undefined) return known
    const nth = this.live.push(live) - 1
    this.pale.push(pale)
    this.known.set(key, nth)
    return nth
  }
}
const KEYS = 4096
/** No color: nothing on a page is nearly clear. */
const NONE = 0x01000000

/** How much memory a page takes. */
export const pageBytes = ({ ground, kind, high, rag, tones, live, pale }: Page): number => [ground, kind, high, rag, tones, live, pale].reduce((sum, { byteLength }) => sum + byteLength, 0)

/** Whether there is water at a spot of a page, in tiles, as exactly as it is drawn: land lies in the dusk under the
 * brambles, and water does not. A river is a line on the land, and does not count. */
export function isWater({ tones, live, pale }: Page, x: number, y: number): boolean {
  const tone = tones[Math.floor(y * T) * PXW + Math.floor(x * T)]
  return live[tone] === pale[tone]
}

export const blend = (a: Ramp, b: Ramp, t: number): Ramp => a.map((tone, i) => mix(tone, b[i], t)) as unknown as Ramp

export const TURF: Record<Kind, Ramp> = {
  ice: RAMPS.snow,
  tundra: blend(RAMPS.alpine, RAMPS.limestone, 0.4),
  taiga: blend(RAMPS.alpine, RAMPS.pine, 0.35),
  temperate: RAMPS.meadow,
  steppe: blend(RAMPS.dry, RAMPS.meadow, 0.35),
  desert: RAMPS.sand,
  savanna: blend(RAMPS.dry, RAMPS.meadow, 0.16),
  jungle: blend(RAMPS.meadow, RAMPS.lush, 0.45),
  rock: blend(RAMPS.alpine, RAMPS.stone, 0.5),
  snowcap: RAMPS.snow,
}

export const LAWN = KINDS.map(k => {
  const r = TURF[k]
  return {
    broad: [mix(r[3], r[2], 0.34), mix(r[3], r[2], 0.12), r[3], mix(r[3], r[4], 0.3), mix(r[3], r[4], 0.58)],
    dark: mix(r[3], r[2], 0.72),
    stalk: mix(r[3], r[2], 0.5),
    tip: r[4],
    rim: r[2],
    tufts: k === 'desert' || k === 'ice' || k === 'snowcap' ? 0.09 : k === 'savanna' || k === 'steppe' ? 0.28 : 0.34,
  }
})

export const COLD = new Set<number>(['ice', 'tundra', 'taiga', 'snowcap'].map(k => KINDS.indexOf(k as Kind)))
export const ICE = KINDS.indexOf('ice')

/** The coast is worked out on a grid of its own, one cell to so many pixels, and somewhat beyond the page. */
const FINE = 2
const BEYOND = 16
const CW = PXW / FINE + BEYOND * 2
const CH = PXH / FINE + BEYOND * 2
/** Farther out than this, in its cells, the globe says how deep the sea is. */
const NEAR_SHORE = 46
/** Into how many steps a pixel is divided while rivers and trails are drawn. */
const STEPS = 40
/** Room that every place has around it, in pixels, also on the smallest island. */
export const FOOTHOLD = 19

/** How far each cell of that grid is from the shore, in pixels: above 0 on land and below it in water. */
function shoreOf(at: PageAt, outlines: readonly Outline[], places: readonly { x: number; y: number }[]): Float32Array {
  const cells = T / FINE
  const [across, down] = [at.step / cells, KM / DEG / cells]
  // Counted from where the band begins, so that every page of it has the same cells.
  const land = landIn(outlines, { west: turnedWest(at.from * cells - BEYOND, across), north: at.lat + (PH / 2) * KM / DEG + BEYOND * down, across, down, width: CW, height: CH })
  const reach = FOOTHOLD / FINE
  for (const place of places) {
    const [cx, cy] = [place.x * cells + BEYOND, place.y * cells + BEYOND]
    for (let y = Math.max(0, Math.floor(cy - reach)); y <= Math.min(CH - 1, cy + reach); y += 1) for (let x = Math.max(0, Math.floor(cx - reach)); x <= Math.min(CW - 1, cx + reach); x += 1) {
      const n = y * CW + x
      land[n] = Math.max(land[n], Math.min(1, reach - Math.hypot(x + 0.5 - cx, (y + 0.5 - cy) * 1.15)))
    }
  }
  return shoreIn(land, CW, CH, NEAR_SHORE).map(cells => cells * FINE)
}
/** The longitude at which a cell begins, near the map's own. */
export const turnedWest = (cell: number, across: number): number => { const west = cell * across; return west - 360 * Math.round(west / 360) }

/** What grows at a point: what the globe has there, or next to it where it is only water in its larger cells. */
function growsAt(globe: Pick<Globe, 'ground'>, lat: number, lon: number): number {
  const cell = cellAt(lat, lon)
  if (globe.ground[cell]) return globe.ground[cell] - 1
  const [row, column] = [Math.floor(cell / GW), cell % GW]
  for (let reach = 1; reach < 5; reach += 1) for (let down = -reach; down <= reach; down += 1) for (let across = -reach; across <= reach; across += 1) {
    if (Math.max(Math.abs(down), Math.abs(across)) !== reach || row + down < 0 || row + down >= GH) continue
    const found = globe.ground[(row + down) * GW + (column + across + GW) % GW]
    if (found) return found - 1
  }
  const far = Math.abs(lat)
  return KINDS.indexOf(far > 70 ? 'ice' : far > 58 ? 'tundra' : far > 26 ? 'temperate' : 'jungle')
}
/** A survey goes so many tiles beyond the page on every side. */
export const A = 3
export const EW = PW + A * 2
export const EH = PH + A * 2

/** What a page is painted from, and every finer leaf of it as well: what grows on each tile, how high it lies, where the
 * shore is, and how one gets from one place to the next. */
export interface Survey {
  at: PageAt
  /** For each tile, `A` of them beyond the page: an index into `KINDS`, from 0 to 1 how high it is, and how far out at sea. */
  kind: Uint8Array
  high: Float32Array
  far: Float32Array
  /** How far a pixel of the page is from the shore, in pixels: above 0 on land. */
  ashore: (px: number, py: number) => number
  /** One of `GROUND` for each tile, without the trails. */
  ground: Uint8Array
  /** The trails between places that lie near each other, tile by tile. */
  ways: readonly (readonly { x: number; y: number }[])[]
  /** The coasts and rivers that reach into this page. */
  outlines: readonly Outline[]
  /** How much memory it takes. */
  bytes: number
}

/** Samples slowly-varying noise on a world-aligned lattice so overlapping pages in
 * the same band evaluate identical values at every shared pixel. */
function between(
  step: number,
  ox: number,
  f: (wx: number, py: number) => number,
): (px: number, py: number) => number {
  const x0 = Math.floor(ox / step) * step
  const w = Math.ceil((ox + PXW - x0) / step) + 2
  const h = Math.ceil(PXH / step) + 2
  const v = new Float32Array(w * h)
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) v[y * w + x] = f(x0 + x * step, y * step)
  }
  return (px, py) => {
    const fx = (px + ox - x0) / step
    const fy = py / step
    const i = fx | 0
    const j = fy | 0
    const u = fx - i
    const t = fy - j
    const n = j * w + i
    return (v[n] * (1 - u) + v[n + 1] * u) * (1 - t) + (v[n + w] * (1 - u) + v[n + w + 1] * u) * t
  }
}

/** Looks at the land of one page. `places` are in page tile coordinates. */
export function* surveyPage(
  at: PageAt,
  globe: Pick<Globe, 'ground' | 'relief' | 'offshore'>,
  outlines: readonly Outline[],
  places: readonly { x: number; y: number }[],
): Generator<void, Survey, void> {
  const tiles = places.map(p => ({ x: Math.floor(p.x), y: Math.floor(p.y) }))
  const cell = (x: number, y: number) => (y + A) * EW + x + A
  const kind = new Uint8Array(EW * EH)
  const high = new Float32Array(EW * EH)
  const far = new Float32Array(EW * EH)

  // A place stands in the middle of its tile.
  const shore = shoreOf(at, outlines, tiles.map(p => ({ x: p.x + 0.5, y: p.y + 0.5 })))
  yield
  /** How far a pixel is from the shore, in pixels: above 0 on land. */
  const ashore = (px: number, py: number): number => {
    const x = (px + 0.5) / FINE - 0.5 + BEYOND, y = (py + 0.5) / FINE - 0.5 + BEYOND
    const i = x | 0, j = y | 0, u = x - i, v = y - j, n = j * CW + i
    return (shore[n] * (1 - u) + shore[n + 1] * u) * (1 - v) + (shore[n + CW] * (1 - u) + shore[n + CW + 1] * u) * v
  }

  for (let y = -A; y < PH + A; y += 1) {
    if (y % 24 === 0) yield
    for (let x = -A; x < PW + A; x += 1) {
      const { lat, lon } = offPage(at, x + 0.5, y + 0.5)
      const n = cell(x, y)
      if (Math.abs(lat) > 89.9) { kind[n] = ICE; continue }
      const c = cellAt(lat, lon)
      kind[n] = growsAt(globe, lat, lon)
      high[n] = globe.ground[c] ? globe.relief[c] / 255 : 0
      far[n] = globe.offshore[c]
    }
  }

  const ground = new Uint8Array(PW * PH)
  for (let y = 0; y < PH; y += 1) {
    for (let x = 0; x < PW; x += 1) {
      const s = ashore((x + 0.5) * T, (y + 0.5) * T)
      ground[y * PW + x] = s < -1 ? GROUND.sea : s < 9 ? GROUND.sand : GROUND.land
    }
  }
  yield

  // --- Trails between neighbouring places ---
  const ways: { x: number; y: number }[][] = []
  const trodden = new Uint8Array(PW * PH)
  const on = (p: { x: number; y: number }) => p.x > 0 && p.y > 0 && p.x < PW - 1 && p.y < PH - 2
  for (let i = 0; i < tiles.length; i += 1) {
    if (i % 6 === 0) yield
    for (let j = i + 1; j < tiles.length; j += 1) {
      const a = tiles[i]
      const b = tiles[j]
      const r = Math.hypot(a.x - b.x, a.y - b.y) / 2
      if (r > 10 || r < 1 || !on(a) || !on(b)) continue
      const mx = (a.x + b.x) / 2
      const my = (a.y + b.y) / 2
      if (tiles.some((c, k) => k !== i && k !== j && Math.hypot(c.x - mx, c.y - my) < r * 0.96)) continue
      const way = findRoute(
        PW,
        PH,
        { x: a.x, y: a.y + 1 },
        { x: b.x, y: b.y + 1 },
        (x, y) => ground[y * PW + x] === GROUND.sea
          ? Infinity
          : trodden[y * PW + x]
            ? 0.5
            : 1 + high[cell(x, y)] * 4
              + noise2((x + at.from) / 3.4, (y + at.row * 500) / 3.4, 5) * 5
              + (ground[y * PW + x] === GROUND.sand ? 1.5 : 0),
        true,
      )
      if (!way || way.length > r * 4.2 + 4) continue
      ways.push(way)
      for (const s of way) trodden[s.y * PW + s.x] = 1
    }
  }
  yield

  const upper = at.lat + (PH / 2 + 2) * KM / DEG, lower = at.lat - (PH / 2 + 2) * KM / DEG, half = (PW / 2 + 2) * at.step
  const reaching = outlines.filter(one => one.south <= upper && one.north >= lower && Math.abs(turned((one.west + one.east) / 2 - at.lon)) - (one.east - one.west) / 2 <= half)
  return { at, kind, high, far, ashore, ground, ways, outlines: reaching, bytes: [kind, high, far, ground, shore].reduce((sum, { byteLength }) => sum + byteLength, 0) }
}

/** Paints one overland map page as a resumable generator so it can run either in a
 * Web Worker or in short slices on the main thread. `places` are in page tile coordinates. */
export function* paintPage(
  at: PageAt,
  globe: Pick<Globe, 'ground' | 'relief' | 'offshore'>,
  outlines: readonly Outline[],
  places: readonly { x: number; y: number }[],
): Generator<void, Page, void> {
  return yield* paintSurvey(yield* surveyPage(at, globe, outlines, places))
}

export function* paintSurvey({ at, kind, high, far, ashore, ground: dry, ways, outlines }: Survey): Generator<void, Page, void> {
  const cell = (x: number, y: number) => (y + A) * EW + x + A
  const ground = dry.slice()
  // --- Pixel-by-pixel ground and sea ---
  const colors = new Tones()
  const tones = new Uint16Array(PXW * PXH)
  const ox = at.from * T
  const oy = at.row * 9000
  const { water, sand, dirt, snow } = RAMPS
  /** The colors of a river on land: its bank, where it is deep, and all else. */
  const rivers = [water[1], water[3], water[4]].map(tone => colors.of(tone, false))
  const soft = (t: number) => t * t * (3 - 2 * t)
  const bendX = between(7, ox, (wx, py) => (noise2(wx / 21, (py + oy) / 21, 75) - 0.5) * 19)
  const bendY = between(7, ox, (wx, py) => (noise2(wx / 21, (py + oy) / 21, 76) - 0.5) * 19)
  const broad = between(
    6,
    ox,
    (wx, py) => noise2(wx / 46, (py + oy) / 38, 60) * 0.57
      + noise2(wx / 23, (py + oy) / 19, 161) * 0.29
      + noise2(wx / 12, (py + oy) / 10, 262) * 0.14,
  )
  const swell = between(8, ox, (wx, py) => noise2(wx / 60, (py + oy) / 32, 72) - 0.5)
  const run = new Uint8Array(PXW)
  const four = (a: number, b: number, c: number, d: number, u: number, v: number) =>
    (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v
  const pebble = blend(RAMPS.stone, RAMPS.dirt, 0.35)
  // That far from the equator beaches are stones, whatever grows behind them.
  const north = Math.abs(at.lat) > 52

  for (let py = 0; py < PXH; py += 1) {
    if (py % 10 === 0) yield
    for (let px = 0; px < PXW; px += 1) {
      const wx = px + ox
      const wy = py + oy
      const fx = (px + bendX(px, py)) / T - 0.5 + A
      const fy = (py + bendY(px, py)) / T - 0.5 + A
      const i = clamp(Math.floor(fx), 0, EW - 2)
      const j = clamp(Math.floor(fy), 0, EH - 2)
      const n = j * EW + i
      let from = ashore(px, py)
      let waver = 0
      const near = from > -5 && from < 14
      if (near) {
        waver = noise2(wx / 5, wy / 5, 70) * 0.62 + noise2(wx / 2, wy / 2, 71) * 0.38 - 0.5
        from += waver * 1.6
      }
      const slip = (hash2(wx, wy, 77) - 0.5) * 0.8
      const k = kind[clamp(Math.round(fy + slip), 0, EH - 1) * EW + clamp(Math.round(fx - slip), 0, EW - 1)]
      const cold = north || COLD.has(k)
      let tone: Color
      if (from < 0) {
        const bank = run[px]
        if (bank < 200) run[px] += 1
        // Below land one sees its edge, but not in a channel that is hardly wider than that.
        const edge = bank < 6 && py > 5 && py < PXH - 8 && ashore(px, py + 7 - bank) < -1
        if (edge && bank < 4) {
          tone = k === ICE ? snow[bank < 2 ? 2 : 1] : cold ? pebble[bank < 2 ? 2 : 1] : sand[bank < 2 ? 2 : 1]
        } else if (edge) {
          tone = water[1]
        } else {
          const u = soft(clamp(fx - i, 0, 1)), v = soft(clamp(fy - j, 0, 1))
          const out = -from / T
          const deep = (out < 4.6 ? out : Math.max(4.6, four(far[n], far[n + 1], far[n + EW], far[n + EW + 1], u, v)))
            + swell(px, py) * Math.min(2.6, out * 1.4) + (((wx ^ wy) & 1) - 0.5) * 0.12
          tone = deep < 0.55 ? water[4] : deep < 1.7 ? water[3] : deep < 3.6 ? mix(water[3], water[2], 0.5) : deep < 9 ? water[2] : mix(water[2], water[1], 0.34)
          const roll = hash2(Math.floor((wx + (Math.floor(wy / 5) % 3) * 9) / 26), Math.floor(wy / 5), 73)
          if (roll > 0.86 && wy % 5 === 2 && out > 0.5) {
            const s = ((wx + (Math.floor(wy / 5) % 3) * 9) % 26 + 26) % 26
            const long = 4 + (roll - 0.86) * 60
            if (s > 6 && s < 6 + long) tone = deep < 1.7 ? water[5] : deep < 3.6 ? water[4] : water[3]
          }
        }
      } else {
        run[px] = 0
        const l = LAWN[k]
        const m = broad(px, py) + (((wx ^ wy) & 1) - 0.5) * 0.014
        tone = l.broad[m < 0.38 ? 0 : m < 0.45 ? 1 : m < 0.56 ? 2 : m < 0.64 ? 3 : 4]
        const cx = Math.floor(wx / 7)
        const cy = Math.floor(wy / 6)
        const pick = hash2(cx, cy, 61)
        if (pick < l.tufts) {
          const tx = wx - cx * 7 - 1 - Math.floor(pick * 9)
          const ty = wy - cy * 6
          if (ty === 4 && tx >= 0 && tx <= 2) tone = l.dark
          else if (ty === 3 && (tx === 0 || tx === 2)) tone = l.stalk
          else if (ty === 2 && tx === 1 && pick < 0.12) tone = l.tip
        }
        if (near && k !== ICE) {
          // Sand where it is warm, and a narrow strip of stones where it is not.
          const wide = (cold ? 2.2 : 6.2) + waver * 3
          const r = cold ? pebble : sand
          if (from < wide) {
            const grit = hash2(wx, wy, 78)
            tone = from < 1.2 ? r[2] : grit > 0.985 ? r[5] : grit < 0.02 ? r[2] : m > 0.56 ? mix(r[3], r[4], 0.7) : r[3]
          } else if (!cold && from < wide + 1.2) {
            tone = l.rim
          }
        } else if (near && from < 1.4) tone = snow[5]
      }
      tones[py * PXW + px] = colors.of(tone, from < 0)
    }
  }

  // --- Rivers and trails drawn on top ---
  /** How far inside of a line a pixel lies, in steps of a fortieth of a pixel. */
  const line = new Uint8Array(PXW * PXH)
  const dab = (x: number, y: number, r: number) => {
    const x0 = Math.max(0, Math.floor(x - r))
    const x1 = Math.min(PXW - 1, Math.ceil(x + r))
    const y0 = Math.max(0, Math.floor(y - r * 0.86))
    const y1 = Math.min(PXH - 1, Math.ceil(y + r * 0.86))
    for (let py = y0; py <= y1; py += 1) {
      for (let px = x0; px <= x1; px += 1) {
        const val = Math.min(255, (r - Math.hypot(px - x, (py - y) / 0.86)) * STEPS)
        if (val > line[py * PXW + px]) line[py * PXW + px] = val
      }
    }
  }

  for (const one of outlines) {
    if (!isRiver(one)) continue
    const wide = 1.1 + sizeOfRiver(one) * 0.4 + 1.2
    let last: { x: number; y: number } | null = null
    for (let nth = 0; nth < one.lon.length; nth += 1) {
      const x = (PW / 2 + turned(one.lon[nth] - at.lon) / at.step) * T, y = (PH / 2 - (one.lat[nth] - at.lat) * DEG / KM) * T
      if (last && Math.abs(x - last.x) < PXW && Math.min(x, last.x) < PXW + 40 && Math.max(x, last.x) > -40 && Math.min(y, last.y) < PXH + 40 && Math.max(y, last.y) > -40) {
        const steps = Math.max(1, Math.ceil(Math.hypot(x - last.x, y - last.y) / 1.2))
        // It rises from nothing.
        for (let step = 0; step < steps; step += 1) dab(last.x + (x - last.x) * step / steps, last.y + (y - last.y) * step / steps, Math.min(wide, 1.6 + (nth - 1 + step / steps) * 0.35))
      }
      last = { x, y }
    }
  }
  yield

  for (let i = 0; i < line.length; i += 1) {
    if (!line[i] || colors.isWet(tones[i])) continue
    const val = line[i] / STEPS
    const x = i % PXW
    const y = (i / PXW) | 0
    const k = kind[cell(x >> 4, y >> 4)]
    tones[i] = val < 1.1 ? colors.of(LAWN[k].rim, false) : rivers[val < 2 && (i >= PXW ? line[i - PXW] < 1.2 * STEPS : true) ? 0 : val > 3 ? 1 : 2]
  }
  yield

  line.fill(0)
  for (const way of ways) {
    const pts = way.map((p, idx) =>
      idx === 0 || idx === way.length - 1
        ? p
        : { x: (way[idx - 1].x + p.x * 2 + way[idx + 1].x) / 4, y: (way[idx - 1].y + p.y * 2 + way[idx + 1].y) / 4 },
    )
    for (let i = 0; i + 1 < pts.length; i += 1) {
      for (let t = 0; t < 1; t += 0.08) {
        const x = pts[i].x + (pts[i + 1].x - pts[i].x) * t + 0.5
        const y = pts[i].y + (pts[i + 1].y - pts[i].y) * t + 0.5
        dab(
          x * T + (noise2((x + at.from) * 0.7, y * 0.7, 5) - 0.5) * 9,
          y * T + (noise2((x + at.from) * 0.7, y * 0.7, 6) - 0.5) * 9,
          5.4,
        )
      }
    }
  }
  yield

  for (let i = 0; i < line.length; i += 1) {
    if (!line[i]) continue
    const x = i % PXW
    const y = (i / PXW) | 0
    const wx = x + ox
    const val = line[i] / STEPS / 5.4 + (hash2(wx, y, 8) - 0.5) * 0.22
    if (val < 0.16 || colors.isWet(tones[i])) continue
    const grit = hash2(wx, y, 9)
    tones[i] = colors.of(rivers.includes(tones[i])
      ? RAMPS.wood[(y % 4) === 3 ? 1 : val < 0.4 ? 5 : 3]
      : val < 0.3
        ? mix(colors.live[tones[i]], dirt[2], 0.55)
        : grit > 0.95
          ? dirt[5]
          : grit < 0.06
            ? dirt[3]
            : val > 0.62
              ? dirt[4]
              : mix(dirt[4], dirt[3], 0.5), false)
  }
  yield

  // All over the land in the dusk under the brambles lies what fell out of them.
  for (let y = 0; y < PH; y += 1) {
    for (let x = 0; x < PW; x += 1) {
      const [X, Y] = [x + at.from, y + at.row * 777]
      if (ground[y * PW + x] === GROUND.sea || hash2(X, Y, 71) > 0.085) continue
      const { width, height, data } = litter(X * 31 + Y)
      const [left, top] = [x * T + Math.floor(hash2(X, Y, 72) * 8), y * T + Math.floor(hash2(X, Y, 73) * 8)]
      for (let j = 0; j < height && top + j < PXH; j += 1) {
        for (let i = 0; i < width && left + i < PXW; i += 1) {
          const n = (top + j) * PXW + left + i
          if (data[j * width + i] && !colors.isWet(tones[n])) tones[n] = colors.strewn(tones[n], data[j * width + i])
        }
      }
    }
  }
  yield

  for (const way of ways) {
    for (const s of way) {
      if (ground[s.y * PW + s.x] !== GROUND.sea) ground[s.y * PW + s.x] = GROUND.trail
    }
  }

  const rag = new Float32Array((PW * 2 + 1) * (PH * 2 + 1))
  for (let j = 0; j <= PH * 2; j += 1) {
    if (j % 40 === 0) yield
    for (let i = 0; i <= PW * 2; i += 1) {
      const { lat, lon } = offPage(at, i / 2, j / 2)
      rag[j * (PW * 2 + 1) + i] = ragAt(clamp(lat, -89, 89), lon)
    }
  }

  const cutKind = Uint8Array.from({ length: PW * PH }, (_, i) => kind[cell(i % PW, (i / PW) | 0)])
  const cutHigh = Uint8Array.from({ length: PW * PH }, (_, i) => Math.round(high[cell(i % PW, (i / PW) | 0)] * 100))

  return { at, ground, kind: cutKind, high: cutHigh, rag, tones, live: Uint32Array.from(colors.live), pale: Uint32Array.from(colors.pale) }
}
