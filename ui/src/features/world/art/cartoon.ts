import { BUILDS, KINGS, belly, layered, shell, trimmed, type Part } from './beetles'
import { written } from './king'
import { CLEAR, RAMPS, color, type Color, type Ramp } from './palette'
import { disc, outline, put, sprite, type Sprite } from './pixels'

/** What the small scenes between two nights are played with: an old rubber boot that something flowers in, flowers that somebody can bend,
 * blow bare or put on their head, and what a king looks like who would rather be a stone. */

const tones = (list: string): Ramp => list.split(' ').map(tone => color(tone)) as unknown as Ramp
const RUBBER = tones('4a2413 9c5a1f d08a26 eeb23a fad55e fff0a4')
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5]
const dots = (x: number, y: number) => (BAYER[(y & 3) * 4 + (x & 3)] + 0.5) / 16
/** A tone between the darkest one that is not an edge and the lightest, from 0 to 1. */
const toned = (ramp: Ramp, light: number, x: number, y: number) => ramp[Math.max(1, Math.min(5, Math.floor(1.4 + light * 4 + dots(x, y) * 0.55)))]

/** The boot, from the middle of its shaft on the ground: how wide and high it is, where its opening is, and where one could bite its toe. */
export const WELLY = { half: 9, high: 41, long: 30, opening: 38, toe: { x: 27, up: 9 } }
/** It points to the right. */
export function wellyOf(): Part {
  const art = sprite(48, 48), [cx, ground] = [13, 45], layer = layered(art, RUBBER[0])
  layer(part => {
    for (let y = ground - 39; y <= ground - 4; y += 1) for (let x = 2; x < 46; x += 1) {
      const [a, up] = [x + 0.5 - cx, ground - y - 0.5], waist = Math.max(0, 1 - Math.abs(up - 19) / 9) * 1.1
      const shaft = a > -9 + waist * 0.5 && a < 9 - waist
      const instep = up < 21 && a > 0 && ((a - 2) / 19) ** 2 + ((up - 2) / 18) ** 2 < 1
      const toe = ((a - 19.5) / 10.5) ** 2 + ((up - 9) / 8.4) ** 2 < 1
      if (!shaft && !instep && !toe) continue
      // Round like a pipe above, and like a ball in front.
      const across = (a + 9) / 18, pipe = 0.86 - Math.abs(across - 0.26) * 0.95
      const ball = 0.44 + (up - 9) / 8.4 * 0.44 - Math.max(0, a - 19) / 10 * 0.34
      const share = Math.max(0, Math.min(1, (a - 4) / 9)) * Math.max(0, Math.min(1, (24 - up) / 8))
      put(part, x, y, toned(RUBBER, pipe * (1 - share) + ball * share, x, y))
    }
  })
  // Folds where it has been bent so often, and what shines on it.
  for (const [x, up, long] of [[5, 21, 5], [7, 18, 6]] as const) for (let nth = 0; nth < long; nth += 1) {
    put(art, cx + x + nth - 3, ground - up + Math.round(nth * nth * 0.12), RUBBER[2])
    put(art, cx + x + nth - 3, ground - up + 1 + Math.round(nth * nth * 0.12), RUBBER[4])
  }
  for (let y = 9; y < 21; y += 1) put(art, cx - 6, ground - 41 + y, RUBBER[5])
  for (const [x, up] of [[14, 16], [15, 16], [16, 15], [17, 15], [20, 14]]) put(art, cx + x, ground - up, RUBBER[5])
  // A sole with a heel.
  layer(part => {
    for (let x = -10; x < 30; x += 1) for (let up = 0; up < 4; up += 1) {
      const [gap, round] = [up < 2 && x > 2 && x < 7, x === 29 && up !== 2]
      if (!gap && !round) put(part, cx + x, ground - up, RAMPS.wood[up === 3 ? 3 : up === 0 ? 1 : 2])
    }
  }, RAMPS.wood[0])
  // Its rolled edge, seen a little from above, with earth in it.
  layer(part => {
    disc(part, cx - 0.5, ground - 38, 10.4, 3.6, RUBBER[4]); disc(part, cx - 0.5, ground - 37.4, 10.4, 3, RUBBER[3])
    disc(part, cx - 0.5, ground - 38.4, 8, 2.1, RAMPS.dirt[0]); disc(part, cx - 0.5, ground - 38, 7, 1.4, RAMPS.dirt[2])
  })
  return trimmed({ art, x: cx, y: ground })
}

/** Goes over a square picture and asks for each tone, by where it is from the middle, and by its place in the picture. */
function ask(part: Sprite, tone: (a: number, b: number, x: number, y: number) => Color): void {
  const { width: size } = part
  for (let y = 0; y < size; y += 1) for (let x = 0; x < size; x += 1) {
    const found = tone(x + 0.5 - size / 2, y + 0.5 - size / 2, x, y)
    if (found !== CLEAR) put(part, x, y, found)
  }
}
/** What a flower is painted in. */
export interface Dyed { petals: Ramp; heart: Ramp }
export const ROSY: Dyed = { petals: RAMPS.pink, heart: RAMPS.gold }
/** So many petals it has. */
const PETALS = 9
/** A flower by its middle, `r` pixels to the tips of its petals. `opens` goes from a bud, at 0, to all of it. */
export function bloomOf({ petals, heart }: Dyed, r: number, opens: number): Part {
  const size = Math.ceil(r) * 2 + 5, art = sprite(size, size), layer = layered(art, petals[0]), held = { x: size / 2, y: size / 2 }
  if (opens < 0.3) {
    // Closed: a drop with its point up, in a green cup.
    const [wide, high] = [r * (0.42 + opens), r * (0.66 + opens)]
    layer(part => ask(part, (a, b, x, y) => {
      const [u, v] = [a / wide, b / high]
      if (v <= -1 || v >= 0.8 || Math.abs(u) >= Math.sqrt(1 - Math.max(0, v) ** 2) * Math.min(1, (v + 1) * 1.1) ** 0.7) return CLEAR
      return toned(petals, 0.62 - u * 0.36 - v * 0.12, x, y)
    }))
    layer(part => ask(part, (a, b) => {
      const [u, v] = [a / wide, b / high], teeth = 0.1 + Math.abs(((u * 1.5 + 9) % 1) - 0.5) * 0.7
      return v > teeth && v < 1.02 && Math.abs(u) < 1 - Math.max(0, v - 0.4) ? RAMPS.leaf[u < -0.1 ? 4 : 3] : CLEAR
    }), RAMPS.leaf[0])
    return { art, ...held }
  }
  const reach = r * Math.min(1.08, 0.5 + opens * 0.5), [long, wide] = [reach * 0.4, reach * 0.27]
  const petal = (part: Sprite, nth: number, dims: number) => {
    const turn = nth / PETALS * Math.PI * 2 + 0.3, [ux, uy] = [Math.cos(turn), Math.sin(turn) * 0.94]
    ask(part, (a, b, x, y) => {
      const along = a * ux + b * uy - reach * 0.62, aside = b * ux - a * uy
      if ((along / long) ** 2 + (aside / wide) ** 2 >= 1) return CLEAR
      return Math.abs(aside) < 0.5 && along < long * 0.3 ? petals[2] : toned(petals, 0.5 - (ux + uy * 1.2) * 0.22 + along / long * 0.16 - dims, x, y)
    })
  }
  // Every other one is behind the ones beside it.
  for (const [first, dims] of [[0, 0.16], [1, 0]]) layer(part => { for (let nth = first; nth < PETALS; nth += 2) petal(part, nth, dims) })
  layer(part => ask(part, (a, b, x, y) => {
    const [u, v] = [a / (r * 0.36), b / (r * 0.34)]
    if (u * u + v * v >= 1) return CLEAR
    return heart[(x + y * 2) % 5 === 0 ? 2 : u + v < -0.4 ? 5 : u + v < 0.6 ? 4 : 3]
  }), heart[0])
  return { art, ...held }
}
/** What is left where a flower was. */
export function knobOf(r: number): Part {
  const size = Math.ceil(r) * 2 + 4, art = sprite(size, size), c = size / 2 - 0.5
  disc(art, c, c, r, r * 0.9, RAMPS.leaf[3])
  disc(art, c - r * 0.3, c - r * 0.3, r * 0.4, r * 0.4, RAMPS.leaf[5]); outline(art, RAMPS.leaf[0])
  return { art, x: size / 2, y: size / 2 }
}
/** A leaf that points to the right, held where it grows from its stem. */
export function leafOf(long: number): Part {
  const [width, height] = [Math.ceil(long) + 4, Math.ceil(long * 0.62) + 4], art = sprite(width, height), base = height - 3
  for (let x = 1; x < width - 1; x += 1) {
    const t = (x - 0.5) / long
    if (t < 0 || t > 1) continue
    const middle = base - Math.sin(t * Math.PI * 0.62) * long * 0.4, half = Math.sin(Math.PI * t ** 0.8) * long * 0.19 + 0.35
    for (let y = 0; y < height; y += 1) {
      const off = Math.abs(y + 0.5 - middle)
      if (off < half) put(art, x, y, RAMPS.leaf[off < 0.5 ? 2 : y < middle ? 5 : 3])
    }
  }
  outline(art, RAMPS.leaf[0])
  return { art, x: 1, y: base }
}
/** One petal by itself, in rows, for the wind. */
export const PETAL: readonly (readonly string[])[] = [
  ['.###.', '#####', '#####', '.###.'], ['.##.', '####', '####', '####', '.##.'], ['###..', '#####', '.####', '..##.'],
  ['..###', '#####', '####.', '.##..'],
]

/** One fold of the king's neck, when somebody pulls at his head. */
export function foldOf(): Sprite {
  const art = sprite(23, 13), { body } = KINGS
  disc(art, 11, 6, 9.6, 4.8, body[2]); disc(art, 10.4, 5.2, 8.4, 3.6, body[3]); disc(art, 8.6, 4.2, 4.6, 1.8, body[4]); outline(art, body[0])
  return art
}
/** The king as a stone: nothing but his shell, close to the ground. */
export function stoneOf(): Part {
  const { half, high } = BUILDS.king, art = sprite(half * 2 + 10, high + 10), layer = layered(art, KINGS.body[0]), [cx, floor] = [half + 5, high + 5]
  layer(part => belly(part, { art, cx, ground: floor + 1, floor: floor - 1, layer }, half, 2, KINGS.body, 9))
  layer(part => shell(part, cx, floor, half, high, KINGS.shell, written(half, high)), KINGS.shell[0])
  return trimmed({ art, x: cx, y: floor + 1 })
}

/** The same picture turned by quarters, clockwise. */
export function quarter(from: Sprite, turns: number): Sprite {
  const many = ((turns % 4) + 4) % 4, { width, height, data } = from
  if (many === 0) return from
  const out = many === 2 ? sprite(width, height) : sprite(height, width)
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
    const tone = data[y * width + x], [column, row] = many === 1 ? [height - 1 - y, x] : many === 2 ? [width - 1 - x, height - 1 - y] : [y, width - 1 - x]
    if (tone !== CLEAR) put(out, column, row, tone)
  }
  return out
}
/** Something that shines, `size` pixels to each of its four tips. */
export function glintOf(size: number): Sprite {
  const art = sprite(size * 2 + 1, size * 2 + 1)
  for (let n = -size; n <= size; n += 1) {
    const tone = RAMPS.gold[Math.abs(n) < size * 0.6 ? 5 : 4]
    put(art, size + n, size, tone); put(art, size, size + n, tone)
  }
  if (size > 2) for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) put(art, size + a, size + b, RAMPS.gold[5])
  put(art, size, size, RAMPS.white[5])
  return art
}
