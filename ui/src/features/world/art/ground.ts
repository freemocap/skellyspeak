import { KINDS } from '../../../domain/world/land'
import { fractal2, hash2, noise2 } from '../../../domain/world/noise'
import { MAP_TILE, asOnMap, type Outland } from '../../../domain/world/outskirts'
import { TILE, groundAt, type Ground, type TownMap } from '../../../domain/world/town'
import type { RegionLook } from '../../../generated/contracts'
import { ACCENTS, CLEAR, RAMPS, mix, type Color, type Ramp } from './palette'
import { shade, sprite, type Sprite } from './pixels'
import { TURF, blend } from './turf'

/** What there is to know of a village to paint its ground. */
export type GroundMap = Pick<TownMap, 'width' | 'height' | 'setting' | 'ground' | 'plaza'>
export const WATER_FRAMES = 4
/** Height in pixels of the drop between two terraces of a slope. */
const DROP = 30

/** Noise that varies slowly, worked out only every few pixels: most of the land around a village is nothing but grass. */
function lattice(width: number, height: number, step: number, f: (x: number, y: number) => number): (x: number, y: number) => number {
  const w = Math.ceil(width / step) + 2
  const v = new Float32Array(w * (Math.ceil(height / step) + 2))
  for (let n = 0; n < v.length; n += 1) v[n] = f((n % w) * step, Math.floor(n / w) * step)
  return (x, y) => {
    const fx = x / step, fy = y / step, i = fx | 0, j = fy | 0, u = fx - i, t = fy - j, n = j * w + i
    return (v[n] * (1 - u) + v[n + 1] * u) * (1 - t) + (v[n + w] * (1 - u) + v[n + w + 1] * u) * t
  }
}

/** How strongly a kind of ground is felt at a pixel, from 0 to 1. Blending the
 * tile grid before cutting it at a wavering threshold turns square tiles into
 * soft, hand-drawn shorelines and verges. */
function feather(map: GroundMap, kinds: readonly Ground[]): (x: number, y: number) => number {
  const { width, height } = map
  const mask = Uint8Array.from(map.ground, ground => kinds.includes(ground) ? 1 : 0)
  const tile = (x: number, y: number) => mask[Math.max(0, Math.min(height - 1, y)) * width + Math.max(0, Math.min(width - 1, x))]
  const ease = (t: number) => t * t * (3 - 2 * t)
  return (px, py) => {
    const u = px / TILE - 0.5
    const v = py / TILE - 0.5
    const x = Math.floor(u)
    const y = Math.floor(v)
    const a = tile(x, y); const b = tile(x + 1, y); const c = tile(x, y + 1); const d = tile(x + 1, y + 1)
    if (a === b && b === c && c === d) return a
    const tx = ease(u - x)
    const ty = ease(v - y)
    return (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty
  }
}

/** Where paving meets planks: 1 at the seam, fading out a tile away. Banks and paths
 * wander, but somebody built this join, and nothing shows through it. */
function seams(map: GroundMap): (x: number, y: number) => number {
  const sides = map.ground.map((ground, tile) => {
    if (ground !== 'path') return 0
    const [column, row] = [tile % map.width, Math.floor(tile / map.width)]
    return [[0, -1], [0, 1], [-1, 0], [1, 0]].reduce((all, [dx, dy], side) => groundAt(map, column + dx, row + dy) === 'dock' ? all | 1 << side : all, 0)
  })
  if (!sides.some(Boolean)) return () => 0
  return (px, py) => {
    const side = sides[Math.floor(py / TILE) * map.width + Math.floor(px / TILE)], [x, y] = [px % TILE, py % TILE]
    return side ? Math.max(side & 1 ? TILE - y : 0, side & 2 ? y + 1 : 0, side & 4 ? TILE - x : 0, side & 8 ? x + 1 : 0) / TILE : 0
  }
}

/** The grass of a village and of the land around it, which takes on the colors of the map in so many steps. */
interface Grass { ramps: readonly Ramp[]; /** Which of them it is at a pixel. */ at: (x: number, y: number) => number; /** How many of the steps it has gone there. */ steps: (x: number, y: number) => number }
const STEPS = 6
/** One goes over into the other in patches: so much sooner or later than halfway. */
const PATCHY = 0.7
/** Where two kinds of land meet, either has something of the other: so many tiles far. */
const MEETING = 3
function grassFrom(own: Ramp, onMap: Outland | null, { width, height }: GroundMap, much: (x: number, y: number) => number, seed: number): Grass {
  if (!onMap) return { ramps: [own], at: () => 0, steps: () => 0 }
  const { kinds } = onMap, there = [...new Set(kinds)], nth = Uint8Array.from(kinds, kind => there.indexOf(kind))
  const ramps = there.flatMap(kind => Array.from({ length: STEPS + 1 }, (_, step) => blend(own, TURF[KINDS[kind]], step / STEPS)))
  const tile = (x: number, y: number) => Math.max(0, Math.min(height - 1, y)) * width + Math.max(0, Math.min(width - 1, x))
  // Only on the way from one to the other does it take more than a look at the tile.
  const whole = Int8Array.from({ length: width * height }, (_, n) => { const [x, y] = [n % width, Math.floor(n / width)], around = [much(x - 1, y - 1), much(x + 1, y - 1), much(x - 1, y + 1), much(x + 1, y + 1)]; return Math.max(...around) === 0 ? 0 : Math.min(...around) === 1 ? STEPS : -1 })
  const alike = Uint8Array.from({ length: width * height }, (_, n) => { const [x, y] = [n % width, Math.floor(n / width)]; for (const dy of [-MEETING, 0, MEETING]) for (const dx of [-MEETING, 0, MEETING]) if (nth[tile(x + dx, y + dy)] !== nth[n]) return 0; return 1 })
  const share = lattice(width * TILE, height * TILE, 8, (x, y) => much(x / TILE - 0.5, y / TILE - 0.5) * (1 + PATCHY * 2) - PATCHY + (fractal2(x / 74, y / 58, seed + 62, 3) - 0.5) * PATCHY * 2)
  const steps = (x: number, y: number) => { const known = whole[(y >> 4) * width + (x >> 4)]; return known >= 0 ? known : Math.max(0, Math.min(STEPS, Math.floor(share(x, y) * (STEPS + 1) + ((x ^ y) & 1) * 0.5 - 0.25))) }
  const off = (x: number, y: number, which: number) => (noise2(x / 21, y / 21, seed + which) - 0.5) * MEETING * 1.6 * TILE
  return { ramps, steps, at: (x, y) => { const step = steps(x, y), n = (y >> 4) * width + (x >> 4); return step === 0 ? 0 : step + (STEPS + 1) * nth[alike[n] ? n : tile(Math.floor((x + off(x, y, 63)) / TILE), Math.floor((y + off(x, y, 64)) / TILE))] } }
}

function turf({ ramps, at }: Grass, seed: number, width: number, height: number): (x: number, y: number) => Color {
  const rolls = lattice(width, height, 4, (x, y) => fractal2(x / 46, y / 38, seed + 60, 3))
  const tones = ramps.map(ramp => ({ ramp, dark: mix(ramp[3], ramp[2], 0.72), stalk: mix(ramp[3], ramp[2], 0.5), soft: [mix(ramp[3], ramp[2], 0.34), mix(ramp[3], ramp[2], 0.12), ramp[3], mix(ramp[3], ramp[4], 0.3), mix(ramp[3], ramp[4], 0.58)] }))
  let [cell, pick] = [-1, 0]
  return (x, y) => {
    const { ramp, dark, stalk, soft } = tones[at(x, y)]
    const broad = rolls(x, y) + (((x ^ y) & 1) - 0.5) * 0.014
    const base = soft[broad < 0.38 ? 0 : broad < 0.45 ? 1 : broad < 0.56 ? 2 : broad < 0.64 ? 3 : 4]
    // Little tufts, one to a cell, in a third of the cells.
    const cx = (x / 7) | 0
    const cy = (y / 6) | 0
    if (cell !== cy * 4096 + cx) { cell = cy * 4096 + cx; pick = hash2(cx, cy, seed + 61) }
    if (pick > 0.34) return base
    const ox = x - cx * 7 - 1 - Math.floor(pick * 9)
    const oy = y - cy * 6
    if (oy === 4 && ox >= 0 && ox <= 2) return dark
    if (oy === 3 && (ox === 0 || ox === 2)) return stalk
    if (oy === 2 && ox === 1 && pick < 0.12) return ramp[4]
    return base
  }
}

/** Irregular stones: each pixel belongs to its nearest jittered centre. */
function stones(ramp: Ramp, size: number, seed: number): (x: number, y: number) => Color {
  const tall = size * 0.78
  return (x, y) => {
    const gx = Math.floor(x / size)
    const gy = Math.floor(y / tall)
    let near = Infinity
    let next = Infinity
    let owner = 0
    let ox = 0
    let oy = 0
    for (let dy = -1; dy <= 1; dy += 1) for (let dx = -1; dx <= 1; dx += 1) {
      const cx = (gx + dx + 0.5 + (hash2(gx + dx, gy + dy, seed) - 0.5) * 0.62) * size
      const cy = (gy + dy + 0.5 + (hash2(gx + dx, gy + dy, seed + 1) - 0.5) * 0.62) * tall
      const away = Math.hypot(x - cx, (y - cy) * 1.24)
      if (away < near) { next = near; near = away; owner = hash2(gx + dx, gy + dy, seed + 2); ox = x - cx; oy = y - cy } else if (away < next) next = away
    }
    if (next - near < 1.15) return ramp[1]
    if (next - near < 2.1 && oy > 0) return ramp[2]
    return shade(ramp, 0.44 + owner * 0.26 - (ox + oy) * 0.03)
  }
}

const bricks = (ramp: Ramp, seed: number) => (x: number, y: number): Color => {
  const course = Math.floor(y / 5)
  const along = x + (course % 2) * 5
  if (y - course * 5 === 4 || ((along % 10) + 10) % 10 === 9) return ramp[1]
  return shade(ramp, 0.44 + hash2(Math.floor(along / 10), course, seed) * 0.28 + (y - course * 5 === 0 ? 0.12 : 0))
}

const worn = (seed: number) => (x: number, y: number) => fractal2(x / 14, y / 9, seed + 3, 2)
const earth = (ramp: Ramp, seed: number, wears = worn(seed)) => (x: number, y: number): Color => {
  const wear = wears(x, y)
  const grit = hash2(x, y, seed + 4)
  if (grit > 0.985) return ramp[5]
  if (grit < 0.02) return ramp[2]
  return wear > 0.6 ? mix(ramp[3], ramp[4], 0.7) : wear < 0.38 ? mix(ramp[3], ramp[2], 0.45) : ramp[3]
}

/** Dunes: a long slope up to a crest, which the wind keeps sharp, and a short one in its own shade behind it. They come and go. */
function dunes(ramp: Ramp, seed: number, width: number, height: number): (x: number, y: number) => Color {
  const flat = earth(ramp, seed, lattice(width, height, 3, worn(seed)))
  const bends = lattice(width, height, 8, (x, y) => (y + x * 0.16) / 46 + noise2(x / 96, y / 70, seed + 5) * 2.4 + noise2(x / 23, y / 31, seed + 6) * 0.16)
  const rises = lattice(width, height, 8, (x, y) => Math.max(0, Math.min(1, (fractal2(x / 150, y / 90, seed + 7, 2) - 0.36) * 4)))
  const [lit, shaded] = [[mix(ramp[3], ramp[4], 0.4), mix(ramp[3], ramp[4], 0.75), ramp[4]], [mix(ramp[3], ramp[2], 0.3), mix(ramp[3], ramp[2], 0.6), mix(ramp[3], ramp[2], 0.85)]]
  return (x, y) => {
    const high = rises(x, y), along = bends(x, y), up = along - Math.floor(along), dither = ((x + y) & 1) * 0.12
    if (high < 0.12) return flat(x, y)
    if (up < 0.7) { const tone = up * 1.5 * high + dither; return tone < 0.3 ? flat(x, y) : tone < 0.56 ? lit[0] : tone < 0.86 ? lit[1] : lit[2] }
    if (up < 0.745) return high > 0.45 ? ramp[5] : ramp[4]
    const shade = (1 - (up - 0.745) / 0.255) * high + dither
    return shade < 0.26 ? flat(x, y) : shade < 0.5 ? shaded[0] : shade < 0.78 ? shaded[1] : shaded[2]
  }
}

/** Paving laid in rings around the middle of the square. */
function rings(map: GroundMap, ramp: Ramp, accent: Ramp, seed: number): (x: number, y: number) => Color {
  const cx = (map.plaza.x + 0.5) * TILE
  const cy = (map.plaza.y + 0.5) * TILE
  return (x, y) => {
    const dx = x - cx
    const dy = (y - cy) * 1.42
    const reach = Math.hypot(dx, dy)
    const ring = Math.floor(reach / 8)
    const inRing = reach - ring * 8
    const count = Math.max(6, ring * 6)
    const turn = ((Math.atan2(dy, dx) / (Math.PI * 2)) + 1 + ring * 0.37) * count
    const block = Math.floor(turn) % count
    const across = (turn - Math.floor(turn)) * ((Math.PI * 2 * reach) / count)
    if (inRing < 1.2 || across < 1.2) return ramp[1]
    const tone = 0.48 + hash2(block, ring, seed) * 0.24 + (inRing < 2.4 ? 0.1 : 0)
    return shade(ring % 4 === 3 ? accent : ramp, tone)
  }
}

/** What grows in the fields around a village, in rows. */
function crops(seed: number, snowy: boolean): Record<'wheat' | 'greens' | 'furrows', (x: number, y: number) => Color> {
  const { gold, leaf, dirt, snow } = RAMPS
  const furrows = (x: number, y: number): Color => {
    const row = ((y % 7) + 7) % 7, clod = noise2(x / 3.2, y / 2.1, seed + 90)
    if (snowy && noise2(x / 6, y / 4, seed + 91) > 0.4) return snow[row < 2 ? 3 : 4]
    return row === 0 ? dirt[1] : row === 1 ? dirt[2] : clod > 0.72 ? dirt[4] : clod < 0.2 ? dirt[2] : dirt[3]
  }
  if (snowy) return { wheat: furrows, greens: furrows, furrows }
  return {
    furrows,
    // Ears in the light, their stalks below them, and the furrow between two rows only here and there.
    wheat: (x, y) => {
      const sway = noise2(x / 9, y / 13, seed + 94) * 3, row = Math.floor((y + sway) / 6), down = y + sway - row * 6, stalk = hash2(x, row, seed + 92)
      if (down < 1.5) return stalk > 0.72 ? gold[5] : stalk > 0.3 ? gold[4] : gold[3]
      if (down < 3.5) return stalk > 0.6 ? gold[4] : stalk > 0.16 ? gold[3] : gold[2]
      return down > 5 && stalk > 0.42 ? gold[1] : stalk > 0.5 ? gold[3] : gold[2]
    },
    // Heads stand leaf to leaf in long rows, and one only sees the earth between those.
    greens: (x, y) => {
      const down = Math.floor(y / 10), aside = x + (down & 1) * 4, across = Math.floor(aside / 8), [ox, oy] = [aside - across * 8 - 3.5, y - down * 10 - 4], lot = hash2(across, down, seed + 93)
      const reach = Math.hypot(ox * 0.86, oy) + (hash2(x, y, seed + 95) - 0.5) * 0.7
      if (lot > 0.05 && reach < 4.1) return leaf[oy < -1 && ox < 1.5 ? (lot > 0.6 ? 5 : 4) : reach > 3.2 || oy > 1 ? 2 : lot > 0.45 ? 4 : 3]
      return oy > 4 ? dirt[1] : oy > 2 ? dirt[2] : dirt[3]
    },
  }
}

export interface GroundArt {
  land: Sprite
  /** Water as it lies between waves; the lively parts are in `waves`. */
  waves: Sprite[]
}

/** What can be felt in a tile, of everything that is there or near by. */
const FELT = { grass: 1, wet: 2, paved: 4, sand: 8, lot: 16, wheat: 32, greens: 64, furrows: 128 } as const
const FEELS: Readonly<Record<Ground, number>> = {
  grass: FELT.grass, cliff: FELT.grass, soil: FELT.grass, water: FELT.wet, dock: FELT.wet, path: FELT.paved, plaza: FELT.paved, stairs: FELT.paved, sand: FELT.sand, lot: FELT.lot,
  wheat: FELT.wheat, greens: FELT.greens, furrows: FELT.furrows,
}
function feltIn({ width, height, ground }: GroundMap): Uint8Array {
  const own = Uint8Array.from(ground, here => FEELS[here]), rows = new Uint8Array(width * height), all = new Uint8Array(width * height)
  const wide = (from: Uint8Array, to: Uint8Array, step: number, most: (n: number) => [number, number]) => { for (let n = 0; n < to.length; n += 1) { const [before, after] = most(n); for (let away = -Math.min(2, before); away <= Math.min(2, after); away += 1) to[n] |= from[n + away * step] } }
  wide(own, rows, 1, n => [n % width, width - 1 - (n % width)])
  wide(rows, all, width, n => [Math.floor(n / width), height - 1 - Math.floor(n / width)])
  // Planks lie on the water, and are not water.
  ground.forEach((here, n) => { if (here === 'dock' || here === 'soil' || here === 'stairs') all[n] |= FELT.grass })
  return all
}
/** How many tiles it is from the shore, for each tile of water. */
export function outToSea({ width, height, ground }: Pick<TownMap, 'width' | 'height' | 'ground'>): Uint8Array {
  const far = Uint8Array.from(ground, here => here === 'water' ? 255 : 0)
  const step = (n: number, from: number) => { if (far[from] + 1 < far[n]) far[n] = far[from] + 1 }
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) { const n = y * width + x; if (x > 0) step(n, n - 1); if (y > 0) step(n, n - width) }
  for (let y = height - 1; y >= 0; y -= 1) for (let x = width - 1; x >= 0; x -= 1) { const n = y * width + x; if (x < width - 1) step(n, n + 1); if (y < height - 1) step(n, n + width) }
  return far
}

/** How many rows above the ones that are being painted somebody may look at. */
const ABOVE = 8

/** Paints the ground a row of tiles at a time, so a caller can spread the work out. `village` is the part of it that people
 * walk about in, in tiles: only there the water moves. `onMap` is what the map has here, whose colors the country takes on. */
export function* paintingGround(map: GroundMap, look: Pick<RegionLook, 'grass' | 'paving' | 'stone' | 'cliff'>, seed: number, snowy: boolean, village = { left: 0, top: 0, width: map.width, height: map.height }, onMap: Outland | null = null): Generator<void, GroundArt, void> {
  const width = map.width * TILE
  const height = map.height * TILE
  const land = sprite(width, height)
  const inner = { left: village.left * TILE, top: village.top * TILE, width: village.width * TILE, height: village.height * TILE }
  const waves = Array.from({ length: WATER_FRAMES }, () => sprite(inner.width, inner.height))
  const much = (x: number, y: number) => asOnMap(x - village.left, y - village.top, village, seed)
  const grass = grassFrom(RAMPS[snowy ? 'snow' : look.grass], onMap, map, much, seed), verge = (x: number, y: number) => grass.ramps[grass.at(x, y)]
  const lawn = turf(grass, seed, width, height)
  yield
  const stone = RAMPS[look.stone]
  const sand = RAMPS.sand
  const water = RAMPS.water
  const paving = look.paving === 'cobble' ? stones(stone, 8, seed) : look.paving === 'flagstone' ? stones(stone, 14, seed) : look.paving === 'brick' ? bricks(stone, seed) : earth(stone, seed)
  const square = rings(map, look.paving === 'dirt' ? RAMPS.limestone : stone, look.paving === 'dirt' ? RAMPS.brick : RAMPS.limestone, seed)
  const hasSand = map.ground.includes('sand'), hasWater = map.ground.includes('water')
  const beach = !hasSand ? lawn : map.setting === 'desert-oasis' ? dunes(sand, seed + 8, width, height) : earth(sand, seed + 8, lattice(width, height, 3, worn(seed + 8)))
  const bed = earth(RAMPS.dirt, seed + 9)
  const cliff = RAMPS[look.cliff]
  // On the map no snow lies on the fields.
  const [grows, thawed] = [crops(seed, snowy), snowy && grass.ramps.length > 1 ? crops(seed, false) : null]
  const field = (crop: keyof typeof grows) => thawed ? (x: number, y: number) => (grass.steps(x, y) * 2 > STEPS ? thawed : grows)[crop](x, y) : grows[crop]
  yield

  const wet = feather(map, ['water', 'dock'])
  const paved = feather(map, ['path', 'plaza', 'stairs'])
  // The square is laid out with a string and a peg: a true oval inside its tiles,
  // painted only when this map actually has a village plaza (never in wilderness or sights).
  const hasPlaza = map.ground.includes('plaza')
  const plaza = (x: number, y: number) =>
    hasPlaza ? 0.5 + (1 - Math.hypot((x - (map.plaza.x + 0.5) * TILE) / 95, (y - (map.plaza.y + 0.5) * TILE) / 65)) * 2.2 : 0
  const sandy = feather(map, ['sand', 'water', 'dock'])
  const bare = feather(map, ['lot'])
  const tilled = (['wheat', 'greens', 'furrows'] as const).filter(crop => map.ground.includes(crop)).map(crop => ({ felt: feather(map, [crop]), tone: field(crop) }))
  const kind = (x: number, y: number) => map.ground[Math.min(map.height - 1, Math.floor(y / TILE)) * map.width + Math.min(map.width - 1, Math.floor(x / TILE))]

  // Natural edges are looked up a few pixels off, by an amount that drifts slowly,
  // so banks and tracks meander instead of following the grid.
  const [bendX, bendY] = [75, 76].map(which => lattice(width, height, 6, (x, y) => (noise2(x / 21, y / 21, seed + which) - 0.5) * 17))
  const deeper = hasWater ? lattice(width, height, 4, (x, y) => (fractal2(x / 30, y / 16, seed + 72, 2) - 0.5) * 0.34) : () => 0
  const out = hasWater ? outToSea(map) : null
  const offshore = lattice(width, height, TILE, (x, y) => out ? out[Math.min(map.height - 1, y / TILE) * map.width + Math.min(map.width - 1, x / TILE)] : 0)
  yield
  /** The ragged part of every edge, remembered for the rows that are being painted. */
  const rough = new Float32Array(width * (TILE + ABOVE))
  let first = 0
  const waver = (x: number, y: number): number => {
    const n = (y - first + ABOVE) * width + x, known = rough[n]
    return known === known ? known : rough[n] = noise2(x / 5, y / 5, seed + 70) * 0.62 + noise2(x / 2, y / 2, seed + 71) * 0.38 - 0.5
  }
  const seam = seams(map)
  const wetness = (x: number, y: number) => Math.max(wet(x + bendX(x, y), y + bendY(x, y)), kind(x, y) === 'dock' ? 1 : 0) + waver(x, y) * 0.3 - seam(x, y) * 0.8
  const track = (x: number, y: number) => Math.max(paved(x + bendX(x, y), y + bendY(x, y)), plaza(x, y)) + waver(x, y) * 0.34 + seam(x, y) * 0.8
  const isWater = (x: number, y: number) => y >= 0 && wetness(x, y) > 0.5
  /** The lively part of the water at a spot. Where it lies still farther out, less and less of it moves. */
  const alone = village.width === map.width && village.height === map.height
  const crest = (x: number, y: number, depth: number, deep: number, w: number, frame: number): Color => {
    const phase = frame / WATER_FRAMES
    const lap = depth - 0.53 - Math.sin((phase + w) * Math.PI * 2) * 0.035
    if (lap > 0 && lap < 0.045) return ACCENTS.foam
    const other = noise2(x / 9 - Math.cos(phase * Math.PI * 2) * 0.5, y / 2.2 - phase * 1.4, seed + 74)
    if (other > 0.5 && noise2(x / 11 + Math.sin(phase * Math.PI * 2) * 0.5, y / 2.6 + phase * 1.6, seed + 73) > 0.8) return deep > 1 ? water[3] : water[5]
    return other > 0.84 ? deep > 1 ? water[1] : water[3] : CLEAR
  }
  // Farther out it is the sea as the map has it, in as many steps as the grass.
  const sea = hasWater ? onMap?.sea ?? null : null, at = (of: Float32Array) => lattice(width, height, TILE, (x, y) => of[Math.min(map.height - 1, y / TILE) * map.width + Math.min(map.width - 1, x / TILE)])
  const [turning, farOut, swell] = sea ? [lattice(width, height, TILE, (x, y) => much(x / TILE, y / TILE)), at(sea.out), at(sea.swell)] : []
  const stepAt = (x: number, y: number) => turning ? Math.min(STEPS, Math.floor(turning(x - TILE / 2, y - TILE / 2) * STEPS + 0.25 + ((x ^ y) & 1) * 0.5)) : 0
  const ripple = (x: number, y: number, depth: number, deep: number, w: number) => {
    const [ix, iy] = [x - inner.left, y - inner.top]
    if (ix < 0 || iy < 0 || ix >= inner.width || iy >= inner.height || (!alone && hash2(x, y, seed + 79) * 28 > Math.min(ix, iy, inner.width - 1 - ix, inner.height - 1 - iy))) {
      const still = crest(x, y, depth, deep, w, 0)
      if (still !== CLEAR && hash2(x >> 3, y >> 1, seed + 80) * STEPS >= stepAt(x, y)) land.data[y * width + x] = still
      return
    }
    for (let frame = 0; frame < WATER_FRAMES; frame += 1) waves[frame].data[iy * inner.width + ix] = crest(x, y, depth, deep, w, frame)
  }
  const seas = [water[4], water[3], mix(water[3], water[2], 0.55), water[2], mix(water[2], water[1], 0.34)], charted = [mix(water[4], water[5], 0.3), water[4], water[3], mix(water[3], water[2], 0.5), water[2]]
  const between = Array.from({ length: STEPS + 1 }, (_, step) => seas.map(own => charted.map(there => mix(own, there, step / STEPS))))
  const seaTone = (x: number, y: number, deep: number) => {
    const own = deep < 0.72 ? 0 : deep < 0.94 ? 1 : deep < 1.06 ? 2 : deep < 1.6 ? 3 : 4, step = stepAt(x, y)
    if (step === 0) return seas[own]
    const out = Math.max(0, farOut!(x - TILE / 2, y - TILE / 2)) / MAP_TILE, down = out + swell!(x, y) * Math.min(2.6, out * 1.4) + (((x ^ y) & 1) - 0.5) * 0.05
    return between[step][own][down < 0.3 ? 0 : down < 0.62 ? 1 : down < 1.7 ? 2 : down < 3.6 ? 3 : 4]
  }
  /** Out there the sea gets darker for as long as one can see. */
  const deepAt = (x: number, y: number, depth: number) => depth + deeper(x, y) + Math.max(0, offshore(x, y) - 4) * 0.022

  const felt = feltIn(map)
  const tones: Readonly<Record<number, (x: number, y: number) => Color>> = { [FELT.grass]: lawn, [FELT.sand]: beach, [FELT.wheat]: field('wheat'), [FELT.greens]: field('greens'), [FELT.furrows]: field('furrows') }
  for (let ty = 0; ty < map.height; ty += 1) {
    yield
    first = ty * TILE
    rough.fill(NaN)
    for (let tx = 0; tx < map.width; tx += 1) {
      const near = felt[ty * map.width + tx], onSquare = hasPlaza && Math.abs(tx - map.plaza.x) < 8 && Math.abs(ty - map.plaza.y) < 7
      const [left, right, bottom] = [tx * TILE, (tx + 1) * TILE, first + TILE]
      // Most of the land is only one thing.
      const only = onSquare ? undefined : tones[near]
      if (only) { for (let y = first; y < bottom; y += 1) for (let x = left, n = y * width + left; x < right; x += 1, n += 1) land.data[n] = only(x, y); continue }
      if (near === FELT.wet && kind(left, first) === 'water') {
        for (let y = first; y < bottom; y += 1) for (let x = left; x < right; x += 1) { const deep = deepAt(x, y, 1); land.data[y * width + x] = seaTone(x, y, deep); ripple(x, y, 1, deep, 0) }
        continue
      }
      const [wets, paves, sands, lots, fields] = [near & FELT.wet, near & FELT.paved || onSquare, near & FELT.sand || (hasSand && near & FELT.wet), near & FELT.lot, near & (FELT.wheat | FELT.greens | FELT.furrows)]
      for (let y = first; y < bottom; y += 1) for (let x = left; x < right; x += 1) {
        const w = waver(x, y), depth = wets ? wetness(x, y) : 0
        let tone: Color
        if (depth > 0.5) {
          // The bank casts a lip along the north shore.
          let bank = 0
          while (bank < 6 && isWater(x, y - bank - 1)) bank += 1
          const deep = deepAt(x, y, depth)
          land.data[y * width + x] = bank < 4 && y > 5 ? (hasSand ? sand[bank < 2 ? 2 : 1] : RAMPS.dirt[bank < 2 ? 2 : 1]) : bank < 6 && y > 5 ? water[1] : seaTone(x, y, deep)
          if ((bank >= 6 || y <= 5) && kind(x, y) !== 'dock') ripple(x, y, depth, deep, w)
          continue
        }
        const [bx, by] = [x + bendX(x, y), y + bendY(x, y)]
        tone = lawn(x, y)
        if (sands) {
          const shore = sandy(bx, by) + w * 0.42
          if (shore > 0.5) tone = depth > 0.36 ? sand[2] : beach(x, y)
          else if (shore > 0.44) tone = verge(x, y)[2]
        }
        if (fields) for (const { felt: feels, tone: grown } of tilled) { const tilth = feels(x + (bx - x) * 0.3, y + (by - y) * 0.3) + w * 0.24; if (tilth > 0.5) tone = grown(x, y); else if (tilth > 0.42) tone = verge(x, y)[2] }
        if (lots) {
          const cleared = bare(bx, by) + w * 0.9
          if (cleared > 0.62) tone = bed(x, y)
          else if (cleared > 0.52) tone = verge(x, y)[2]
        }
        if (paves) {
          const trodden = track(x, y)
          const inSquare = onSquare ? plaza(x, y) : 0
          if (inSquare > 0.5) tone = inSquare < 0.53 ? stone[1] : inSquare < 0.575 ? stone[4] : inSquare < 0.6 ? stone[2] : square(x, y)
          else if (trodden > 0.5) {
            const above = y > 1 ? track(x, y - 2) : 1
            tone = above <= 0.5 ? mix(paving(x, y), RAMPS.dirt[0], 0.4) : trodden < 0.56 && look.paving !== 'dirt' && w < 0.06 ? lawn(x, y) : paving(x, y)
          } else if (trodden > 0.45) tone = verge(x, y)[2]
          else if (trodden > 0.42 && w > 0.02) tone = verge(x, y)[4]
        }
        land.data[y * width + x] = tone
      }
    }
  }
  if (map.ground.includes('cliff')) { yield; raise(land, map, verge, cliff, seed) }
  yield
  beds(land, map, kind, seed, snowy)
  boards(land, map, kind)
  return { land, waves }
}

/** Every flight of steps, by the tiles it takes. */
function stairsOf({ width, height, ground }: GroundMap): { left: number; right: number; top: number; bottom: number }[] {
  const seen = new Uint8Array(width * height), flights: { left: number; right: number; top: number; bottom: number }[] = []
  ground.forEach((here, start) => {
    if (here !== 'stairs' || seen[start]) return
    const flight = { left: width, right: -1, top: height, bottom: -1 }, ahead = [start]
    seen[start] = 1
    for (let n = ahead.pop(); n !== undefined; n = ahead.pop()) {
      const x = n % width, y = (n - x) / width
      Object.assign(flight, { left: Math.min(flight.left, x), right: Math.max(flight.right, x), top: Math.min(flight.top, y), bottom: Math.max(flight.bottom, y) })
      for (const next of [x > 0 ? n - 1 : -1, x < width - 1 ? n + 1 : -1, n - width, n + width]) if (next >= 0 && next < ground.length && ground[next] === 'stairs' && !seen[next]) { seen[next] = 1; ahead.push(next) }
    }
    flights.push(flight)
  })
  return flights
}

/** Cut the slopes: a grass lip, a rock face in strata, and shade along its foot. */
function raise(land: Sprite, map: GroundMap, grass: (x: number, y: number) => Ramp, rock: Ramp, seed: number): void {
  const { width } = land
  const flights = stairsOf(map)
  const steep = (ground: Ground) => ground === 'cliff' || ground === 'stairs'
  /** In which rows a slope begins, for every column. */
  const begins = Array.from({ length: map.width }, (_, column) => Array.from({ length: map.height }, (_, row) => row).filter(row => steep(map.ground[row * map.width + column]) && (row === 0 || !steep(map.ground[(row - 1) * map.width + column]))))
  for (let x = 0; x < width; x += 1) {
    const column = Math.floor(x / TILE)
    for (const row of begins[column]) {
      // Steps are cut straight across, whatever the slope beside them does.
      const flight = flights.find(({ left, right, top, bottom }) => column >= left && column <= right && row >= top && row <= bottom)
      // Smooth the tile steps of the edge into one flowing line.
      const edge = (at: number) => { const near = begins[Math.max(0, Math.min(map.width - 1, at))].filter(other => Math.abs(other - row) <= 3).sort((a, b) => Math.abs(a - row) - Math.abs(b - row))[0]; return (near ?? row) * TILE }
      const t = (x / TILE - 0.5) - Math.floor(x / TILE - 0.5)
      const [from, to] = [edge(Math.floor(x / TILE - 0.5)), edge(Math.floor(x / TILE - 0.5) + 1)]
      const [top, tall] = flight ? [flight.top * TILE - 2, (flight.bottom - flight.top - 1) * TILE + DROP] : [Math.round(from + (to - from) * t * t * (3 - 2 * t) + (noise2(x / 9, 1 + row * 0.7, seed + 80) - 0.5) * 5), DROP]
      const lip = 3 + Math.round(noise2(x / 3, 2, seed + 81) * 4)
      for (let d = -2; d < tall + 7; d += 1) {
        const y = top + d
        if (y < 0 || y >= land.height) continue
        const index = y * width + x
        if (flight) {
          const inset = x - flight.left * TILE, last = (flight.right - flight.left + 1) * TILE - 1
          if (d < 0) land.data[index] = rock[5]
          else if (d < tall + 2) {
            const step = d % 5
            land.data[index] = inset < 2 || inset > last - 2 ? rock[inset < 2 ? 4 : 1] : step === 0 ? rock[5] : step < 3 ? rock[4] : step === 3 ? rock[3] : rock[1]
          } else land.data[index] = mix(land.data[index], RAMPS.black[0], 0.2)
          continue
        }
        if (d < 0) land.data[index] = grass(x, y)[d === -2 ? 4 : 5]
        else if (d < lip) land.data[index] = grass(x, y)[d === lip - 1 ? 1 : 2]
        else if (d < tall) {
          const block = noise2(x / 7, d / 5 + row, seed + 82) * 0.5 + noise2(x / 2.6, d / 3.4 + row, seed + 83) * 0.3
          const strata = Math.abs(((d + Math.round(noise2(x / 13, 5 + row, seed + 84) * 7)) % 9) - 4) < 1 ? -0.2 : 0
          const crack = hash2(Math.floor(x / 3 + d / 11), Math.floor(d / 8) + row * 5, seed + 85) > 0.84 ? -0.24 : 0
          land.data[index] = shade(rock, 0.3 + block * 0.72 + strata + crack - (d / tall) * 0.24 - (d < lip + 3 ? 0.22 : 0))
        } else land.data[index] = mix(land.data[index], RAMPS.black[0], d < tall + 3 ? 0.36 : 0.16)
      }
    }
  }
}

/** Every pixel of the tiles that are of a kind, and of the ones right below them. */
function eachPixel(map: GroundMap, of: Ground, visit: (x: number, y: number) => void): void {
  for (let ty = 0; ty < map.height; ty += 1) for (let tx = 0; tx < map.width; tx += 1) {
    if (map.ground[ty * map.width + tx] !== of && (ty === 0 || map.ground[(ty - 1) * map.width + tx] !== of)) continue
    for (let y = ty * TILE; y < (ty + 1) * TILE; y += 1) for (let x = tx * TILE; x < (tx + 1) * TILE; x += 1) visit(x, y)
  }
}

/** Raised beds: planks around dark furrowed soil. */
function beds(land: Sprite, map: GroundMap, kind: (x: number, y: number) => Ground, seed: number, snowy: boolean): void {
  const { width, height } = land
  const plank = RAMPS.wood
  const soil = RAMPS.dirt
  const tilled = (x: number, y: number) => x >= 0 && y >= 0 && x < width && y < height && kind(x, y) === 'soil'
  eachPixel(map, 'soil', (x, y) => {
    const index = y * width + x
    if (!tilled(x, y)) {
      if (tilled(x, y - 2)) land.data[index] = mix(land.data[index], RAMPS.black[0], 0.34)
      return
    }
    const edge = (dx: number, dy: number) => { let away = 0; while (away < 4 && tilled(x + dx * (away + 1), y + dy * (away + 1))) away += 1; return away }
    const [left, right, top, bottom] = [edge(-1, 0), edge(1, 0), edge(0, -1), edge(0, 1)]
    if (bottom < 3) land.data[index] = plank[bottom === 0 ? 0 : (x + (bottom === 1 ? 1 : 0)) % 17 === 0 ? 1 : bottom === 1 ? 2 : 4]
    else if (top < 2) land.data[index] = plank[top === 0 ? 5 : 3]
    else if (left < 2 || right < 2) land.data[index] = plank[left === 0 ? 5 : right === 0 ? 1 : 3]
    else {
      const clod = noise2(x / 1.7, y / 1.4, seed + 9)
      land.data[index] = y % 4 === 2 ? soil[0] : clod > 0.68 ? soil[2] : clod < 0.2 ? soil[0] : soil[1]
      if (snowy && noise2(x / 5, y / 3.4, seed + 10) > 0.42) land.data[index] = RAMPS.snow[y % 4 === 2 ? 2 : 4]
    }
  })
}

/** What a deck runs on into; beside anything else it has an edge. */
const WALKED: readonly Ground[] = ['dock', 'path', 'plaza', 'stairs']

/** Planked decks over water, with posts and a shadow on what is below. */
function boards(land: Sprite, map: GroundMap, kind: (x: number, y: number) => Ground): void {
  const { width } = land
  const wood = RAMPS.wood
  eachPixel(map, 'dock', (x, y) => {
    if (kind(x, y) !== 'dock') {
      if (y > 0 && y % TILE < 5 && kind(x, y - TILE) === 'dock' && kind(x, y) === 'water') land.data[y * width + x] = y % TILE < 3 ? wood[y % TILE === 0 ? 2 : 1] : RAMPS.water[0]
      return
    }
    const left = x === 0 || !WALKED.includes(kind(x - 1, y))
    const right = x === width - 1 || !WALKED.includes(kind(x + 1, y))
    const plank = Math.floor(y / 5)
    const inPlank = y - plank * 5
    const nail = (x % TILE === 3 || x % TILE === 12) && inPlank === 2
    const wear = (hash2(plank, Math.floor(x / 19), 3) - 0.5) * 0.24
    land.data[y * width + x] = left || right ? wood[left ? 5 : 1] : inPlank === 4 ? wood[1] : nail ? wood[1] : shade(wood, 0.7 + wear + (inPlank === 0 ? 0.14 : 0))
  })
}
