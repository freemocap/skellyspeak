import { hash2, sequence } from '@domain/noise'
import { CLEAR, RAMPS, color, mix, type Color, type Ramp } from '@art/palette'
import { at, disc, put, sprite, type Sprite } from '@art/pixels'
import { hush } from '@art/thorns'

/** Throwaway: a place with the brambles wound around it, as one picture of its own. Nothing of it stands on the map. */
export interface Snared { art: Sprite; /** Where the place itself is in there. */ dx: number; dy: number }
interface Look { stem: Ramp; leaf: Ramp; petals: Ramp | null }
const THORNY: Look = { stem: RAMPS.bramble, leaf: [color('10222e'), color('1f4442'), color('2f6158'), color('47806c'), color('6da586'), color('a5d0a0')], petals: null }
const MARGIN = { side: 13, top: 10, foot: 6 }
type Spot = { x: number; y: number }
const bend = (a: Spot, over: Spot, b: Spot) => (t: number): Spot => ({ x: (1 - t) ** 2 * a.x + 2 * t * (1 - t) * over.x + t * t * b.x, y: (1 - t) ** 2 * a.y + 2 * t * (1 - t) * over.y + t * t * b.y })

/** One stem along a path, as far as it has grown, lit from the upper left. */
function vine(art: Sprite, path: (t: number) => Spot, thick: number, { stem, leaf, petals }: Look, seed: number, grown: number, curl = 0): void {
  const steps = 64, last = Math.max(3, Math.round(steps * grown)), points = Array.from({ length: last + 1 }, (_, i) => ({ ...path(i / steps), r: thick / 2 * (1 - .45 * i / steps) }))
  if (curl && grown === 1) { let turn = Math.atan2(points[last].y - points[last - 4].y, points[last].x - points[last - 4].x), { x, y } = points[last]; for (let i = 0; i < 17; i++) { turn += curl * (.2 + i * .016); x += Math.cos(turn) * .7; y += Math.sin(turn) * .7; points.push({ x, y, r: Math.max(.5, thick / 2 * (.55 - i * .015)) }) } }
  const dab = (x: number, y: number, r: number, tone: Color) => disc(art, Math.round(x), Math.round(y), Math.max(.55, r), Math.max(.55, r), tone)
  for (const { x, y, r } of points) dab(x, y, r + 1, stem[0])
  if (!petals) for (let i = 5; i < last - 2; i += 8) { const { x, y, r } = points[i], lean = Math.atan2(points[i + 2].y - y, points[i + 2].x - x) + (i % 16 === 5 ? 1.3 : -1.3); for (let o = r; o <= r + 2.6; o += .5) put(art, Math.round(x + Math.cos(lean) * o), Math.round(y + Math.sin(lean) * o), o > r + 1.7 ? stem[5] : stem[4]) }
  for (const { x, y, r } of points) dab(x, y, r, stem[3])
  points.forEach(({ x, y, r }, i) => { if (r > .7 && hash2(i >> 1, 3, seed) > .2) put(art, Math.round(x - r * .4), Math.round(y - r * .6), stem[4]); if (r > 1.1) put(art, Math.round(x + r * .5), Math.round(y + r * .7), stem[2]) })
  for (let i = 9; i < last - 3; i += petals ? 13 : 19) {
    const { x, y } = points[i], side = (i + seed) % 2 ? 1 : -1, px = Math.round(x), py = Math.round(y)
    for (const [dx, dy, t] of [[1, 0, 3], [2, 0, 4], [3, 0, 3], [2, -1, 5], [3, -1, 4], [2, 1, 2], [3, 1, 2], [4, 0, 2], [1, -1, 0], [2, -2, 0], [3, -2, 0], [4, -1, 0], [5, 0, 0], [4, 1, 0], [3, 2, 0], [2, 2, 0], [1, 1, 0]]) put(art, px + dx * side, py + dy, leaf[t])
    if (petals && (i + seed) % 3) for (const [dx, dy, t] of [[0, -1, 5], [-1, 0, 5], [1, 0, 4], [0, 1, 3], [-1, -1, 4], [1, -1, 4], [-1, 1, 3], [1, 1, 3], [0, -2, 0], [-2, 0, 0], [2, 0, 0], [0, 2, 0], [-2, -1, 0], [2, -1, 0], [-1, -2, 0], [1, -2, 0], [-2, 1, 0], [2, 1, 0], [-1, 2, 0], [1, 2, 0]]) { put(art, px + dx, py + dy, petals[t]); put(art, px, py, RAMPS.gold[4]) }
  }
}

/** `bloom` turns every stem green and sets flowers on it, which is what they do before they let go. `grown` is how much of them is left.
 * The place stays the thing to look at: thorns at both corners, a few along its foot, one stem up its side and one over its roof. */
export function snare(place: Sprite, seed: number, { bloom = null, grown = 1 }: { bloom?: Ramp | null; grown?: number } = {}): Snared {
  const width = place.width + MARGIN.side * 2, height = place.height + MARGIN.top + MARGIN.foot, art = sprite(width, height), random = sequence(seed * 97 + 11)
  const look: Look = bloom ? { stem: RAMPS.oak, leaf: RAMPS.leaf, petals: bloom } : THORNY, dim: Look = { ...look, stem: [look.stem[0], look.stem[0], look.stem[1], look.stem[2], look.stem[3], look.stem[4]] }
  const [left, right, foot] = [MARGIN.side, MARGIN.side + place.width, MARGIN.top + place.height - 2], wide = place.width, tall = place.height, shake = (n: number) => (random() - .5) * 2 * n
  // How high the picture is over its left, middle and right, so that nothing hangs in the air beside it.
  const top = (x: number) => { for (let y = 0; y < tall; y++) if (at(place, Math.max(0, Math.min(wide - 1, Math.round(x))), y) !== CLEAR) return tall - y; return 4 }
  const turn = seed % 2 ? 1 : -1, over = (a: number, b: number) => Math.max(...[.25, .5, .75].map(t => top(wide * (a + (b - a) * t))))
  const hoop = (a: number, b: number, up: number, thick: number, l: Look, n: number, y = 1) => vine(art, bend({ x: left + wide * a + shake(1.5), y: foot + y }, { x: left + wide * (a + b) / 2 + shake(3), y: foot - up * 2 }, { x: left + wide * b + shake(1.5), y: foot + y }), thick, l, seed + n, grown)
  // Behind it: one from side to side over the roof, and one lower on the other side.
  if (turn > 0) { hoop(-.04, .7, over(0, .7) + 5, 2.9, dim, 11); hoop(.56, 1.08, over(.6, 1) * .8 + 3, 2.6, dim, 12) } else { hoop(.3, 1.04, over(.3, 1) + 5, 2.9, dim, 11); hoop(-.08, .44, over(0, .4) * .8 + 3, 2.6, dim, 12) }
  for (let y = 0; y < place.height; y++) for (let x = 0; x < place.width; x++) { const tone = at(place, x, y); if (tone !== CLEAR) put(art, x + MARGIN.side, y + MARGIN.top, bloom ? tone : mix(hush(tone, .3), color('3a2060'), .1)) }
  // In front: one stem up the side, and low ones that root at the corners and leave the middle open.
  const near = turn > 0 ? left : right, up = Math.min(tall * .66, 26)
  vine(art, bend({ x: near - turn * 6, y: foot + 3 }, { x: near + turn * wide * .02, y: foot - up * 1.1 }, { x: near + turn * wide * (.26 + random() * .08), y: foot - up }), 2.8, look, seed + 1, grown, turn)
  const low = Math.min(9, tall * .3), px = (n: number) => n / wide, at2 = [[px(-9), px(4)], [px(1), px(12)], [1 - px(12), 1 - px(1)], [1 - px(4), 1 + px(9)], ...(wide > 34 ? [[.36, .58]] : [])]
  at2.forEach(([a, b], i) => hoop(a, b, i === 4 ? low * .45 : low * (.75 + random() * .5), 2.6, look, 20 + i, 3 + (i % 2)))
  return { art, dx: MARGIN.side, dy: MARGIN.top }
}
