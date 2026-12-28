import { sequence } from '../../../domain/world/noise'
import { CLEAR, color, mix, type Ramp } from './palette'
import { at, disc, put, sprite, type Sprite } from './pixels'
import { BARE, FRESH, bloom as flower, hush, leaf, strew, tendril, vine, type Step } from './thorns'

/** A place that Babel brambles have, as one picture: a bold tendril that has grown over it from behind, a
 * curl at each corner, and scraps of all scripts strewn over the whole. The place itself stays easy to see.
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
  /** How much of the tendrils remains, in (0, 1]. */
  grown?: number
  /** From a village at 0 to one of the largest cities at 5: the larger, the more of them there are. */
  much?: number
}

const MARGIN = { side: 20, top: 29, foot: 6 }
/** How far the color goes out of a place, and what it takes on instead. */
const DULL = { hush: 0.16, tint: color('3a2060'), much: 0.08 }

export function snare(place: Sprite, seed: number, { bloom = null, grown = 1, much = 1 }: SnareOptions = {}): Snared {
  const art = sprite(place.width + MARGIN.side * 2, place.height + MARGIN.top + MARGIN.foot)
  const random = sequence(seed * 97 + 11)
  const look = bloom ? FRESH : BARE
  const side = seed % 2 ? 1 : -1
  const [left, foot] = [MARGIN.side, MARGIN.top + place.height - 2]
  const [wide, tall] = [place.width, place.height]
  /** Along the front of the place, from one end at -1 to the other at 1. */
  const along = (share: number) => left + wide / 2 + (share * side * wide) / 2
  const kept = (steps: Step[]) => grown >= 1 ? steps : steps.slice(0, Math.max(4, Math.round(steps.length * grown)))

  // Behind it: up past the roof, and then around a letter. A village has a small one, and a large city several.
  const strong = [0.72, 0.9, 1, 1.06, 1.14, 1.2][Math.max(0, Math.min(5, much))]
  const high = Math.min(tall * 0.94, 62)
  const tallest = tendril({ x: along(-0.8), y: foot }, high, side as 1 | -1, high + 47 * strong, 5 * strong, 6.2 * strong, 0.02)
  const others = much < 3 ? [] : Array.from({ length: much - 2 }, (_, nth) => { const up = Math.min(tall * (0.5 + random() * 0.3), 58); return tendril({ x: along(-0.35 + nth * 0.45), y: foot }, up, (nth % 2 ? side : -side) as 1 | -1, up + 40 + random() * 12, 5, 5.4, 0.05) })
  for (const [nth, steps] of [tallest, ...others].entries()) vine(art, kept(steps), look, nth === 0, seed + nth * 5)
  for (let y = 0; y < tall; y += 1) for (let x = 0; x < wide; x += 1) {
    const tone = at(place, x, y)
    if (tone !== CLEAR) put(art, x + left, y + MARGIN.top, bloom ? tone : mix(hush(tone, DULL.hush), DULL.tint, DULL.much))
  }
  // In front of it, at both corners, where they come out of the ground.
  const corners = [
    tendril({ x: along(-1.06), y: foot + 2 }, 4 + random() * 3, -side as 1 | -1, 27 * strong, 4 * strong, 2.8, 0.16),
    ...(much > 0 ? [tendril({ x: along(0.98), y: foot + 2 }, 7 + random() * 4, side as 1 | -1, 34 * strong, 4.4 * strong, 3.2, 0.1)] : []),
  ]
  if (grown > 0.3) for (const share of much > 0 ? [-1.02, 1] : [-1.02]) disc(art, Math.round(along(share)), foot + 2, 8 * strong, 3, look.mound[0])
  corners.forEach((steps, nth) => vine(art, kept(steps), look, true, seed + nth + 1))

  if (bloom) {
    const [tip, ...ends] = [kept(tallest), ...corners.map(kept)]
    const end = tip[tip.length - 1]
    flower(art, Math.round(end.x), Math.round(end.y), bloom, true)
    for (const share of [0.2, 0.45, 0.7]) { const { x, y } = tip[Math.floor((tip.length - 1) * share)]; if (share === 0.45) leaf(art, Math.round(x), Math.round(y), side as 1 | -1, look.leaf); else flower(art, Math.round(x), Math.round(y), bloom, false) }
    for (const steps of ends) { const { x, y } = steps[steps.length - 1]; flower(art, Math.round(x), Math.round(y), bloom, true) }
  } else {
    const lines = [tallest, tallest, ...corners, ...others]
    if (grown >= 1) strew(art, [3, 5, 7, 9, 12, 15][Math.max(0, Math.min(5, much))], seed * 13 + 5, chance => { const steps = lines[Math.floor(chance() * lines.length)]; const step = steps[Math.floor((0.25 + chance() * 0.75) * (steps.length - 1))]; return { x: step.x + (chance() - 0.5) * 12, y: step.y + (chance() - 0.5) * 11 } }, { large: 0.14, dim: 0.06 })
  }
  return { art, dx: MARGIN.side, dy: MARGIN.top }
}
