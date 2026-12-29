import { DEG, KINDS, KM, LINE, RAD, TILLED, ragAt } from '../../../domain/world/land'
import { hash2, noise2 } from '../../../domain/world/noise'
import { isRiver, landIn, shoreIn, sizeOfRiver, type Outline } from '../../../domain/world/outlines'
import { groundShadow, rock } from '../art/furniture'
import { plant } from '../art/flora'
import { CLEAR, RAMPS, color, mix, type Color } from '../art/palette'
import type { Sprite } from '../art/pixels'
import { raiseRange, type Peak } from '../art/relief'
import { dusk, hushed, litter, sunk, thicket } from '../art/thorns'
import { blend } from '../art/turf'
import { WOODS, groveAt, isWest, mountainOn, plantsOf, treesIn } from './growth'
import { A, COLD, EH, EW, FOOTHOLD, GROUND, ICE, LAWN, LEAF, LT, PH, PW, T, offPage, turnedWest, type PageAt, type Survey } from './page'

/** The map from closer by: a page cut into leaves of 8 by 8 tiles, and each tile drawn anew with four times as many pixels
 * across. It is the same land from the same survey, with the same coasts, rivers, trails, woods and mountains in the same
 * places, only that there is room now for what a page can only hint at: single trees, fields, the banks of a river. A
 * leaf is one finished picture. It is painted in the worker, before anybody is close enough to need it. */

export const LPX = LT * LEAF
/** How many of its pixels make one of the page. */
const K = LT / T

// --- What anybody has to know who draws the same land from still closer by. Spots are counted in tiles of a page. ---

/** Where two kinds of land meet does not follow the tiles: so many tiles off, across or down, lies the one that a spot is like. */
export const bent = ({ from, row }: PageAt, x: number, y: number, down: 0 | 1): number =>
  (noise2((from + x) * T / 21, (y * T + row * 9000) / 21, 75 + down) - 0.5) * 19 / T + (noise2((from + x) * LT / 34, (y + row * 1000) * LT / 34, 85 + down) - 0.5) * 0.5
/** The shore as it is known runs in long straight lines. Bays and headlands are smaller than that: so many pixels of a leaf. */
export const crooked = ({ from, row }: PageAt, x: number, y: number): number => {
  const [wx, wy] = [(from + x) * LT, (y + row * 1000) * LT]
  return (noise2(wx / 27, wy / 27, 83) - 0.5) * 15 + (noise2(wx / 9, wy / 9, 84) - 0.5) * 6
}
/** Shallow and deep water lie beside each other, however far it is from the shore. */
export const swelling = ({ from, row }: PageAt, x: number, y: number): number =>
  noise2((from + x) * T / 60, (y * T + row * 9000) / 32, 72) - 0.5 + (noise2((from + x) * LT / 70, (y + row * 1000) * LT / 30, 87) - 0.5) * 0.5
/** Goes along the rivers in a part of a page, from its upper left corner on, dab by dab: where each of them lies, and half of how wide the
 * river is there. All of it in pixels of a leaf. */
export function alongRivers(on: PageAt, outlines: readonly Outline[], { x: left, y: top, wide, high }: { x: number; y: number; wide: number; high: number }, dab: (x: number, y: number, r: number) => void): void {
  const [gx, gy] = [(on.from + left) * LT, (top + on.row * 1000) * LT], room = M + 30
  for (const one of outlines) {
    if (!isRiver(one)) continue
    const most = 2.6 + sizeOfRiver(one) * 1.15
    let last: { x: number; y: number } | null = null
    for (let nth = 0; nth < one.lon.length; nth += 1) {
      const x = (PW / 2 + turnedNear(one.lon[nth] - on.lon) / on.step - left) * LT, y = (PH / 2 - (one.lat[nth] - on.lat) * DEG / KM - top) * LT
      if (last && Math.abs(x - last.x) < LPX * 4 && Math.min(x, last.x) < wide + room && Math.max(x, last.x) > -room && Math.min(y, last.y) < high + room && Math.max(y, last.y) > -room) {
        const steps = Math.max(1, Math.ceil(Math.hypot(x - last.x, y - last.y) / 2))
        for (let step = 0; step < steps; step += 1) {
          const [ox, oy] = [last.x + (x - last.x) * step / steps, last.y + (y - last.y) * step / steps]
          dab(ox + (noise2((gx + ox) / 38, (gy + oy) / 38, 88) - 0.5) * 26, oy + (noise2((gx + ox) / 38, (gy + oy) / 38, 89) - 0.5) * 22, Math.min(most, 1.8 + (nth - 1 + step / steps) * 0.9))
        }
      }
      last = { x, y }
    }
  }
}

/** So far around a leaf things stand that reach into it, and roads run. */
const M = 48
const WIDE = LPX + M * 2

export interface LeafAsk {
  /** Its corner on the page, in tiles. */
  x: number
  y: number
  /** The free land around places, in tiles of the page, and how brightly its edge shines. */
  discs: readonly { x: number; y: number; r: number; power: number }[]
  /** The places near it: the foot of each, half of how wide its picture is, in tiles, and whether people till the land there. */
  places: readonly { x: number; y: number; wide: number; tilled: boolean }[]
}

export interface Leaf {
  pixels: Uint32Array
  /** Whether there is open water, for each 16 by 16 pixels. */
  wet: Uint8Array
}

const clamp = (v: number, a: number, b: number) => v < a ? a : v > b ? b : v
const soft = (t: number) => t * t * (3 - 2 * t)
const once = <X,>(make: () => X) => { let made: X | null = null; return () => (made ??= make()) }

/** The coast is worked out on a grid of its own, one cell to so many pixels, and so many cells beyond the leaf. */
const FINE = 2
const EDGE = 32
const CELLS = LPX / FINE + EDGE * 2

/** Slowly varying noise, worked out only every few pixels. Neighbors ask at the same spots of the world, so nothing shows
 * where two leaves meet. */
function between(step: number, f: (px: number, py: number) => number): (px: number, py: number) => number {
  const from = Math.ceil(M / step) * step, w = Math.ceil((LPX + from * 2) / step) + 2
  const v = new Float32Array(w * w)
  for (let y = 0; y < w; y += 1) for (let x = 0; x < w; x += 1) v[y * w + x] = f(x * step - from, y * step - from)
  return (px, py) => {
    const fx = (px + from) / step, fy = (py + from) / step, i = fx | 0, j = fy | 0, u = fx - i, t = fy - j, n = j * w + i
    return (v[n] * (1 - u) + v[n + 1] * u) * (1 - t) + (v[n + w] * (1 - u) + v[n + w + 1] * u) * t
  }
}

/** What becomes of a color in the dusk, remembered: a leaf has few of them. */
const DUSKS = 4096
const [asked, answered] = [new Uint32Array(DUSKS), new Uint32Array(DUSKS)]
function dusked(tone: Color): Color {
  const h = Math.imul(tone & 0xffffff, 0x9e3779b1) >>> 20
  if (asked[h] === tone) return answered[h]
  asked[h] = tone
  return answered[h] = dusk(tone)
}

const paled = new WeakMap<Sprite, Sprite>()
const paleOf = (art: Sprite): Sprite => { const known = paled.get(art) ?? hushed(art); paled.set(art, known); return known }

interface Stood { art: Sprite; ax: number; ay: number; shade: number }
const SHAPES = 14
const brambles = once(() => (['sprig', 'low', 'high'] as const).map((kind, size) => Array.from({ length: SHAPES }, (_, nth): Stood => { const { art, anchor } = thicket(kind, nth); return { art: sunk(art), ax: anchor.x, ay: anchor.y, shade: [13, 22, 40][size] } })))
const hedges = once(() => [RAMPS.pink, RAMPS.gold, RAMPS.white].flatMap(petals => Array.from({ length: 5 }, (_, nth): Stood => { const { art, anchor } = thicket('low', nth, petals); return { art, ax: anchor.x, ay: anchor.y, shade: 22 } })))
const stones = once(() => Array.from({ length: 5 }, (_, nth): Stood => { const { art, anchor } = rock(nth * 7 + 3); return { art, ax: anchor.x, ay: anchor.y, shade: 14 } }))
const blooms = once(() => Array.from({ length: 6 }, (_, nth): Stood => { const art = plant('flowers', nth * 5 + 2); return { art, ax: art.width >> 1, ay: art.height - 2, shade: 0 } }))
const shrubs = once(() => Array.from({ length: 4 }, (_, nth): Stood => { const art = plant('bush', nth * 17 + 4); return { art, ax: art.width >> 1, ay: art.height - 2, shade: 14 } }))
const shades = new Map<number, Sprite>()
const shadeOf = (wide: number): Sprite => { const known = shades.get(wide) ?? groundShadow(wide, Math.round(wide * 0.3) + 2); shades.set(wide, known); return known }

const GLOW: readonly Color[] = [RAMPS.gold[3], RAMPS.gold[4], RAMPS.gold[5], color('ffffff')]
const TINT = [0.3, 0.5, 0.68, 0.9] as const
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(v => (v + 0.5) / 16)
/** How brightly the edge shines, so many tiles from it: narrower than on the page, where it has to be seen from far off. */
const shine = (d: number): number => Math.abs(d) < 0.035 ? 1.25 : d > 0 ? d < 0.8 ? 0.86 * (1 - d / 0.8) ** 1.7 : 0 : d > -0.45 ? 0.8 * (1 + d / 0.45) ** 1.5 : 0

/** What people grow around a place that is free: wheat, something green, and earth that was just turned. */
const FIELD = { wide: 52, high: 34, from: 0.7, to: 2.3 }

export function* paintLeaf(survey: Survey, { x: left, y: top, discs, places }: LeafAsk): Generator<void, Leaf, void> {
  const { at, kind, high, far, ashore, ways, outlines } = survey
  /** The corner of the leaf in the pixels of the whole band, so that every page of it says the same. */
  const [gx, gy] = [(at.from + left) * LT, (top + at.row * 1000) * LT]
  const pixels = new Uint32Array(LPX * LPX), wet = new Uint8Array(LPX * LPX)
  const tileOf = (tx: number, ty: number) => clamp(ty + A, 0, EH - 1) * EW + clamp(tx + A, 0, EW - 1)

  // --- Where the shore is ---
  const cells = LT / FINE, across = at.step / cells, down = KM / DEG / cells
  const land = landIn(outlines, { west: turnedWest((at.from + left) * cells - EDGE, across), north: at.lat + (PH / 2 - top) * KM / DEG + EDGE * down, across, down, width: CELLS, height: CELLS })
  const reach = FOOTHOLD * K / FINE
  for (const place of places) {
    const [cx, cy] = [(Math.floor(place.x) + 0.5 - left) * cells + EDGE, (Math.floor(place.y - 0.5) + 0.5 - top) * cells + EDGE]
    for (let y = Math.max(0, Math.floor(cy - reach)); y <= Math.min(CELLS - 1, cy + reach); y += 1) for (let x = Math.max(0, Math.floor(cx - reach)); x <= Math.min(CELLS - 1, cx + reach); x += 1) {
      const n = y * CELLS + x
      land[n] = Math.max(land[n], Math.min(1, reach - Math.hypot(x + 0.5 - cx, (y + 0.5 - cy) * 1.15)))
    }
  }
  yield
  const mixed = land.some(share => share >= 0.5) && land.some(share => share < 0.5)
  const shore = mixed ? shoreIn(land, CELLS, CELLS, EDGE) : null
  /** How far a pixel is from the shore, in pixels: above 0 on land. */
  const inland = (px: number, py: number): number => {
    if (shore) {
      const x = clamp((px + 0.5) / FINE - 0.5 + EDGE, 0, CELLS - 1.001), y = clamp((py + 0.5) / FINE - 0.5 + EDGE, 0, CELLS - 1.001)
      const i = x | 0, j = y | 0, u = x - i, v = y - j, n = j * CELLS + i
      const near = ((shore[n] * (1 - u) + shore[n + 1] * u) * (1 - v) + (shore[n + CELLS] * (1 - u) + shore[n + CELLS + 1] * u) * v) * FINE
      if (Math.abs(near) < (EDGE - 4) * FINE) return near
      return Math.sign(near) * Math.max(Math.abs(near), Math.abs(ashore((left * LT + px) / K, (top * LT + py) / K)) * K)
    }
    return (land[0] >= 0.5 ? 1 : -1) * Math.max(EDGE * FINE, Math.abs(ashore((left * LT + px) / K, (top * LT + py) / K)) * K)
  }
  const bays = between(4, (px, py) => crooked(at, left + px / LT, top + py / LT))

  // --- What grows where ---
  const [px0, py0] = [(at.from + left) * T, top * T + at.row * 9000]
  const [bendX, bendY] = ([0, 1] as const).map(down => between(16, (px, py) => bent(at, left + px / LT, top + py / LT, down)))
  const grows = (px: number, py: number): number => kind[tileOf(Math.floor(left + px / LT + bendX(px, py)), Math.floor(top + py / LT + bendY(px, py)))]
  /** For blocks of 16 pixels: what grows in all of them, or 255 where two kinds meet. */
  const B = 16, blocks = LPX / B
  const corner = Uint8Array.from({ length: (blocks + 1) ** 2 }, (_, n) => grows((n % (blocks + 1)) * B, Math.floor(n / (blocks + 1)) * B))
  const block = Uint8Array.from({ length: blocks * blocks }, (_, n) => { const o = Math.floor(n / blocks) * (blocks + 1) + n % blocks, is = corner[o]; return corner[o + 1] === is && corner[o + blocks + 1] === is && corner[o + blocks + 2] === is ? is : 255 })
  yield

  const broad = between(6, (px, py) => (noise2((px0 + px / K) / 46, (py0 + py / K) / 38, 60) - 0.5) * 0.5 + 0.5
    + (noise2((gx + px) / 46, (gy + py) / 38, 160) - 0.5) * 0.42 + (noise2((gx + px) / 23, (gy + py) / 19, 161) - 0.5) * 0.2 + (noise2((gx + px) / 12, (gy + py) / 10, 262) - 0.5) * 0.1)
  const swell = between(8, (px, py) => swelling(at, left + px / LT, top + py / LT))

  // --- Where the land is free ---
  /** Every half of a tile, as on the page. */
  const H = 32, around = 2, span = LEAF * 2 + 1 + around * 2
  const S = new Float32Array(span * span), glows = new Float32Array(span * span)
  const cos = Math.cos(at.lat * RAD)
  for (let j = 0; j < span; j += 1) {
    const y = top + (j - around) / 2, squeeze = Math.max(0.02, Math.cos(clamp(at.lat - (y - PH / 2) * KM / DEG, -89, 89) * RAD)) / cos
    for (let i = 0; i < span; i += 1) {
      const x = left + (i - around) / 2, { lat, lon } = offPage(at, x, y)
      let best = -99, power = 0
      for (const disc of discs) { if (disc.r <= 0) continue; const is = disc.r - Math.hypot((x - disc.x) * squeeze, y - disc.y); if (is > best) { best = is; power = disc.power } }
      S[j * span + i] = best < -90 ? best : best + ragAt(clamp(lat, -89, 89), lon)
      glows[j * span + i] = power
    }
  }
  /** How far inside of free land a pixel lies, in tiles. */
  const freedom = (px: number, py: number): number => {
    const x = clamp(px / H + around, 0, span - 1.001), y = clamp(py / H + around, 0, span - 1.001), i = x | 0, j = y | 0, u = x - i, v = y - j, n = j * span + i
    return (S[n] * (1 - u) + S[n + 1] * u) * (1 - v) + (S[n + span] * (1 - u) + S[n + span + 1] * u) * v - LINE
  }
  const allCovered = S.every(s => s < LINE - 1), allFree = S.every(s => s > LINE + 1)
  const covered = (px: number, py: number): boolean => allCovered || (!allFree && freedom(px, py) < 0)

  // --- Rivers and trails, as lines on the land ---
  const STEPS = 12
  const line = (dabs: (dab: (x: number, y: number, r: number) => void) => void): Uint8Array | null => {
    let mask: Uint8Array | null = null
    dabs((x, y, r) => {
      const x0 = Math.max(-M, Math.floor(x - r)), x1 = Math.min(LPX + M - 1, Math.ceil(x + r)), y0 = Math.max(-M, Math.floor(y - r * 0.86)), y1 = Math.min(LPX + M - 1, Math.ceil(y + r * 0.86))
      if (x1 < x0 || y1 < y0) return
      mask ??= new Uint8Array(WIDE * WIDE)
      for (let py = y0; py <= y1; py += 1) for (let px = x0; px <= x1; px += 1) {
        const is = Math.min(255, (r - Math.hypot(px - x, (py - y) / 0.86)) * STEPS), n = (py + M) * WIDE + px + M
        if (is > mask[n]) mask[n] = is
      }
    })
    return mask
  }
  const near = (x1: number, y1: number, x2: number, y2: number, room: number) => Math.min(x1, x2) < LPX + room && Math.max(x1, x2) > -room && Math.min(y1, y2) < LPX + room && Math.max(y1, y2) > -room
  const rivers = line(dab => alongRivers(at, outlines, { x: left, y: top, wide: LPX, high: LPX }, dab))
  const trails = line(dab => {
    for (const way of ways) {
      const spots = way.map((p, nth) => nth === 0 || nth === way.length - 1 ? p : { x: (way[nth - 1].x + p.x * 2 + way[nth + 1].x) / 4, y: (way[nth - 1].y + p.y * 2 + way[nth + 1].y) / 4 })
      for (let nth = 0; nth + 1 < spots.length; nth += 1) {
        const [a, b] = [spots[nth], spots[nth + 1]]
        if (!near((a.x - left) * LT, (a.y - top) * LT, (b.x - left) * LT, (b.y - top) * LT, M + LT)) continue
        for (let t = 0; t < 1; t += 0.03) {
          const x = a.x + (b.x - a.x) * t + 0.5, y = a.y + (b.y - a.y) * t + 0.5
          const [ox, oy] = [(x + at.from) * 0.7, y * 0.7]
          const [ex, ey] = [(x - left) * LT + (noise2(ox, oy, 5) - 0.5) * 9 * K, (y - top) * LT + (noise2(ox, oy, 6) - 0.5) * 9 * K]
          dab(ex + (noise2((gx + ex) / 23, (gy + ey) / 23, 90) - 0.5) * 9, ey + (noise2((gx + ex) / 23, (gy + ey) / 23, 91) - 0.5) * 9, 6.2)
        }
      }
    }
  })
  yield
  const onLine = (mask: Uint8Array | null, px: number, py: number) => mask === null || px < -M || py < -M || px >= LPX + M || py >= LPX + M ? 0 : mask[(py + M) * WIDE + px + M] / STEPS

  // --- Fields around the places whose people are out on their land again ---
  const tilled = places.filter(place => place.tilled), lots = new Map<number, number>()
  /** What is grown on the lot around a spot, or 0. A lot is tilled as a whole or not at all, and only on dry, free land. */
  const fieldAt = (px: number, py: number): number => {
    const [column, row] = [Math.floor((gx + px) / FIELD.wide), Math.floor((gy + py) / FIELD.high)], lot = row * 65536 + column, known = lots.get(lot)
    if (known !== undefined) return known
    const [x, y] = [column * FIELD.wide - gx, row * FIELD.high - gy], [mx, my] = [x + FIELD.wide / 2, y + FIELD.high / 2], chance = hash2(column, row, 95)
    let least = Infinity, grown = 0
    for (const place of tilled) least = Math.min(least, Math.hypot(left + mx / LT - place.x, (top + my / LT - place.y) * 1.25) - place.wide * 0.4)
    if (least <= FIELD.to && least >= FIELD.from && chance <= 0.62 - (least - FIELD.from) * 0.24
      && [[mx, my], [x, y], [x + FIELD.wide, y], [x, y + FIELD.high], [x + FIELD.wide, y + FIELD.high]].every(([cx, cy]) => inland(cx, cy) > 30 && freedom(cx, cy) > 0.35)) grown = 1 + Math.floor(chance * 97) % 3
    lots.set(lot, grown)
    return grown
  }

  // --- The ground, pixel by pixel ---
  const { water, sand, dirt, snow, wood } = RAMPS
  const pebble = blend(RAMPS.stone, RAMPS.dirt, 0.35)
  const north = Math.abs(at.lat) > 52
  const run = new Uint8Array(LPX).fill(255)
  const deepAt = (px: number, py: number) => {
    const fx = left + px / LT - 0.5 + A, fy = top + py / LT - 0.5 + A, i = clamp(Math.floor(fx), 0, EW - 2), j = clamp(Math.floor(fy), 0, EH - 2), n = j * EW + i, u = soft(clamp(fx - i, 0, 1)), v = soft(clamp(fy - j, 0, 1))
    return (far[n] * (1 - u) + far[n + 1] * u) * (1 - v) + (far[n + EW] * (1 - u) + far[n + EW + 1] * u) * v
  }
  const wheat = [RAMPS.gold[4], RAMPS.gold[5], RAMPS.gold[3]] as const, greens = [RAMPS.leaf[3], RAMPS.leaf[4], RAMPS.leaf[2]] as const, soil = [dirt[3], RAMPS.leaf[4], dirt[2]] as const
  // A few rows more at the top, so that the shade below a bank goes on from one leaf to the next.
  for (let py = -9; py < LPX; py += 1) {
    if (py % 24 === 0) yield
    const wy = gy + py
    for (let px = 0; px < LPX; px += 1) {
      const wx = gx + px
      let from = inland(px, py)
      let waver = 0
      const close = from > -26 && from < 40
      if (close) {
        from += bays(px, py)
        waver = noise2(wx / 5, wy / 5, 70) * 0.62 + noise2(wx / 2, wy / 2, 71) * 0.38 - 0.5
        from += waver * 2
      }
      if (from < 0) { if (run[px] < 200) run[px] += 1 } else run[px] = 0
      if (py < 0) continue
      const o = py * LPX + px
      const is = block[(py >> 4) * blocks + (px >> 4)]
      const k = is !== 255 ? is : grows(px + (noise2(wx / 4, wy / 4, 92) - 0.5) * 22, py + (noise2(wx / 4, wy / 4, 93) - 0.5) * 22)
      const cold = north || COLD.has(k)
      let tone: Color
      if (from < 0) {
        const bank = run[px]
        if (bank < 7 && from < -1.5) {
          const edge = k === ICE ? snow : cold ? pebble : sand
          tone = bank < 5 ? edge[bank < 3 ? 2 : 1] : water[1]
        } else {
          const out = -from / LT
          const deep = (out < 4.6 ? out : Math.max(4.6, deepAt(px, py))) + swell(px, py) * Math.min(2.6, out * 1.4) + (((wx ^ wy) & 1) - 0.5) * 0.05
          tone = from > -2.4 && waver > -0.12 ? water[5] : deep < 0.3 ? mix(water[4], water[5], 0.3) : deep < 0.62 ? water[4] : deep < 1.7 ? water[3] : deep < 3.6 ? mix(water[3], water[2], 0.5) : deep < 9 ? water[2] : mix(water[2], water[1], 0.34)
          const line = Math.floor(wy / 5), shift = wx + (line % 3) * 9, roll = hash2(Math.floor(shift / 26), line, 73)
          if (roll > 0.88 && wy - line * 5 === 2 && out > 0.12) {
            const s = shift - Math.floor(shift / 26) * 26, long = 4 + (roll - 0.88) * 60
            if (s > 6 && s < 6 + long) tone = deep < 1.7 ? water[5] : deep < 3.6 ? water[4] : water[3]
          }
          wet[o] = 1
        }
        wet[o] = 1
      } else {
        const l = LAWN[k]
        const m = broad(px, py) + (((wx ^ wy) & 1) - 0.5) * 0.014
        tone = l.broad[m < 0.38 ? 0 : m < 0.45 ? 1 : m < 0.56 ? 2 : m < 0.64 ? 3 : 4]
        const cx = Math.floor(wx / 7), cy = Math.floor(wy / 6), pick = hash2(cx, cy, 61)
        if (pick < l.tufts) {
          const tx = wx - cx * 7 - 1 - Math.floor(pick * 9), ty = wy - cy * 6
          if (ty === 4 && tx >= 0 && tx <= 2) tone = l.dark
          else if (ty === 3 && (tx === 0 || tx === 2)) tone = l.stalk
          else if (ty === 2 && tx === 1 && pick < 0.12) tone = l.tip
        }
        const river = onLine(rivers, px, py), trail = onLine(trails, px, py)
        const field = tilled.length > 0 && river === 0 && trail === 0 && TILLED.has(KINDS[k]) ? fieldAt(px, py) : 0
        if (field > 0) {
          const fx = wx - Math.floor(wx / FIELD.wide) * FIELD.wide, fy = wy - Math.floor(wy / FIELD.high) * FIELD.high
          const rim = Math.min(fx, FIELD.wide - 1 - fx, fy, FIELD.high - 1 - fy) + (noise2(wx / 5, wy / 5, 96) - 0.5) * 3
          const crop = field === 1 ? wheat : field === 2 ? greens : soil
          // Furrows run along it, and what grows in them stands in small tufts.
          if (rim > 3) tone = crop[fy % 4 === 3 ? 2 : fy % 4 === 1 && hash2(wx, fy >> 2, 97) > 0.62 ? 1 : 0]
          else if (rim > 2) tone = l.dark
        } else if (close && k !== ICE) {
          const beach = (cold ? 4.5 : 13) + waver * 7, r = cold ? pebble : sand
          if (from < beach) {
            const grit = hash2(wx, wy, 78)
            tone = from < 2 ? r[2] : grit > 0.988 ? r[5] : grit < 0.016 ? r[2] : m > 0.56 ? mix(r[3], r[4], 0.7) : r[3]
          } else if (!cold && from < beach + 1.4) tone = l.rim
        } else if (close && from < 2.5) tone = snow[5]
        if (river > 0) {
          const above = onLine(rivers, px, py - 3)
          tone = river < 1.2 ? l.rim : above < 1.2 ? RAMPS.dirt[river < 2 ? 1 : 2] : river > 6.5 ? water[2] : river > 3 ? water[3] : water[4]
          if (river >= 1.2 && above >= 1.2 && hash2(Math.floor((wx + wy) / 9), Math.floor(wy / 4), 74) > 0.86 && wy % 4 === 1) tone = water[5]
        }
        if (trail > 0) {
          const worn = trail / 6.2 + (hash2(wx, wy, 8) - 0.5) * 0.16, grit = hash2(wx, wy, 9)
          if (worn > 0.14) tone = river >= 1.2
            ? wood[wy % 5 === 4 ? 1 : worn < 0.34 ? 5 : 3]
            : worn < 0.28 ? mix(tone, dirt[2], 0.55) : grit > 0.96 ? dirt[5] : grit < 0.05 ? dirt[3] : worn > 0.6 ? dirt[4] : mix(dirt[4], dirt[3], 0.5)
        }
      }
      if (allCovered) { if (!wet[o]) tone = dusked(tone) } else if (!allFree) {
        const d = freedom(px, py) + (noise2(wx / 6, wy / 6, 94) - 0.5) * 0.12
        const dots = BAYER[(wy & 3) * 4 + (wx & 3)]
        if (d < 0 && !wet[o]) tone = dusked(tone)
        if (d < 0.9 && d > -0.5) {
          const power = glows[clamp(Math.round(py / H) + around, 0, span - 1) * span + clamp(Math.round(px / H) + around, 0, span - 1)]
          const level = Math.min(4, Math.floor(shine(d) * (0.1 + 0.9 * power ** 0.8) * (wet[o] ? 0.34 : 0.92) * 4 + dots * 0.95))
          if (level > 0) tone = mix(tone, GLOW[level - 1], TINT[level - 1])
        }
      }
      pixels[o] = tone
    }
  }

  // --- Mountains, with whatever stands behind them hidden ---
  const depth = Int16Array.from({ length: LPX * LPX }, (_, n) => Math.floor(n / LPX))
  const room = (x: number, y: number, more = 0): boolean => places.some(place => Math.hypot((left + x / LT - place.x) / (place.wide * 0.52 + 0.55 + more), (top + y / LT - place.y + 0.1) / (0.72 + place.wide * 0.16 + more)) < 1)
  const trodden = new Set(ways.flatMap(way => way.map(p => p.y * PW + p.x)))
  const peaks: Peak[] = []
  for (let ty = top - 2; ty <= top + LEAF + 3; ty += 1) for (let tx = left - 3; tx <= left + LEAF + 2; tx += 1) {
    if (tx < 0 || ty < 0 || tx >= PW || ty >= PH || survey.ground[ty * PW + tx] !== GROUND.land) continue
    if ([[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => trodden.has((ty + dy) * PW + tx + dx))) continue
    const n = tileOf(tx, ty), peak = mountainOn(KINDS[kind[n]], high[n], tx, ty, tx + at.from, ty + at.row * 777)
    if (!peak) continue
    const [x, y] = [(peak.x / T - left) * LT, (peak.y / T - top) * LT]
    if (room(x, y, 0.9)) continue
    peaks.push({ ...peak, x, y, reach: peak.reach * 3.7, high: peak.high * 2.7 })
  }
  raiseRange(pixels, depth, LPX, LPX, peaks, { gx, gy, below: 150, dim: ({ x, y }) => covered(x, y) ? dusked : null })
  yield

  // --- Whatever stands on it, the farthest from the viewer first ---
  const things: { x: number; y: number; of: Stood; pale: boolean }[] = []
  const put = (x: number, y: number, of: Stood, pale = false) => { if (x + of.art.width > 0 && x - of.art.width < LPX && y > 0 && y - of.art.height < LPX) things.push({ x: Math.round(x), y: Math.round(y), of, pale }) }
  const dry = (x: number, y: number, least: number) => { const from = inland(x, y); return from > least + 12 || (from > least - 12 && from + bays(clamp(x, -M, LPX + M - 1), clamp(y, -M, LPX + M - 1)) > least) }
  const steep = (x: number, y: number) => peaks.some(peak => Math.hypot(x - peak.x, (y - peak.y) * 1.6) < peak.reach * 0.92)
  const west = isWest(at.lon)
  const G = { x: 19, y: 13 }
  for (let row = Math.floor((gy - 8) / G.y); row * G.y < gy + LPX + 40; row += 1) for (let column = Math.floor((gx - 26) / G.x); column * G.x < gx + LPX + 26; column += 1) {
    const lot = hash2(column, row, 101)
    if (lot > 0.8 && lot < 0.985) continue
    const x = column * G.x - gx + (hash2(column, row, 102) - 0.5) * 15 + (row & 1) * 9, y = row * G.y - gy + (hash2(column, row, 103) - 0.5) * 9
    const [tx, ty] = [Math.floor(left + x / LT), Math.floor(top + y / LT)], n = tileOf(tx, ty), k = KINDS[kind[n]], woods = WOODS[k]
    if (onLine(trails, Math.round(x), Math.round(y)) > 0 || onLine(trails, Math.round(x) + 7, Math.round(y)) > 0 || onLine(trails, Math.round(x) - 7, Math.round(y)) > 0 || onLine(rivers, Math.round(x), Math.round(y)) > 0) continue
    // The woods are where the page has them, with clearings of their own.
    const wooded = groveAt(tx + at.from + (x / LT + left - tx), ty + at.row * 777 + (y / LT + top - ty)) + (noise2((gx + x) / 70, (gy + y) / 52, 104) - 0.5) * 0.34
    const share = wooded > 0.58 ? Math.min(0.78, woods.grove * 1.9) : wooded > 0.5 ? woods.grove * 0.8 : woods.open * 0.7
    if (lot < share) {
      if (!dry(x, y, 16) || room(x, y, 0.15) || steep(x, y) || (tilled.length > 0 && fieldAt(x, y) > 0)) continue
      const list = treesIn(k, west)
      const { art, ax, ay } = plantsOf(list[Math.floor(hash2(column, row, 105) * list.length)])[Math.floor(hash2(column, row, 106) * 4)]
      put(x, y, { art, ax, ay, shade: 13 }, covered(x, y))
    } else if (lot > 0.985) {
      if (!dry(x, y, 14) || room(x, y, 0.1) || steep(x, y) || k === 'ice' || k === 'snowcap') continue
      const which = hash2(column, row, 107), rocky = high[n] > 0.3 || k === 'desert' || k === 'tundra' || k === 'rock'
      if (rocky) put(x, y, stones()[Math.floor(which * 5)], covered(x, y))
      else if (!covered(x, y)) put(x, y, which < 0.55 ? blooms()[Math.floor(which * 10.9)] : shrubs()[Math.floor((which - 0.55) * 8.8)])
    }
  }
  yield
  if (!allFree) {
    const APART = { x: 78, y: 52 }
    for (let row = Math.floor((gy - 10) / APART.y); row * APART.y < gy + LPX + 96; row += 1) for (let column = Math.floor((gx - 60) / APART.x) - 1; column * APART.x < gx + LPX + 60; column += 1) {
      const x = (column + (row & 1) / 2) * APART.x - gx + (hash2(column, row, 111) - 0.5) * 34, y = row * APART.y - gy + (hash2(column, row, 112) - 0.5) * 22
      if (!covered(x, y) || freedom(x, y) > -0.45 || !dry(x, y, 12) || onLine(trails, Math.round(x), Math.round(y)) > 0 || onLine(rivers, Math.round(x), Math.round(y)) > 0 || room(x, y, 0.2)) continue
      const [X, Y] = [left + x / LT + at.from, top + y / LT + at.row * 777], wild = noise2(X / 9, Y / 7, 71)
      if (hash2(column, row, 113) > (wild > 0.68 ? 0.94 : wild > 0.5 ? 0.72 : wild > 0.38 ? 0.4 : 0.2)) continue
      const size = wild > 0.6 && hash2(column, row, 114) < 0.5 ? 2 : wild > 0.45 || hash2(column, row, 114) > 0.7 ? 1 : 0
      put(x, y, brambles()[size][(((column * 5 + row * 3) % SHAPES) + SHAPES) % SHAPES])
    }
    // Where they have let go of it, the edge of the land is in flower.
    if (!allCovered) for (let row = Math.floor((gy - 10) / 26); row * 26 < gy + LPX + 50; row += 1) for (let column = Math.floor((gx - 40) / 44) - 1; column * 44 < gx + LPX + 40; column += 1) {
      const x = (column + (row & 1) / 2) * 44 - gx + (hash2(column, row, 121) - 0.5) * 16, y = row * 26 - gy + (hash2(column, row, 122) - 0.5) * 8, free = freedom(x, y)
      if (free < 0.12 || free > 0.55 || hash2(column, row, 123) > 0.62 || !dry(x, y, 12) || onLine(trails, Math.round(x), Math.round(y)) > 0 || onLine(rivers, Math.round(x), Math.round(y)) > 0 || room(x, y, 0.1)) continue
      put(x, y, hedges()[Math.floor(hash2(column, row, 124) * 15)])
    }
    // All over the land under them lies what fell out of them.
    for (let ty = top; ty < top + LEAF; ty += 1) for (let tx = left; tx < left + LEAF; tx += 1) for (let nth = 0; nth < 2; nth += 1) {
      const [X, Y] = [tx + at.from, ty * 2 + nth + at.row * 777]
      if (hash2(X, Y, 131) > 0.3) continue
      const { width, height, data } = litter(X * 31 + Y), x = Math.floor((tx - left) * LT + hash2(X, Y, 132) * (LT - width)), y = Math.floor((ty - top) * LT + hash2(X, Y, 133) * (LT - height))
      if (!covered(x, y)) continue
      for (let j = 0; j < height; j += 1) for (let i = 0; i < width; i += 1) { const o = (y + j) * LPX + x + i; if (data[j * width + i] && !wet[o] && depth[o] === y + j) pixels[o] = mix(pixels[o], data[j * width + i], 0.3) }
    }
  }
  things.sort((a, b) => a.y - b.y || a.x - b.x)
  for (const { x, y, of } of things) {
    if (!of.shade) continue
    const { width, height, data } = shadeOf(of.shade), [sx, sy] = [x - (width >> 1) + 2, y - (height >> 1)]
    for (let j = Math.max(0, -sy); j < height && sy + j < LPX; j += 1) for (let i = Math.max(0, -sx); i < width && sx + i < LPX; i += 1) {
      const tone = data[j * width + i], o = (sy + j) * LPX + sx + i
      if (tone !== CLEAR && depth[o] === sy + j) pixels[o] = mix(pixels[o], (tone | 0xff000000) >>> 0, (tone >>> 24) / 255)
    }
  }
  yield
  for (const { x, y, of, pale } of things) {
    const { width, height, data } = pale ? paleOf(of.art) : of.art, [sx, sy] = [x - of.ax, y - of.ay]
    for (let j = Math.max(0, -sy); j < height && sy + j < LPX; j += 1) for (let i = Math.max(0, -sx); i < width && sx + i < LPX; i += 1) {
      const tone = data[j * width + i], o = (sy + j) * LPX + sx + i
      if (tone !== CLEAR && depth[o] <= y + 2) pixels[o] = tone
    }
  }
  return { pixels, wet: Uint8Array.from({ length: (LPX / 16) ** 2 }, (_, n) => { const [x, y] = [(n % (LPX / 16)) * 16, Math.floor(n / (LPX / 16)) * 16]; return wet[(y + 8) * LPX + x + 8] && wet[y * LPX + x] && wet[(y + 15) * LPX + x + 15] ? 1 : 0 }) }
}
const turnedNear = (lon: number): number => ((lon + 540) % 360 + 360) % 360 - 180
