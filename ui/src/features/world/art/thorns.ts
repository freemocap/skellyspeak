import { hash2, noise2, sequence } from '../../../domain/world/noise'
import type { Prop } from './furniture'
import { LETTERS } from './letters'
import { CLEAR, RAMPS, color, mix, type Color, type Ramp } from './palette'
import { at, disc, put, sprite, stamp, type Sprite } from './pixels'

/** Babel brambles: bold tendrils that grow across each other out of a dark mound, and caught all over in
 * them, any way up, bits of every script there is. They are what is left of talk that nobody understood,
 * so no letter is ever the one that counts: it is a jumble. How they look once they flower, and how
 * everything under them looks while nobody there is understood, is here as well.
 *
 * They are drawn to be read at a glance: the mound is one calm shape, the tendrils are few and thick with
 * a light edge that says how they curl, and every scrap of writing has a dark edge of its own. */

interface Spot { x: number; y: number }
/** How a bramble is colored, from its outline to its brightest edge. */
export interface Look { edge: Color; mound: readonly [Color, Color, Color]; stem: Ramp; back: Ramp; leaf: Ramp; prick: Color | null }

const NIGHTSHADE = RAMPS.bramble
const DARK_LEAF: Ramp = [color('0f1d2e'), color('17383f'), color('23564f'), color('35776a'), color('5fa68a'), color('a5dcb0')]
export const BARE: Look = {
  edge: NIGHTSHADE[0], mound: [color('1c1033'), color('2a1a4a'), color('40296a')], stem: NIGHTSHADE,
  back: [NIGHTSHADE[0], NIGHTSHADE[0], NIGHTSHADE[1], color('432b6c'), color('5b3d88'), NIGHTSHADE[4]], leaf: DARK_LEAF, prick: color('f3e2ff'),
}
export const FRESH: Look = { edge: RAMPS.oak[0], mound: [RAMPS.oak[1], RAMPS.oak[2], RAMPS.oak[3]], stem: RAMPS.oak, back: [RAMPS.oak[0], RAMPS.oak[0], RAMPS.oak[1], RAMPS.oak[2], RAMPS.oak[3], RAMPS.oak[4]], leaf: RAMPS.leaf, prick: null }

/** What is caught in them has faded by different amounts. */
const INKS: readonly Color[] = ['f6e6bd', 'e9c96a', '9fdcc6', 'a9cdf0', 'eeb0c6', 'e8b58c', 'cbb6ea', 'd8e08f'].map(tone => color(tone))

/** A letter as it has come to lie: turned by so many quarters, and leaning. Every pixel of it stays whole, so
 * that it can still be told what it is. */
function fallen(rows: readonly string[], quarters: number, lean: -1 | 0 | 1): readonly string[] {
  let lies = rows
  for (let turn = 0; turn < quarters; turn += 1) lies = Array.from({ length: lies[0].length }, (_, y) => Array.from({ length: lies.length }, (_, x) => lies[lies.length - 1 - x][y]).join(''))
  if (lean === 0) return lies
  const most = Math.floor((lies.length - 1) / 3)
  return lies.map((row, y) => { const by = lean > 0 ? most - Math.floor(y / 3) : Math.floor(y / 3); return '.'.repeat(by) + row + '.'.repeat(most - by) })
}

/** One scrap of writing by its middle, with a dark edge all around it. */
function scrap(target: Sprite, rows: readonly string[], x: number, y: number, tone: Color, dark: Color, glow: Sprite | null): void {
  const [left, top] = [Math.round(x - rows[0].length / 2), Math.round(y - rows.length / 2)]
  const inked = (row: number, column: number) => rows[row]?.[column] === '#'
  for (let row = -1; row <= rows.length; row += 1) for (let column = -1; column <= rows[0].length; column += 1) {
    if (inked(row, column)) { put(target, left + column, top + row, tone); if (glow) put(glow, left + column, top + row, tone) }
    else if (dark !== CLEAR && [-1, 0, 1].some(dy => [-1, 0, 1].some(dx => inked(row + dy, column + dx)))) { put(target, left + column, top + row, dark); if (glow) put(glow, left + column, top + row, CLEAR) }
  }
}

/** Strews scraps of all scripts about, any way up. `where` finds a place for the next one. The same script
 * does not come twice in a row, and none lies on top of another one that was strewn with it. */
export function strew(target: Sprite, count: number, seed: number, where: (random: () => number) => Spot, { large = 0.4, dim = 0, glow = null, lying = [] }: { large?: number; dim?: number; glow?: Sprite | null; lying?: (Spot & { reach: number })[] } = {}): void {
  const random = sequence(seed)
  let last = ''
  for (let tries = 0, set = 0; tries < count * 24 && set < count; tries += 1) {
    const spot = where(random)
    const one = LETTERS[Math.floor(random() * LETTERS.length)]
    const big = random() < large
    // Most of them lean one way or the other, a third have fallen over, and a few stand on their heads.
    const way = random()
    const rows = fallen(big ? one.large : one.small, way < 0.58 ? 0 : way < 0.76 ? 1 : way < 0.92 ? 3 : 2, ([-1, 0, 1] as const)[Math.floor(random() * 3)])
    const reach = Math.max(rows.length, rows[0].length) / 2
    if (one.script === last || lying.some(other => Math.max(Math.abs(other.x - spot.x), Math.abs(other.y - spot.y)) < (other.reach + reach) * 0.86)) continue
    last = one.script
    lying.push({ ...spot, reach })
    set += 1
    scrap(target, rows, spot.x, spot.y, mix(INKS[Math.floor(random() * INKS.length)], NIGHTSHADE[1], Math.min(0.75, dim + random() * 0.16)), NIGHTSHADE[0], glow)
  }
}

export interface Step extends Spot { r: number; turn: number }
/** How a tendril grows: from its root it leans to one side, and the farther it comes the tighter it
 * winds. `loop` is how much room its last turn leaves inside. */
export function tendril(root: Spot, up: number, side: 1 | -1, long: number, thick: number, loop: number, lean = 0.12): Step[] {
  const steps: Step[] = []
  let turn = -Math.PI / 2 - side * lean
  let { x, y } = root
  const tight = 1 / Math.max(2.2, loop)
  for (let step = 0; step <= long; step += 1) {
    const along = step / long
    steps.push({ x, y, r: (thick / 2) * (1 - 0.66 * along), turn })
    turn += side * (0.006 + (tight - 0.006) * Math.min(1, Math.max(0, (along * long - up) / Math.max(1, long - up))) ** 0.7)
    x += Math.cos(turn)
    y += Math.sin(turn)
  }
  return steps
}
const dab = (target: Sprite, x: number, y: number, r: number, tone: Color) => disc(target, Math.round(x), Math.round(y), Math.max(0.6, r), Math.max(0.6, r), tone)

/** Draws one: a dark edge, the stem, its lit side, and a few pricks that point outward. */
export function vine(target: Sprite, steps: readonly Step[], { edge, stem, back, prick }: Look, near: boolean, seed: number): void {
  const tones = near ? stem : back
  for (const { x, y, r } of steps) dab(target, x, y, r + 1, edge)
  const last = Math.round(steps.length * 0.62)
  if (prick !== null) for (let step = 7 + (seed % 4), nth = 0; step < last; step += 11, nth += 1) {
    const { x, y, r, turn } = steps[step]
    const out = turn + (nth % 2 ? 1 : -1) * 1.45
    for (let reach = r; reach <= r + 3.6; reach += 0.5) dab(target, x + Math.cos(out) * reach, y + Math.sin(out) * reach, reach < r + 1.6 ? 1.5 : 1, edge)
    for (let reach = r - 0.5; reach <= r + 2.8; reach += 0.5) put(target, Math.round(x + Math.cos(out) * reach), Math.round(y + Math.sin(out) * reach), reach > r + 0.8 && near ? prick : tones[4])
  }
  for (const { x, y, r } of steps) dab(target, x, y, r, tones[3])
  // The light comes from the upper left, so one side of every turn stays dark.
  for (const { x, y, r } of steps) if (r > 0.9) { dab(target, x + r * 0.3, y + r * 0.42, r * 0.5, tones[2]); dab(target, x - r * 0.32, y - r * 0.42, r * 0.5, tones[4]) }
  steps.forEach(({ x, y, r }, step) => { if (near && r > 1 && step % 9 < 5) put(target, Math.round(x - r * 0.6), Math.round(y - r * 0.72), tones[5]) })
}

const LEAF = ['..##...', '.#####.', '#######', '.#####.', '..##...']
export function leaf(target: Sprite, x: number, y: number, side: 1 | -1, tones: Ramp): void {
  const solid = (row: number, column: number) => LEAF[row]?.[column] === '#'
  for (let row = -1; row <= 5; row += 1) for (let column = -1; column <= 7; column += 1) {
    const tone = solid(row, column) ? (row === 2 && column < 6 ? tones[5] : tones[row < 2 ? 4 : 3])
      : solid(row + 1, column) || solid(row - 1, column) || solid(row, column + 1) || solid(row, column - 1) ? tones[0] : null
    if (tone !== null) put(target, x + column * side, y + row - 2, tone)
  }
}

const BLOOMS = [['.##.##.', '#######', '#######', '.##o##.', '#######', '#######', '.##.##.'], ['.#.#.', '#####', '.#o#.', '#####', '.#.#.']]
export function bloom(target: Sprite, x: number, y: number, petals: Ramp, large: boolean): void {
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

/** The calm part: a few round humps in one tone, with light along their upper edge. */
function mound(target: Sprite, cx: number, base: number, wide: number, tall: number, { edge, mound: tones }: Look, seed: number): void {
  const humps = [[-0.5, 0.62, 0.5], [0.52, 0.56, 0.48], [0.02, 1, 0.62], [-0.86, 0.34, 0.3], [0.88, 0.3, 0.28]] as const
  const top = (x: number) => Math.max(...humps.map(([middle, high, half]) => { const off = (x - cx - middle * wide) / (half * wide); return Math.abs(off) < 1 ? high * tall * Math.sqrt(1 - off * off) : -1 }))
  for (let x = Math.floor(cx - wide * 1.2); x <= cx + wide * 1.2; x += 1) {
    const rise = top(x) + (noise2(x / 3, seed, seed + 5) - 0.5) * 2
    if (rise < 1) continue
    const roof = Math.round(base - rise)
    const floor = base - Math.round(((x - cx) / wide) ** 2 * 2.4)
    put(target, x, roof - 1, edge)
    for (let y = roof; y <= floor; y += 1) put(target, x, y, y >= floor - 1 ? edge : y - roof < 1 ? tones[2] : y - roof < 4 ? tones[1] : tones[0])
  }
}

/** One of the brambles or, given petals, the flowering hedge it turns into. Both have the same shape,
 * so one can take the other's place. */
export function thicket(kind: 'sprig' | 'low' | 'high', variant: number, petals: Ramp | null = null): Prop {
  const random = sequence(500 + variant * 57)
  const [high, sprig] = [kind === 'high', kind === 'sprig']
  const size = high ? 0.92 + random() * 0.3 : (0.66 + random() * 0.16) * (sprig ? 0.62 : 1)
  const [width, height] = high ? [86, 80] : [62, 46]
  const art = sprite(width, height)
  const glow = petals ? null : sprite(width, height)
  const [cx, base] = [width / 2, height - 4]
  const look = petals ? FRESH : BARE
  const wide = (high ? 27 : sprig ? 9 : 20) * (0.9 + random() * 0.2)
  // They come out of the mound from one end to the other and lean over each other, so no two brambles have
  // the same outline and none has a middle.
  const count = high ? 5 : sprig ? 1 + (variant % 2) : 3
  const grown = Array.from({ length: count }, (_, nth) => {
    const place = ((nth + 0.5) / count) * 2 - 1 + (random() - 0.5) * 0.3
    const side = (random() < 0.72 ? place > 0 ? -1 : 1 : place > 0 ? 1 : -1) as 1 | -1
    const near = high ? nth % 2 === 0 : nth !== 1
    const up = (high ? 7 + random() * 24 : 3 + random() * 7) * size
    const long = up + (high ? 26 + random() * 38 : 20 + random() * 24) * size
    const steps = tendril({ x: cx + place * wide * 0.8, y: base - 5 }, up, side, long, ((near ? 4.4 : 3.8) + random() * (high ? 1.4 : 0.6)) * (sprig ? 0.72 : 1), (high ? 2.8 : 2.4) + random() * (high ? 5 : 3.4), (random() - 0.2) * 0.5)
    return { near, side, steps }
  })
  for (const { near, steps } of grown) if (!near) vine(art, steps, look, false, variant)
  /** Somewhere on one of them, or beside it. */
  const along = (chance: () => number): Spot => {
    const { steps } = grown[Math.floor(chance() * grown.length)]
    const { x, y } = steps[Math.floor((0.2 + chance() * 0.8) * (steps.length - 1))]
    return { x: x + (chance() - 0.5) * 13, y: y + (chance() - 0.5) * 11 }
  }
  const inMound = (chance: () => number): Spot => ({ x: cx + (chance() - 0.5) * wide * 2, y: base - 4 - chance() * (high ? 12 : 7) * size })
  // Some are behind the tendrils, some lie on the mound, and the last ones hang in front.
  const lying: (Spot & { reach: number })[] = []
  if (!petals && !sprig) strew(art, high ? 3 : 2, variant * 31 + 7, along, { large: high ? 0.45 : 0.1, dim: 0.36, glow, lying })
  mound(art, cx, base, wide, (high ? 16 : 10) * size, look, variant)
  if (!petals && !sprig) strew(art, high ? 2 : 1, variant * 37 + 11, inMound, { large: 0.2, dim: 0.2, glow, lying })
  grown.forEach(({ near, steps }, nth) => { if (near) vine(art, steps, look, true, variant + nth) })
  if (petals) {
    for (const [nth, { steps, side }] of grown.entries()) for (const share of [0.3, 0.62, 1]) {
      const { x, y } = steps[Math.floor((steps.length - 1) * share)]
      if ((nth + Math.round(share * 10)) % 3) bloom(art, Math.round(x), Math.round(y), petals, share === 1 && nth % 2 === 0); else leaf(art, Math.round(x), Math.round(y), side, look.leaf)
    }
    for (let index = 0; index < (high ? 6 : 4); index += 1) bloom(art, Math.round(cx + (random() - 0.5) * wide * 1.7), Math.round(base - 4 - random() * 9), petals, index % 3 === 0)
  } else {
    strew(art, high ? 5 : sprig ? 1 : 3, variant * 41 + 13, along, { large: high ? 0.4 : 0.1, glow, lying })
  }
  return { art, glow, anchor: { x: Math.round(cx), y: base } }
}

/** A tendril that has crept across the way, with what fell out of it. */
export function creeper(variant: number): Prop {
  const art = sprite(84, 56)
  const side = variant % 2 ? 1 : -1
  const start = { x: side > 0 ? 12 : 72, y: 34 + (variant % 3) * 3 }
  const steps: Step[] = []
  let turn = side > 0 ? -0.25 : Math.PI + 0.25
  let { x, y } = start
  for (let step = 0; step <= 74; step += 1) {
    const share = step / 74
    steps.push({ x, y, r: 2.2 * (1 - 0.6 * share), turn })
    turn += share < 0.55 ? Math.sin(share * 11 + variant) * 0.05 : -side * (0.05 + (share - 0.55) * 0.62)
    x += Math.cos(turn)
    y += Math.sin(turn) * 0.72
  }
  const beside = (random: () => number): Spot => { const step = steps[Math.floor(random() * steps.length)]; return { x: step.x + (random() - 0.5) * 18, y: step.y + (random() - 0.5) * 20 } }
  strew(art, 3, variant * 29 + 3, beside, { large: 0.1, dim: 0.24 })
  vine(art, steps, BARE, true, variant)
  strew(art, 2 + (variant % 3), variant * 43 + 17, beside, { large: 0.15, dim: 0.06 })
  return { art, glow: null, anchor: { x: 42, y: 36 } }
}

/** What has climbed the front of a house: as large as the house's own picture, and laid over it. */
export function climbers(house: Sprite, seed: number): Sprite {
  const art = sprite(house.width, house.height)
  let [left, right, top, bottom] = [house.width, 0, house.height, 0]
  for (let y = 0; y < house.height; y += 1) for (let x = 0; x < house.width; x += 1) if (at(house, x, y) !== CLEAR) { left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y) }
  const [wide, tall] = [right - left, bottom - top]
  // One up each side, so that the door and whatever says what the house is for stay in sight.
  for (const [nth, side] of ([1, -1] as const).entries()) {
    const high = tall * (nth === seed % 2 ? 0.86 : 0.6)
    const steps = tendril({ x: side > 0 ? left + wide * 0.08 : right - wide * 0.08, y: bottom }, high * 0.52, side, high * 1.35, 4.6, 5.4, -0.1)
    vine(art, steps, BARE, true, seed + nth)
    strew(art, nth === seed % 2 ? 5 : 3, seed + nth * 19, random => { const step = steps[Math.floor((0.15 + random() * 0.85) * (steps.length - 1))]; return { x: step.x + (random() - 0.5) * 12, y: step.y + (random() - 0.5) * 12 } }, { large: 0.2, dim: 0.08 })
  }
  return art
}

/** One letter that has fallen out of them and lies on the ground, without an edge. */
export function litter(seed: number): Sprite {
  const { small } = LETTERS[Math.floor(hash2(seed, 0, 19) * LETTERS.length)]
  const rows = fallen(small, Math.floor(hash2(seed, 1, 19) * 4), ([-1, 0, 1] as const)[Math.floor(hash2(seed, 2, 19) * 3)])
  const art = sprite(rows[0].length, rows.length)
  scrap(art, rows, rows[0].length / 2, rows.length / 2, INKS[Math.floor(hash2(seed, 3, 19) * INKS.length)], CLEAR, null)
  return art
}

/** What comes through the brambles when somebody behind them speaks: letters, but no words. */
export function muddle(seed: number): Sprite {
  const art = sprite(40, 14)
  for (let index = 0, x = 6; index < 4; index += 1, x += 9) {
    const { small } = LETTERS[Math.floor(hash2(seed, index, 17) * LETTERS.length)]
    scrap(art, fallen(small, [0, 0, 1, 3, 2][Math.floor(hash2(seed, index, 18) * 5)], 0), x, 7 + (index % 2), NIGHTSHADE[2], CLEAR, null)
  }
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
const DUSK = color('35235c')
/** What a color of the land turns into where the brambles have it. */
export const dusk = (tone: Color): Color => mix(hush(tone, HUSHED), DUSK, 0.46)
/** Brambles that nobody is caught in, half gone into the dusk behind everything else. */
export const sunk = (source: Sprite): Sprite => ({ width: source.width, height: source.height, data: source.data.map(tone => tone === CLEAR ? tone : mix(hush(tone, 0.45), DUSK, 0.42)) })
export const hushed = (source: Sprite): Sprite => ({ width: source.width, height: source.height, data: source.data.map(tone => hush(tone, HUSHED)) })

export const overlay = (under: Sprite, over: Sprite): Sprite => { const both: Sprite = { width: under.width, height: under.height, data: under.data.slice() }; stamp(both, over, 0, 0); return both }
