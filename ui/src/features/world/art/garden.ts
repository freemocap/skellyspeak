import { fractal2, hash2, noise2 } from '../../../domain/world/noise'
import { RAMPS, color, mix, type Color } from './palette'
import { disc, line, outline, put, rect, shade, sprite, stamp, type Sprite } from './pixels'
import { BARE, dusk } from './thorns'
import { plant } from './flora'

/** The garden as one looks at it from the side and a little from above: hills with a village, a fence, and before it the lawn in rows, each
 * with a bed at its left end, and with Babel brambles standing at the right. All of it is painted as it looks by day. */

/** How everything lies: `sky` is where the lawn begins, `rows` where whoever goes along one has their feet, `apart` how far they are
 * from one another, `bed` the middle of the beds, and `hedge` how much of the right side belongs to the brambles. */
export interface Plot { width: number; height: number; sky: number; rows: readonly number[]; apart: number; bed: number; hedge: number }

const [GRASS, DIRT, WOOD] = [RAMPS.lush, RAMPS.dirt, RAMPS.wood]
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5]
const dots = (x: number, y: number) => (BAYER[(y & 3) * 4 + (x & 3)] + 0.5) / 16

// --- Behind the fence ---

const HAZE = ['5f86ac', '7399ba', '8aaec8'].map(tone => color(tone))
const [far, near] = [
  ({ sky }: Plot, x: number) => sky - 4 - Math.round(sky * (0.12 + fractal2(x / 96, 3, 8, 3) * 0.46)),
  ({ sky }: Plot, x: number) => sky - 5 - Math.round(sky * (0.02 + fractal2(x / 64, 9, 21, 2) * 0.24)),
] as const

/** Houses of the village over there, by the left edge and the foot of each, and how wide and high it is. */
function houses(plot: Plot): { x: number; y: number; wide: number; high: number; nth: number }[] {
  const many = Math.max(3, Math.min(7, Math.round(plot.width / 80))), from = plot.width * 0.34
  return Array.from({ length: many }, (_, nth) => {
    const x = Math.round(from + nth * 15 + hash2(nth, 1, 31) * 5), wide = 8 + Math.floor(hash2(nth, 2, 31) * 4)
    return { x, y: near(plot, x + 4) + 3, wide, high: 5 + Math.floor(hash2(nth, 3, 31) * 3), nth }
  })
}
/** Their windows, which are lit after dark. */
export const windowsOf = (plot: Plot): { x: number; y: number }[] => houses(plot).flatMap(
  ({ x, y, wide, high, nth }) => [{ x: x + 2, y: y - high + 2 }, ...(nth % 2 ? [{ x: x + wide - 3, y: y - high + 2 }] : [])]
)

function beyond(art: Sprite, plot: Plot): void {
  const { width, sky } = plot, pine = RAMPS.pine
  for (let x = 0; x < width; x += 1) {
    const a = far(plot, x)
    for (let y = a; y < sky; y += 1) put(art, x, y, HAZE[y < a + 1 ? 2 : (y - a) / 22 + dots(x, y) * 0.5 > 0.8 ? 1 : 0])
  }
  for (let x = 0; x < width; x += 1) {
    const b = near(plot, x)
    for (let y = b; y < sky; y += 1) put(art, x, y, y < b + 1 ? pine[4] : noise2(x / 6, y / 3, 4) > 0.54 ? pine[3] : pine[2])
  }
  const tree = (x: number, tall: number, tone: number) => {
    const base = near(plot, x) + 2
    for (let y = 0; y < tall; y += 1) for (let a = -Math.floor(y / 2.4); a <= Math.floor(y / 2.4); a += 1) {
      put(art, x + a, base - tall + y, pine[a < 0 ? tone + 1 : tone])
    }
  }
  for (let x = 4; x < width; x += 4 + Math.floor(hash2(x, 1, 5) * 12)) tree(x, 5 + Math.floor(hash2(x, 2, 5) * 6), 2)
  for (const { x, y, wide, high, nth } of houses(plot)) {
    const wall = [RAMPS.plaster, RAMPS.rose, RAMPS.limestone, RAMPS.sky][nth % 4]
    const roof = [RAMPS.clay, RAMPS.slate, RAMPS.clay][nth % 3], tall = Math.ceil(wide / 2.6)
    rect(art, x, y - high, wide, high, wall[4]); rect(art, x + wide - 2, y - high, 2, high, wall[2])
    for (let row = 0; row < tall; row += 1) rect(art, x - 1 + row, y - high - 1 - row, wide + 2 - row * 2, 1, roof[row === 0 ? 2 : 3])
  }
  for (const { x, y } of windowsOf(plot)) { put(art, x, y, RAMPS.sky[1]); put(art, x, y + 1, RAMPS.sky[1]) }
  for (let x = 9; x < width; x += 11 + Math.floor(hash2(x, 4, 5) * 26)) tree(x, 4 + Math.floor(hash2(x, 5, 5) * 4), 1)
}

/** White boards with points, so far down from the top of the lawn. */
const FENCE = { high: 13, apart: 7 }
function fence(art: Sprite, { width, sky }: Plot): void {
  const wood = RAMPS.limestone, { high, apart } = FENCE, top = sky - high + 4
  for (let x = 0; x < width; x += 1) for (const y of [top + 4, top + 9]) { put(art, x, y, wood[4]); put(art, x, y + 1, wood[1]) }
  for (let x = 1; x < width; x += apart) {
    for (let y = 1; y < high; y += 1) for (let a = 0; a < 4; a += 1) put(art, x + a, top + y, wood[[5, 5, 4, 1][a]])
    put(art, x + 1, top, wood[5]); put(art, x + 2, top, wood[4]); rect(art, x, top + high, 4, 1, wood[0])
  }
  // Grass has grown over its foot.
  for (let x = 0; x < width; x += 1) {
    const tall = Math.floor(hash2(x, 4, 7) * 4)
    for (let y = 0; y < tall; y += 1) put(art, x, sky + 3 - y, GRASS[y === tall - 1 ? 4 : 2])
  }
}
/** Small lamps on a string along the fence. */
export const bulbsOf = ({ width, sky }: Plot): { x: number; y: number; nth: number }[] =>
  Array.from({ length: Math.floor(width / 14) }, (_, nth) => ({ x: 8 + nth * 14, y: sky - 7 + Math.round(Math.sin((nth % 3) / 2 * Math.PI) * 2), nth }))
export const BULBS = [RAMPS.gold[4], RAMPS.red[4], RAMPS.dew[3], RAMPS.leaf[4], RAMPS.pink[4]] as const
function string(art: Sprite, plot: Plot): void {
  const bulbs = bulbsOf(plot)
  bulbs.forEach(({ x, y }, nth) => { const next = bulbs[nth + 1]; if (next) line(art, x, y - 1, next.x, next.y - 1, RAMPS.black[2]) })
  for (const { x, y, nth } of bulbs) { rect(art, x, y, 2, 2, BULBS[nth % BULBS.length]); put(art, x, y - 1, RAMPS.black[1]) }
}

// --- The lawn ---

function lawn(art: Sprite, { width, height, sky, rows, apart, bed, hedge }: Plot, trodden: boolean): void {
  const first = rows[0] - Math.round(apart * 0.84), edge = width - hedge
  for (let y = sky; y < height; y += 1) for (let x = 0; x < width; x += 1) {
    const at = (y - first) / apart + (noise2(x / 9, y / 4, 12) - 0.5) * 0.09, nth = Math.floor(at)
    const broad = fractal2(x / 40, y / 22, 60, 2) + (dots(x, y) - 0.5) * 0.09
    // It is mown in stripes, one to a row, and each begins with a light line.
    const even = ((nth % 2) + 2) % 2, inside = at - nth
    let tone = even ? broad > 0.57 ? mix(GRASS[3], GRASS[4], 0.42) : GRASS[3] : broad > 0.6 ? mix(GRASS[2], GRASS[3], 0.8) : mix(GRASS[2], GRASS[3], 0.42)
    if (inside < 0.045 && hash2(x >> 1, nth, 4) > 0.25) tone = mix(tone, GRASS[even ? 4 : 5], 0.35)
    // Tufts of grass, one to a cell in a third of the cells.
    const [cx, cy] = [Math.floor(x / 8), Math.floor(y / 6)], pick = hash2(cx, cy, 61)
    if (pick < 0.3) {
      const [a, b] = [x - cx * 8 - 1 - Math.floor(pick * 14), y - cy * 6]
      if (b === 4 && a >= 0 && a <= 2) tone = mix(GRASS[2], GRASS[1], 0.4)
      else if (b === 3 && (a === 0 || a === 2)) tone = GRASS[2]
      else if (b === 2 && a === 1 && pick < 0.12) tone = GRASS[5]
    }
    // Toward the brambles the color goes out of everything.
    const lost = (x - edge + 54 + (noise2(x / 14, y / 11, 19) - 0.5) * 34) / 62
    if (lost > 0) {
      tone = lost > 0.72 + dots(x, y) * 0.3 ? dusk(tone) : lost > 0.3 + dots(x, y) * 0.34 ? mix(tone, dusk(tone), 0.62)
        : lost > dots(x, y) * 0.36 ? mix(tone, dusk(tone), 0.3) : tone
    }
    put(art, x, y, tone)
  }
  // The way that beetles go is worn, the more the closer it is to where they come from.
  if (trodden) for (const foot of rows) for (let y = foot - 5; y < foot + 4; y += 1) for (let x = bed + 16; x < width; x += 1) {
    const worn = noise2(x / 11, (y + foot) / 3.6, 8) - Math.abs(y - foot + 1) * 0.072 + (x - bed) / width * 0.1
    if (worn <= 0.45) continue
    const tone = worn > 0.6 ? DIRT[4] : worn > 0.52 ? DIRT[3] : mix(DIRT[3], GRASS[3], 0.55), lost = (x - edge + 50) / 56 - dots(x, y) * 0.4
    put(art, x, y, lost > 0.4 ? dusk(tone) : lost > 0 ? mix(tone, dusk(tone), 0.5) : tone)
  }
  // Something flowers in the grass, away from where anybody walks.
  for (let nth = 0; nth < width / 13; nth += 1) {
    const x = Math.floor(hash2(nth, 1, 71) * (edge - 40)), row = rows[Math.floor(hash2(nth, 2, 71) * rows.length)]
    const y = row - Math.round(apart * (0.42 + hash2(nth, 3, 71) * 0.3))
    if (Math.abs(x - bed) < 28 || y < sky + 8) continue
    const petals = [RAMPS.white, RAMPS.gold, RAMPS.pink][nth % 3], flowers = 1 + Math.floor(hash2(nth, 4, 71) * 3)
    for (let part = 0; part < flowers; part += 1) {
      const [a, b] = [x + part * 4 - 3, y + (part % 2) * 2]
      put(art, a, b, petals[4]); put(art, a + 1, b, petals[3])
      put(art, a, b + 1, petals[3]); put(art, a + 1, b + 1, RAMPS.gold[2]); put(art, a, b + 2, GRASS[1])
    }
  }
}

/** Dark ground under the brambles, and what stands so thick behind them that nobody sees through. */
function thick(art: Sprite, { width, height, sky, hedge }: Plot): void {
  const top = Math.max(0, sky - 30), edge = (y: number) => width - hedge * 0.62 + (noise2(y / 11, 2, 9) - 0.5) * 13 + Math.max(0, (top + 24 - y) * 0.8)
  for (let y = top; y < height; y += 1) for (let x = Math.max(0, Math.round(edge(y))); x < width; x += 1) {
    const deep = x - edge(y)
    put(art, x, y, deep < 1.4 ? BARE.edge : deep < 3 + dots(x, y) * 3 ? BARE.mound[1] : BARE.mound[0])
  }
}

/** Everything that stands still, without the sky, which is clear. `trodden` is whether one sees the way that beetles go at night. */
export function gardenLand(plot: Plot, trodden: boolean): Sprite {
  const art = sprite(plot.width, plot.height)
  beyond(art, plot); fence(art, plot); lawn(art, plot, trodden); string(art, plot); thick(art, plot)
  // Bushes along the fence.
  for (const [share, seed] of [[0.03, 3], [0.29, 8], [0.72, 5]] as const) {
    const bush = plant('bush', seed)
    stamp(art, bush, Math.round(plot.width * share), plot.sky - 10)
  }
  return art
}

/** A bed of earth around the foot of a plant, with stones around it. */
export const BED = { width: 50, height: 22 }
export function bedOf(): Sprite {
  const { width, height } = BED, art = sprite(width, height), [cx, cy] = [width / 2, height / 2]
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
    const out = ((x + 0.5 - cx) / 23) ** 2 + ((y + 0.5 - cy) / 8.6) ** 2 + (noise2(x / 3, y / 2, 5) - 0.5) * 0.16
    if (out > 1) continue
    // Raked in furrows that go around the plant.
    const row = Math.floor(Math.sqrt(out) * 5 + noise2(x / 6, y / 4, 2) * 0.7) % 2
    const earth = shade(DIRT, 0.3 + row * 0.16 + (hash2(x, y, 6) - 0.5) * 0.18 + (cy - y) / height * 0.1)
    put(art, x, y, out > 0.82 && y > cy ? DIRT[0] : out > 0.86 ? DIRT[1] : earth)
  }
  const ring = sprite(width, height), stone = RAMPS.stone
  for (let nth = 0; nth < 17; nth += 1) {
    const turn = nth / 17 * Math.PI * 2 + 0.2, [x, y] = [cx + Math.cos(turn) * 22.4, cy + Math.sin(turn) * 8.8], r = 1.9 + hash2(nth, 3, 9) * 1
    disc(ring, x, y, r, r * 0.8, stone[3])
    disc(ring, x + 0.4, y + 0.7, r * 0.8, r * 0.5, stone[2]); disc(ring, x - 0.5, y - 0.6, r * 0.6, r * 0.45, stone[5])
  }
  outline(ring, stone[0]); stamp(art, ring, 0, 0)
  return art
}
/** A long bed for several plants beside each other, with a board along its front. */
export function stripOf(wide: number): Sprite {
  const height = 15, art = sprite(wide, height)
  for (let y = 0; y < height; y += 1) for (let x = 0; x < wide; x += 1) {
    const corner = Math.min(x, wide - 1 - x) + Math.min(y, height - 1 - y) < 2
    if (corner) continue
    const row = (y + Math.round(noise2(x / 9, 3, 6) * 2)) % 4
    const earth = shade(DIRT, 0.3 + (row === 0 ? 0.2 : row === 3 ? -0.12 : 0) + (hash2(x, y, 6) - 0.5) * 0.16)
    put(art, x, y, y > 11 ? WOOD[y === 12 ? 5 : y === 13 ? 3 : 1] : y < 1 ? DIRT[1] : earth)
  }
  for (let x = 0; x < wide; x += 22) rect(art, Math.min(wide - 3, x), 10, 3, 5, WOOD[2])
  outline(art, DIRT[0])
  return art
}
/** A small lamp on a stick, which stands at the end of each bed. */
export function stakeOf(lit: boolean): Sprite {
  const art = sprite(9, 16), glass = lit ? [RAMPS.gold[5], RAMPS.gold[4], RAMPS.orange[4]] : [RAMPS.white[4], RAMPS.white[3], RAMPS.white[2]]
  rect(art, 4, 9, 1, 6, WOOD[2]); rect(art, 2, 3, 5, 5, glass[1]); rect(art, 3, 4, 2, 3, glass[0])
  rect(art, 6, 4, 1, 4, glass[2]); rect(art, 2, 8, 5, 1, RAMPS.black[3]); rect(art, 1, 2, 7, 1, RAMPS.black[3])
  rect(art, 3, 1, 3, 1, RAMPS.black[3])
  outline(art, RAMPS.black[0])
  return art
}

/** The petals of a small flower: a round one, and one that is pointed. */
const LITTLE = [
  [[3, 1, 5], [5, 1, 4], [2, 3, 5], [6, 3, 3], [3, 5, 3], [5, 5, 3], [3, 2, 5], [5, 2, 4], [3, 3, 4], [5, 3, 4], [3, 4, 4], [5, 4, 3], [4, 2, 4], [4, 4, 3]],
  [[4, 1, 5], [3, 2, 5], [5, 2, 4], [2, 3, 4], [6, 3, 3], [3, 4, 4], [5, 4, 3], [4, 5, 3], [3, 3, 4], [5, 3, 4], [4, 2, 4], [4, 4, 3]],
] as const
/** A small flower that comes up by itself in the grass. */
export function littleOf(seed: number): Sprite {
  const art = sprite(9, 12), petals = [RAMPS.white, RAMPS.gold, RAMPS.pink, RAMPS.sky, RAMPS.violet, RAMPS.orange][seed % 6]
  const heart = petals === RAMPS.gold ? RAMPS.orange[2] : RAMPS.gold[4], green = RAMPS.leaf
  for (let y = 6; y < 11; y += 1) put(art, 4, y, green[y % 2 ? 3 : 4])
  for (const [x, y] of [[2, 8], [3, 9], [6, 7], [5, 8]]) put(art, x, y, green[4])
  for (const [x, y, tone] of LITTLE[seed % 2]) put(art, x, y, petals[tone])
  put(art, 4, 3, heart)
  outline(art, green[0])
  return art
}
/** A pot of clay for one large plant: how wide and high it is, and where its earth is. */
export const POT = { width: 62, height: 44, earth: 9 }
export function potOf(size: 'large' | 'small'): Sprite {
  const k = size === 'large' ? 1 : 0.42, [width, height] = [Math.round(POT.width * k), Math.round(POT.height * k)]
  const art = sprite(width + 2, height + 2), clay = RAMPS.clay, rim = Math.max(3, Math.round(10 * k)), cx = width / 2 + 1
  for (let y = 0; y < height; y += 1) {
    const half = y < rim ? width / 2 - 0.5 : (width / 2 - 3 * k) * (1 - (y - rim) / (height - rim) * 0.3)
    for (let x = Math.ceil(cx - half); x < cx + half; x += 1) {
      const t = (x + 0.5 - cx) / half
      const light = 0.62 - t * 0.42 - (Math.abs(t) > 0.86 ? 0.14 : 0) - (y >= rim && y < rim + 2 ? 0.26 : 0) + (dots(x, y) - 0.5) * 0.1
      put(art, x, y + 1, y === 0 ? clay[5] : shade(clay, light))
    }
  }
  // Seen a little from above, there is earth in it.
  disc(art, cx - 0.5, 1 + 2.4 * k, width / 2 - 3 * k, 3 * k + 0.6, DIRT[0])
  disc(art, cx - 0.5, 1 + 3 * k, width / 2 - 5 * k, 2.2 * k + 0.4, DIRT[2])
  if (size === 'large') for (let x = 7; x < width - 7; x += 1) {
    const y = 22 + Math.round(Math.sin(x / 4.2) * 1.6)
    put(art, x + 1, y, clay[5]); put(art, x + 1, y + 1, clay[4]); put(art, x + 1, y + 9, clay[1])
  }
  outline(art, clay[0])
  return art
}

export function shadeOf(wide: number, high: number): Sprite {
  const art = sprite(wide, high)
  disc(art, wide / 2 - 0.5, high / 2 - 0.5, wide / 2 - 0.6, high / 2 - 0.4, color('100c2c', 92))
  return art
}
/** What stands for light that something throws around itself, in a few steps. */
export function glowOf(size: number, tone: Color, most: number): Sprite {
  const art = sprite(size * 2, size * 2)
  for (let y = 0; y < size * 2; y += 1) for (let x = 0; x < size * 2; x += 1) {
    const out = Math.hypot(x + 0.5 - size, y + 0.5 - size) / size, step = Math.floor((1 - out) ** 1.5 * 6 + dots(x, y) * 0.8) / 6
    if (out < 1 && step > 0) put(art, x, y, ((Math.round(Math.min(1, most * step) * 255) << 24) | (tone & 0xffffff)) >>> 0)
  }
  return art
}
