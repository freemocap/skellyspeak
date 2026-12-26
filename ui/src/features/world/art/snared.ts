import { hash2, sequence } from '../../../domain/world/noise'
import { CLEAR, RAMPS, color, mix, type Color, type Ramp } from './palette'
import { at, disc, put, sprite, type Sprite } from './pixels'
import { hush } from './thorns'

/** A place with brambles wound around it as one self-contained sprite.
 * Nothing of these brambles stands on the free map. */

export interface Snared {
  art: Sprite
  /** Pixel offset of the inner place sprite inside `art`. */
  dx: number
  dy: number
}

export interface SnareOptions {
  /** Petal ramp when the brambles come into flower before letting go. */
  bloom?: Ramp | null
  /** How much of the bramble stems remain, in (0, 1]. */
  grown?: number
}

interface Look {
  stem: Ramp
  leaf: Ramp
  petals: Ramp | null
}

const THORNY: Look = {
  stem: RAMPS.bramble,
  leaf: [color('10222e'), color('1f4442'), color('2f6158'), color('47806c'), color('6da586'), color('a5d0a0')],
  petals: null,
}

const MARGIN = { side: 13, top: 10, foot: 6 }

interface Spot { x: number; y: number }

const bend = (a: Spot, over: Spot, b: Spot) => (t: number): Spot => ({
  x: (1 - t) ** 2 * a.x + 2 * t * (1 - t) * over.x + t * t * b.x,
  y: (1 - t) ** 2 * a.y + 2 * t * (1 - t) * over.y + t * t * b.y,
})

const LEAF_PIXELS: readonly (readonly [number, number, number])[] = [
  [1, 0, 3], [2, 0, 4], [3, 0, 3], [2, -1, 5], [3, -1, 4], [2, 1, 2], [3, 1, 2], [4, 0, 2],
  [1, -1, 0], [2, -2, 0], [3, -2, 0], [4, -1, 0], [5, 0, 0], [4, 1, 0], [3, 2, 0], [2, 2, 0], [1, 1, 0],
]

const FLOWER_PIXELS: readonly (readonly [number, number, number])[] = [
  [0, -1, 5], [-1, 0, 5], [1, 0, 4], [0, 1, 3], [-1, -1, 4], [1, -1, 4], [-1, 1, 3], [1, 1, 3],
  [0, -2, 0], [-2, 0, 0], [2, 0, 0], [0, 2, 0], [-2, -1, 0], [2, -1, 0], [-1, -2, 0], [1, -2, 0],
  [-2, 1, 0], [2, 1, 0], [-1, 2, 0], [1, 2, 0],
]

/** One stem along a quadratic curve, lit from the upper left, with optional curled tip. */
function vine(
  art: Sprite,
  path: (t: number) => Spot,
  thick: number,
  { stem, leaf, petals }: Look,
  seed: number,
  grown: number,
  curl = 0,
): void {
  const steps = 64
  const last = Math.max(3, Math.round(steps * grown))
  const points = Array.from({ length: last + 1 }, (_, i) => ({
    ...path(i / steps),
    r: thick / 2 * (1 - 0.45 * i / steps),
  }))

  if (curl && grown === 1) {
    let turn = Math.atan2(points[last].y - points[last - 4].y, points[last].x - points[last - 4].x)
    let { x, y } = points[last]
    for (let i = 0; i < 17; i += 1) {
      turn += curl * (0.2 + i * 0.016)
      x += Math.cos(turn) * 0.7
      y += Math.sin(turn) * 0.7
      points.push({ x, y, r: Math.max(0.5, thick / 2 * (0.55 - i * 0.015)) })
    }
  }

  const dab = (x: number, y: number, r: number, tone: Color) =>
    disc(art, Math.round(x), Math.round(y), Math.max(0.55, r), Math.max(0.55, r), tone)

  for (const { x, y, r } of points) dab(x, y, r + 1, stem[0])

  if (!petals) {
    for (let i = 5; i < last - 2; i += 8) {
      const { x, y, r } = points[i]
      const lean = Math.atan2(points[i + 2].y - y, points[i + 2].x - x) + (i % 16 === 5 ? 1.3 : -1.3)
      for (let o = r; o <= r + 2.6; o += 0.5) {
        put(art, Math.round(x + Math.cos(lean) * o), Math.round(y + Math.sin(lean) * o), o > r + 1.7 ? stem[5] : stem[4])
      }
    }
  }

  for (const { x, y, r } of points) dab(x, y, r, stem[3])

  points.forEach(({ x, y, r }, i) => {
    if (r > 0.7 && hash2(i >> 1, 3, seed) > 0.2) put(art, Math.round(x - r * 0.4), Math.round(y - r * 0.6), stem[4])
    if (r > 1.1) put(art, Math.round(x + r * 0.5), Math.round(y + r * 0.7), stem[2])
  })

  for (let i = 9; i < last - 3; i += petals ? 13 : 19) {
    const { x, y } = points[i]
    const side = (i + seed) % 2 ? 1 : -1
    const px = Math.round(x)
    const py = Math.round(y)
    for (const [dx, dy, t] of LEAF_PIXELS) put(art, px + dx * side, py + dy, leaf[t])
    if (petals && (i + seed) % 3) {
      for (const [dx, dy, t] of FLOWER_PIXELS) {
        put(art, px + dx, py + dy, petals[t])
        put(art, px, py, RAMPS.gold[4])
      }
    }
  }
}

/** Winds brambles around `place`. With `bloom`, stems turn green and blossom; `grown`
 * scales how far along the stems extend as they let go. */
export function snare(place: Sprite, seed: number, { bloom = null, grown = 1 }: SnareOptions = {}): Snared {
  const width = place.width + MARGIN.side * 2
  const height = place.height + MARGIN.top + MARGIN.foot
  const art = sprite(width, height)
  const random = sequence(seed * 97 + 11)
  const look: Look = bloom ? { stem: RAMPS.oak, leaf: RAMPS.leaf, petals: bloom } : THORNY
  const dim: Look = {
    ...look,
    stem: [look.stem[0], look.stem[0], look.stem[1], look.stem[2], look.stem[3], look.stem[4]],
  }
  const left = MARGIN.side
  const right = MARGIN.side + place.width
  const foot = MARGIN.top + place.height - 2
  const wide = place.width
  const tall = place.height
  const shake = (n: number) => (random() - 0.5) * 2 * n

  const top = (x: number): number => {
    const col = Math.max(0, Math.min(wide - 1, Math.round(x)))
    for (let y = 0; y < tall; y += 1) if (at(place, col, y) !== CLEAR) return tall - y
    return 4
  }
  const turn = seed % 2 ? 1 : -1
  const over = (a: number, b: number) => Math.max(...[0.25, 0.5, 0.75].map(t => top(wide * (a + (b - a) * t))))
  const hoop = (a: number, b: number, up: number, thick: number, l: Look, n: number, y = 1) =>
    vine(
      art,
      bend(
        { x: left + wide * a + shake(1.5), y: foot + y },
        { x: left + wide * (a + b) / 2 + shake(3), y: foot - up * 2 },
        { x: left + wide * b + shake(1.5), y: foot + y },
      ),
      thick,
      l,
      seed + n,
      grown,
    )

  // Behind the place: one arch over the roof, and a lower one on the far side.
  if (turn > 0) {
    hoop(-0.04, 0.7, over(0, 0.7) + 5, 2.9, dim, 11)
    hoop(0.56, 1.08, over(0.6, 1) * 0.8 + 3, 2.6, dim, 12)
  } else {
    hoop(0.3, 1.04, over(0.3, 1) + 5, 2.9, dim, 11)
    hoop(-0.08, 0.44, over(0, 0.4) * 0.8 + 3, 2.6, dim, 12)
  }

  for (let y = 0; y < place.height; y += 1) {
    for (let x = 0; x < place.width; x += 1) {
      const tone = at(place, x, y)
      if (tone !== CLEAR) {
        put(art, x + MARGIN.side, y + MARGIN.top, bloom ? tone : mix(hush(tone, 0.3), color('3a2060'), 0.1))
      }
    }
  }

  // In front: one stem up the side, and low arches rooted at the corners.
  const near = turn > 0 ? left : right
  const up = Math.min(tall * 0.66, 26)
  vine(
    art,
    bend(
      { x: near - turn * 6, y: foot + 3 },
      { x: near + turn * wide * 0.02, y: foot - up * 1.1 },
      { x: near + turn * wide * (0.26 + random() * 0.08), y: foot - up },
    ),
    2.8,
    look,
    seed + 1,
    grown,
    turn,
  )

  const low = Math.min(9, tall * 0.3)
  const px = (n: number) => n / wide
  const lowArches: [number, number][] = [
    [px(-9), px(4)],
    [px(1), px(12)],
    [1 - px(12), 1 - px(1)],
    [1 - px(4), 1 + px(9)],
    ...(wide > 34 ? [[0.36, 0.58] as [number, number]] : []),
  ]
  lowArches.forEach(([a, b], i) => {
    hoop(a, b, i === 4 ? low * 0.45 : low * (0.75 + random() * 0.5), 2.6, look, 20 + i, 3 + (i % 2))
  })

  return { art, dx: MARGIN.side, dy: MARGIN.top }
}
