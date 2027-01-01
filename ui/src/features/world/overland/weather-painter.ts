import { RAD, type At } from '../../../domain/world/land'
import { hash2, noise2 } from '../../../domain/world/noise'
import type { Thunder } from '../../../platform/world/weather'

/** The light of lightning in the clouds. Nothing else is ever drawn for the weather: storms are clouds, and the
 * satellite has seen them. */

/** The globe as it is painted: how large the picture is, where the globe is in it, and who looks at it. */
export interface GlobeInPicture {
  width: number
  height: number
  cx: number
  cy: number
  /** Of the globe, in pixels. */
  radius: number
  eye: At
}

type Way = readonly [number, number, number]

/** The directions of a globe that somebody looks at, seen by them. */
function turner({ lat, lon }: At): (way: Way) => Way {
  const [s, c, sl, cl] = [Math.sin(lat * RAD), Math.cos(lat * RAD), Math.sin(lon * RAD), Math.cos(lon * RAD)]
  return ([x, y, z]) => { const out = x * cl + y * sl; return [y * cl - x * sl, z * c - out * s, z * s + out * c] }
}

/** How brightly a cloud glows from inside at a moment, from 0 to 1: a weak light, a stronger one right after it, and
 * then nothing for a good while. Each cloud has its own time, and a storm in which it strikes often has less of it.
 * `calm` is by how much longer all of them wait. */
export function flicker(nth: number, often: number, clock: number, calm = 1): number {
  const every = (4 + (1 - often) * 7 + hash2(nth, 3, 77) * 5) * calm, turn = clock / every + hash2(nth, 1, 77), beat = Math.floor(turn)
  const since = (turn - beat) * every - hash2(nth, beat, 78) * (every - LASTS)
  if (since < 0 || since > LASTS) return 0
  const light = (from: number, rise: number, fall: number) => since < from ? 0 : since < from + rise ? (since - from) / rise : Math.exp((from + rise - since) / fall)
  return Math.min(1, light(0, 0.08, 0.1) * 0.4 + light(0.22, 0.12, 0.3) * 0.9) * Math.min(1, (LASTS - since) / 0.3)
}
/** How long a cloud is lit, in seconds. */
const LASTS = 1.5
/** How much light there is over a thundercloud for whoever does not want anything to flicker. */
const STEADY = 0.4
/** Around the Earth there are hundreds of thunderclouds at any time. With more than these, each of them waits longer, so
 * that about two or three glow at once on the side one sees. */
const UNHURRIED = 40
/** How ragged the edge of the light is, and how many lumps it has from the middle to there. */
const RAGGED = 1.1
const LUMPS = 2.4

export interface ActiveStorm {
  nth: number
  x: number
  y: number
  reach: number
  much: number
}

/** Currently flashing thunderclouds on the visible hemisphere of the globe, sorted strongest first. */
export function activeLightning(
  { cx, cy, radius, eye }: GlobeInPicture,
  clouds: readonly Thunder[],
  clock: number | null,
  limit = 6,
): ActiveStorm[] {
  if (clouds.length === 0) return []
  const calm = Math.max(1, clouds.length / UNHURRIED)
  const seen = turner(eye)
  const struck: ActiveStorm[] = []
  for (let nth = 0; nth < clouds.length; nth += 1) {
    const { x, y, z, often } = clouds[nth]
    const much = clock === null ? STEADY : flicker(nth, often, clock, calm)
    if (much < 0.02) continue
    const [a, b, front] = seen([x, y, z])
    if (front < 0.05) continue
    struck.push({
      nth,
      much: much * Math.min(1, front * 3),
      x: cx + a * radius,
      y: cy - b * radius,
      reach: Math.max(6, radius * (0.046 + 0.032 * often)),
    })
  }
  if (struck.length > limit) struck.sort((a, b) => b.much - a.much)
  return struck.length > limit ? struck.slice(0, limit) : struck
}

/** Lightning as one sees it from space: nothing but clouds that light up from inside. It says for every pixel of the
 * picture how much light there is, from 0 to 1, and nothing at all while it is dark everywhere. */
export class Glimmer {
  private light = new Float32Array(0)
  get bytes(): number { return this.light.byteLength }
  rest(): void { this.light = new Float32Array(0) }

  /** `clock` stands still for whoever does not want anything to flicker. */
  cast({ width, height, cx, cy, radius, eye }: GlobeInPicture, clouds: readonly Thunder[], clock: number | null): Float32Array | null {
    const calm = Math.max(1, clouds.length / UNHURRIED)
    const seen = turner(eye), struck = clouds.flatMap(({ x, y, z, often }, nth) => {
      const much = clock === null ? STEADY : flicker(nth, often, clock, calm), [a, b, front] = seen([x, y, z])
      return much < 0.02 || front < 0.05 ? [] : [{ nth, much: much * Math.min(1, front * 3), x: cx + a * radius, y: cy - b * radius, reach: Math.max(6, radius * (0.046 + 0.032 * often)) }]
    })
    if (struck.length === 0) return null
    if (this.light.length !== width * height) this.light = new Float32Array(width * height)
    else this.light.fill(0)
    const { light } = this
    for (const { nth, much, x, y, reach } of struck) {
      for (let py = Math.max(0, Math.floor(y - reach)); py <= Math.min(height - 1, y + reach); py += 1) for (let px = Math.max(0, Math.floor(x - reach)); px <= Math.min(width - 1, x + reach); px += 1) {
        const [right, down] = [(px + 0.5 - x) / reach, (py + 0.5 - y) / reach], out = right ** 2 + down ** 2, n = py * width + px
        if (out >= 1) continue
        // A cloud is no disc: it lets through more here and less there.
        const near = 1 - out - out * RAGGED * noise2(right * LUMPS + nth * 7.3, down * LUMPS, 79)
        if (near > 0) light[n] = Math.max(light[n], much * near ** 1.5)
      }
    }
    return light
  }
}
