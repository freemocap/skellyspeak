import { hash2, noise2, sequence } from '../../../domain/world/noise'
import type { Prop } from './furniture'
import { CLEAR, RAMPS, color, mix, type Color, type Ramp } from './palette'
import { at, disc, put, sprite, stamp, type Sprite } from './pixels'

/** Babel Brambles: stems that arch over each other with letters caught in them, how they look
 * once they flower, and how everything under them looks while nobody there is understood. */

const NIGHTSHADE = RAMPS.bramble
const DIM: Ramp = [NIGHTSHADE[0], NIGHTSHADE[0], NIGHTSHADE[1], NIGHTSHADE[2], NIGHTSHADE[3], NIGHTSHADE[4]]
const DARK_LEAF: Ramp = [color('10222e'), color('1a3640'), color('285050'), color('3c6c62'), color('5d8f78'), color('94ba95')]
const LETTER = color('f1dfb8')

/** Letters from many scripts. Caught in the thorns they are only shapes. */
const LETTERS = [
  ['..#..', '.#.#.', '.#.#.', '#####', '#...#', '#...#'],
  ['.##.#', '#..#.', '.....', '#.##.', '##..#', '#...#', '#...#'],
  ['..###', '.#...', '..##.', '.#...', '#....', '#....', '.###.'],
  ['...#...', '#######', '..#.#..', '..#.#..', '...#...', '..#.#..', '##...##'],
  ['#..#..#', '.#.#.#.', '..###..', '.#.#.#.', '#..#..#'],
  ['..#..', '.....', '..#..', '.#...', '#...#', '.###.'],
  ['.###.', '#...#', '...#.', '..#..', '.....', '..#..'],
  ['.#...', '..#..', '..#..', '.#.#.', '#..#.', '#...#'],
  ['.##..', '#..#.', '#.#..', '#..#.', '#..#.', '#.#..'],
  ['...#...', '#####..', '..#..#.', '.#####.', '#.#..##', '#..#..#', '.##..#.'],
  ['..#....', '..#.##.', '####..#', '..#...#', '..#..#.', '..#.#..'],
  ['.##.', '#...', '.##.', '....', '..#.', '..#.', '..#.', '..#.'],
] as const

/** One letter, edged in `dark` where it stands out against something. */
function letter(target: Sprite, index: number, x: number, y: number, tone: Color, dark?: Color): void {
  const rows = LETTERS[index % LETTERS.length]
  const inked = (row: number, column: number) => rows[row]?.[column] === '#'
  for (let row = -1; row <= rows.length; row += 1) for (let column = -1; column <= rows[0].length; column += 1) {
    if (inked(row, column)) put(target, x + column, y + row, tone)
    else if (dark !== undefined && (inked(row + 1, column) || inked(row - 1, column) || inked(row, column + 1) || inked(row, column - 1))) put(target, x + column, y + row, dark)
  }
}

interface Spot { x: number; y: number }
interface Look { stem: Ramp; leaf: Ramp; thorny: boolean }
const BARE: Look = { stem: NIGHTSHADE, leaf: DARK_LEAF, thorny: true }
const FRESH: Look = { stem: RAMPS.oak, leaf: RAMPS.leaf, thorny: false }

const STEPS = 90

/** One stem along a path, thick at the root and thin at its tip, lit from the upper left. With
 * `curl` the tip winds in on itself, one way or the other. */
function stem(target: Sprite, path: (along: number) => Spot, thick: number, { stem: tones, thorny }: Look, seed: number, curl: -1 | 0 | 1 = 0): void {
  const points = Array.from({ length: STEPS + 1 }, (_, step) => ({ ...path(step / STEPS), r: (thick / 2) * (1 - 0.62 * (step / STEPS)) }))
  if (curl !== 0) {
    const [before, end] = [points[STEPS - 4], points[STEPS]]
    let turn = Math.atan2(end.y - before.y, end.x - before.x)
    let { x, y } = end
    for (let step = 0; step < 26; step += 1) {
      turn += curl * (0.12 + step * 0.012)
      x += Math.cos(turn) * 0.72
      y += Math.sin(turn) * 0.72
      points.push({ x, y, r: end.r * (1 - step / 40) })
    }
  }
  const dab = (x: number, y: number, r: number, tone: Color) => disc(target, Math.round(x), Math.round(y), Math.max(0.7, r), Math.max(0.7, r), tone)
  for (const { x, y, r } of points) dab(x, y, r + 1, tones[0])
  if (thorny) for (let step = 4; step < STEPS; step += 9) {
    const { x, y, r } = points[step]
    const lean = Math.atan2(points[step + 2].y - y, points[step + 2].x - x) + (step % 2 === seed % 2 ? 1.25 : -1.25)
    for (let out = r; out <= r + 3.4; out += 0.5) dab(x + Math.cos(lean) * out, y + Math.sin(lean) * out, 0.9, tones[0])
    for (let out = r; out <= r + 2.6; out += 0.5) put(target, Math.round(x + Math.cos(lean) * out), Math.round(y + Math.sin(lean) * out), tones[out > r + 1.6 ? 5 : 3])
  }
  for (const { x, y, r } of points) dab(x, y, r, tones[2])
  points.forEach(({ x, y, r }, step) => {
    if (r > 0.8) dab(x - 0.4, y - 0.5, r * 0.62, tones[3])
    if (r > 0.7 && hash2(step >> 2, 3, seed) > 0.25) put(target, Math.round(x - r * 0.45), Math.round(y - r * 0.6), tones[4])
  })
}

const LEAF = ['..##...', '.#####.', '#######', '.#####.', '..##...']
function leaf(target: Sprite, x: number, y: number, side: 1 | -1, tones: Ramp): void {
  const solid = (row: number, column: number) => LEAF[row]?.[column] === '#'
  for (let row = -1; row <= 5; row += 1) for (let column = -1; column <= 7; column += 1) {
    const tone = solid(row, column) ? (row === 2 && column < 6 ? tones[5] : tones[row < 2 ? 4 : row === 2 ? 3 : 2])
      : solid(row + 1, column) || solid(row - 1, column) || solid(row, column + 1) || solid(row, column - 1) ? tones[0] : null
    if (tone !== null) put(target, x + column * side, y + row - 2, tone)
  }
}

const BLOOMS = [['.##.##.', '#######', '#######', '.##o##.', '#######', '#######', '.##.##.'], ['.#.#.', '#####', '.#o#.', '#####', '.#.#.']]
function bloom(target: Sprite, x: number, y: number, petals: Ramp, large: boolean): void {
  const rows = BLOOMS[large ? 0 : 1]
  const half = rows.length >> 1
  const solid = (dx: number, dy: number) => (rows[dy + half]?.[dx + half] ?? '.') !== '.'
  for (let dy = -half - 1; dy <= half + 1; dy += 1) for (let dx = -half - 1; dx <= half + 1; dx += 1) {
    if (solid(dx, dy)) put(target, x + dx, y + dy, petals[dx + dy < -2 ? 5 : dx + dy < 1 ? 4 : dx + dy < 3 ? 3 : 2])
    else if (solid(dx + 1, dy) || solid(dx - 1, dy) || solid(dx, dy + 1) || solid(dx, dy - 1)) put(target, x + dx, y + dy, petals[0])
  }
  put(target, x, y, RAMPS.gold[4])
  if (large) for (const [dx, dy, tone] of [[0, -1, 5], [-1, 0, 5], [1, 0, 3], [0, 1, 3]]) put(target, x + dx, y + dy, RAMPS.gold[tone])
}

const bend = (from: Spot, over: Spot, to: Spot) => (t: number): Spot => ({
  x: (1 - t) ** 2 * from.x + 2 * t * (1 - t) * over.x + t * t * to.x,
  y: (1 - t) ** 2 * from.y + 2 * t * (1 - t) * over.y + t * t * to.y,
})

/** A thicket of bare thorns or, given petals, the flowering hedge it turns into. Both have the
 * same shape, so one can take the other's place. */
export function thicket(kind: 'low' | 'high', variant: number, petals: Ramp | null = null): Prop {
  const random = sequence(500 + variant * 57)
  const size = (kind === 'low' ? 0.4 : 0.76) + random() * (kind === 'low' ? 0.16 : 0.42)
  const [width, height] = [Math.round(84 * size), Math.round(74 * size)]
  const art = sprite(width, height + 6)
  const [cx, base, reach] = [width / 2, height - 2, width * 0.34]
  const look = petals ? FRESH : BARE
  const dim = petals ? look : { ...look, stem: DIM }
  // A dark heart, so that the ground does not show through the tangle.
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
    const out = ((x - cx) / (reach * 1.02)) ** 2 + ((y - base + 7 * size) / (13 * size)) ** 2 + (noise2(x / 4, y / 3, variant) - 0.5) * 0.9
    const floor = base - ((x - cx) / reach) ** 2 * 5 * size + (noise2(x / 3, 2, variant + 5) - 0.5) * 4
    if (out < 1 && y <= floor) put(art, x, y, noise2(x / 2, y / 2, variant + 3) > 0.66 ? look.leaf[1] : look.stem[y > base - 3 ? 0 : 1])
  }
  const stems = Math.round(13 * Math.sqrt(size))
  for (let index = 0; index < stems; index += 1) {
    const near = index / (stems - 1)
    const side = index % 2 ? 1 : -1
    const foot = base - 2 - (1 - near) * 9 * size - random() * 2
    const thick = (2.3 + random() * 1.3) * Math.min(1.15, size)
    const tones = near < 0.4 ? dim : look
    if (random() < 0.56) {
      // A hoop: it comes down again, and roots where it lands.
      const from = cx - side * reach * (0.25 + random() * 0.7)
      const to = Math.max(cx - reach * 1.08, Math.min(cx + reach * 1.08, from + side * reach * (0.7 + random() * 0.95)))
      const tall = (22 + random() * 38) * size
      stem(art, bend({ x: from, y: foot }, { x: (from + to) / 2 + (random() - 0.5) * 10, y: foot - tall * 1.75 }, { x: to, y: foot - random() * 6 }), thick, tones, variant + index)
    } else {
      const from = cx + side * reach * random() * 0.6
      const [tall, out] = [(22 + random() * 17) * size, side * reach * (0.34 + random() * 0.5)]
      stem(art, bend({ x: from, y: foot }, { x: from + out * 0.1, y: foot - tall * 1.24 }, { x: from + out, y: foot - tall * (0.62 + random() * 0.24) }), thick, tones, variant + index, side)
    }
  }
  /** Somewhere on the tangle, or null when this try missed it. */
  const spot = (wide: number, low: number, tall: number) => {
    const x = Math.round(cx + (random() - 0.5) * reach * wide)
    const y = Math.round(base - low - random() * tall * size)
    return at(art, x, y) === CLEAR ? null : { x, y }
  }
  for (let index = 0; index < (petals ? 15 : 7) * size; index += 1) { const on = spot(1.8, 3, 28); if (on) leaf(art, on.x, on.y, random() > 0.5 ? 1 : -1, look.leaf) }
  if (petals) for (let tries = 0, set = 0; tries < 40 && set < 8 * size; tries += 1) { const on = spot(1.9, 5, 30); if (on) bloom(art, on.x, on.y, petals, set++ % 3 !== 2) }
  else if (random() < 0.62) for (let tries = 0, set = 0; tries < 30 && set < (size > 0.95 ? 2 : 1); tries += 1) { const on = spot(1.7, 14, 20); if (on) { letter(art, Math.floor(random() * LETTERS.length), on.x - 3, on.y - 3, LETTER, NIGHTSHADE[0]); set += 1 } }
  return { art, glow: null, anchor: { x: Math.round(cx), y: base } }
}

/** A stem that has crept across the way. */
export function creeper(variant: number): Prop {
  const art = sprite(96, 46)
  const random = sequence(900 + variant * 31)
  const [from, to] = [{ x: 14, y: 16 + random() * 16 }, { x: 78, y: 16 + random() * 16 }]
  const sway = (random() - 0.5) * 22
  const path = (t: number): Spot => ({ x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t + Math.sin(t * Math.PI * (2 + variant % 2) + variant) * sway * (1 - t * 0.4) * 0.6 })
  stem(art, path, 3.4, BARE, variant, variant % 2 ? 1 : -1)
  for (let index = 1; index < 6; index += 1) { const { x, y } = path(index / 6.4); leaf(art, Math.round(x), Math.round(y) - 1, index % 2 ? 1 : -1, DARK_LEAF) }
  return { art, glow: null, anchor: { x: 48, y: 26 } }
}

/** What has climbed the front of a house: as large as the house's own picture, and laid over it. */
export function climbers(house: Sprite, seed: number): Sprite {
  const art = sprite(house.width, house.height)
  const random = sequence(seed)
  let [left, right, top, bottom] = [house.width, 0, house.height, 0]
  for (let y = 0; y < house.height; y += 1) for (let x = 0; x < house.width; x += 1) if (at(house, x, y) !== CLEAR) { left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y) }
  const [wide, tall] = [right - left, bottom - top]
  for (let index = 0; index < 3; index += 1) {
    const side = index < 1.5 ? 1 : -1
    const root = left + (index + 0.5) * (wide / 3) + (random() - 0.5) * 8
    const [high, sway, phase] = [tall * (0.55 + random() * 0.45), 5 + random() * 7, random() * 6]
    const path = (t: number): Spot => ({ x: root + side * wide * 0.24 * t * t + Math.sin(t * 5 + phase) * sway * t, y: bottom - high * t })
    stem(art, path, 4.2, BARE, seed + index, side)
    for (let step = 1; step < 6; step += 1) { const { x, y } = path(step / 6); leaf(art, Math.round(x), Math.round(y), step % 2 ? 1 : -1, DARK_LEAF) }
  }
  return art
}

/** What comes through the thorns when somebody behind them speaks: letters, but no words. */
export function muddle(seed: number): Sprite {
  const art = sprite(29, 10)
  for (let index = 0; index < 3; index += 1) letter(art, Math.floor(hash2(seed, index, 17) * LETTERS.length), 1 + index * 10, 1 + (index % 2), NIGHTSHADE[2])
  return art
}

/** Gray with a little violet in it, from dark to light. */
const HUSH = ['231c3f', '4a4569', '7a7796', 'a5a5b8', 'cbccd6'].map(tone => color(tone))
/** A color with the life gone out of it, by `amount` from 0 to 1. */
export function hush(tone: Color, amount: number): Color {
  if (tone >>> 24 !== 255 || amount <= 0) return tone
  const light = ((tone & 255) * 0.3 + ((tone >>> 8) & 255) * 0.59 + ((tone >>> 16) & 255) * 0.11) / 255
  const step = Math.min(HUSH.length - 1.001, light * (HUSH.length - 1))
  return mix(tone, mix(HUSH[Math.floor(step)], HUSH[Math.floor(step) + 1], step % 1), Math.min(1, amount))
}
/** How far the color goes out of whatever the brambles have. */
export const HUSHED = 0.7
export const hushed = (source: Sprite): Sprite => ({ width: source.width, height: source.height, data: source.data.map(tone => hush(tone, HUSHED)) })

export const overlay = (under: Sprite, over: Sprite): Sprite => { const both: Sprite = { width: under.width, height: under.height, data: under.data.slice() }; stamp(both, over, 0, 0); return both }
