import { KINDS } from '../../../domain/world/land'
import { GLOBE, color, mix, type Color } from '../art/palette'
import { SCRIPTS } from './globe-weave'

/** The colors that the world as a whole is painted in, round or flat. */

/** Lets two tones pass into each other, dot by dot, four across and four down. */
export const BAYER = Float64Array.from([0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5], v => (v + 0.5) / 16 - 0.5)
export const NIGHT = color('141a4a')

/** After six of the sea come three for each kind of land, and then the brambles, in the order of `weave`. */
export const LAND = 6
export const BRAMBLE = LAND + KINDS.length * 3
export const TONES: readonly Color[] = [
  ...GLOBE.ocean,
  ...KINDS.flatMap(k => GLOBE.land[k].map(t => color(t))),
  // Land under the brambles, as calm as it can be: two dark tones, their curls, and letters in many colors.
  color('1f1340'),
  color('2a1b52'),
  color('4d3280'),
  color('6b49a6'),
  ...['8f79c6', 'a8708f', '5f918f', '9c8a5c', '6a7fb8', 'a37c62'].slice(0, SCRIPTS).map(tone => color(tone)),
]

/** The same in the night, at dusk, in a low sun, by day, and right under the sun. */
export const STEPS = [0.62, 0.4, 0.2, 0, -1].map(k =>
  Uint32Array.from(TONES, t => (k > 0 ? mix(t, NIGHT, k) : k < 0 ? mix(t, color('fff6d8'), 0.1) : t)),
)

/** Which tone the sea has, by how far off the land is. */
export const depthOf = (offshore: number, dither: number): number => { const away = offshore * 1.1 + dither * 2; return away < 2.2 ? 0 : away < 5 ? 1 : away < 10 ? 2 : away < 20 ? 3 : away < 38 ? 4 : 5 }
/** Which of its three tones land has, by how much it goes up and down. */
export const heightOf = (relief: number): number => relief > 150 ? 2 : relief > 70 || relief & 32 ? 1 : 0

/** `mix()` for two colors that nothing shines through, several times as fast. */
export const blend = (from: Color, to: Color, t: number): Color => {
  const k = (t * 256) | 0, l = 256 - k
  return (((from & 255) * l + (to & 255) * k) >> 8 | ((from >>> 8 & 255) * l + (to >>> 8 & 255) * k) & 0xff00 | (((from >>> 16 & 255) * l + (to >>> 16 & 255) * k) << 8) & 0xff0000 | 0xff000000) >>> 0
}
