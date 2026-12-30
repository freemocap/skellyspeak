import { CLEAR, mix, type Color } from '../art/palette'
import type { Sprite } from '../art/pixels'
import type { Stuff } from '../art/solid'

/** The light over the garden. Everything in it is painted as it looks by day, and put into the light of the hour before it is shown:
 * the ground first of all, and whoever moves on it less, so that they can always be told from it. */

type Three = readonly [number, number, number]
/** What a color turns into: so much of its red, green and blue, and so much more of each. */
export interface Light { by: Three; plus: Three }
/** The hours that the garden is painted for. What is between two of them is a little of both. */
export const HOURS = ['dusk', 'night', 'deep', 'dawn', 'day'] as const
export type Hour = (typeof HOURS)[number]
export const DAY = HOURS.indexOf('day') as number

export const GROUND: Readonly<Record<Hour, Light>> = {
  dusk: { by: [0.76, 0.56, 0.62], plus: [30, 10, 40] },
  night: { by: [0.32, 0.45, 0.6], plus: [6, 12, 44] },
  deep: { by: [0.2, 0.29, 0.44], plus: [6, 7, 36] },
  dawn: { by: [1.0, 0.8, 0.62], plus: [32, 14, 20] },
  day: { by: [1, 1, 1], plus: [0, 0, 0] },
}
export const FOLK: Readonly<Record<Hour, Light>> = {
  dusk: { by: [0.95, 0.82, 0.84], plus: [14, 4, 16] },
  night: { by: [0.74, 0.8, 0.94], plus: [4, 8, 24] },
  deep: { by: [0.62, 0.68, 0.86], plus: [6, 6, 26] },
  dawn: { by: [1.05, 0.92, 0.78], plus: [18, 8, 4] },
  day: { by: [1, 1, 1], plus: [0, 0, 0] },
}
/** How the ground looks in the light of a lamp. */
const WARM: Light = { by: [1.16, 0.8, 0.5], plus: [36, 16, 0] }

const between = (a: Three, b: Three, t: number): Three => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
const mixed = (a: Light, b: Light, t: number): Light => ({ by: between(a.by, b.by, t), plus: between(a.plus, b.plus, t) })
/** The light at an hour, counted along `HOURS`. */
export function lightAt(kinds: Readonly<Record<Hour, Light>>, hour: number): Light {
  const from = Math.max(0, Math.min(HOURS.length - 2, Math.floor(hour)))
  return mixed(kinds[HOURS[from]], kinds[HOURS[from + 1]], Math.max(0, Math.min(1, hour - from)))
}
/** What a color looks like in this light. */
export function lit(tone: Color, { by, plus }: Light): Color {
  if (tone >>> 24 === 0) return CLEAR
  const part = (shift: number, nth: number) => Math.max(0, Math.min(255, Math.round(((tone >>> shift) & 255) * by[nth] + plus[nth])))
  return ((tone & 0xff000000) | (part(16, 2) << 16) | (part(8, 1) << 8) | part(0, 0)) >>> 0
}
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5]
const NOTHING: ReadonlySet<Color> = new Set()
/** A whole picture in this light. What shines by itself keeps its colors. */
export function litSprite({ width, height, data }: Sprite, light: Light, shines = NOTHING): Sprite {
  const known = new Map<Color, Color>(), out = new Uint32Array(data.length)
  let [last, was]: [Color, Color] = [CLEAR, CLEAR]
  for (let n = 0; n < data.length; n += 1) {
    const tone = data[n]
    if (tone !== last) {
      last = tone
      const found = known.get(tone)
      if (found === undefined) { was = shines.has(tone) ? tone : lit(tone, light); known.set(tone, was) } else was = found
    }
    out[n] = was
  }
  return { width, height, data: out }
}
/** So much of a picture is gone, from 0 to 1, bit by bit. */
export const thinned = ({ width, height, data }: Sprite, gone: number): Sprite =>
  ({ width, height, data: data.map((tone, n) => BAYER[(Math.floor(n / width) & 3) * 4 + (n % width & 3)] / 16 < gone ? CLEAR : tone) })
/** The same picture the other way round. */
export const mirrored = ({ width, height, data }: Sprite): Sprite =>
  ({ width, height, data: data.map((_, n) => data[Math.floor(n / width) * width + width - 1 - n % width]) })
export const litStuffs = (stuffs: readonly (Stuff | null)[], light: Light, shines: ReadonlySet<number>): readonly (Stuff | null)[] =>
  stuffs.map(
    (stuff, nth) => stuff && !shines.has(nth)
      ? { ...stuff, tones: stuff.tones.map(tone => lit(tone, light)), line: mix(lit(stuff.line, light), stuff.line, 0.5) } : stuff
  )

/** Something that throws light on the ground around it, `much` from 0 to 1. */
export interface Lamp { x: number; y: number; reach: number; much: number }
/** The same, with lamps on it: the light goes down in steps, and is as flat as the ground is. */
export function litGround(raw: Sprite, light: Light, lamps: readonly Lamp[]): Sprite {
  const out = litSprite(raw, light), { width, height, data } = raw, steps = Array.from({ length: 9 }, (_, nth) => mixed(light, WARM, nth / 8))
  const best = new Uint8Array(lamps.length > 0 ? width * height : 0)
  for (const { x: cx, y: cy, reach, much } of lamps) {
    const [left, right] = [Math.max(0, Math.floor(cx - reach)), Math.min(width, cx + reach)]
    const [top, low] = [Math.max(0, Math.floor(cy - reach * 0.6)), Math.min(height, cy + reach * 0.6)]
    for (let y = top; y < low; y += 1) for (let x = left; x < right; x += 1) {
      const far = Math.hypot(x + 0.5 - cx, (y + 0.5 - cy) * 1.7) / reach
      if (far >= 1) continue
      const n = y * width + x, step = Math.floor((1 - far) ** 1.25 * 8 * much + BAYER[(y & 3) * 4 + (x & 3)] / 16)
      if (step <= best[n]) continue
      best[n] = step; out.data[n] = lit(data[n], steps[step])
    }
  }
  return out
}

/** The hour that goes on, and what everybody looks like in it. */
export interface Daylight {
  readonly hour: number
  /** The light on whoever moves, and a name for it, which changes a few times in a night. */
  readonly folk: Light
  readonly name: string
  /** Goes on toward an hour, by so much in a second at most. It says whether the light on everybody has changed. */
  toward: (goal: number, seconds: number, quick: number) => boolean
}
export function createDaylight(start: number): Daylight {
  let [hour, folk, name] = [start, lightAt(FOLK, start), '']
  const named = () => {
    const next = (Math.round(hour * 8) / 8).toFixed(2)
    if (next === name) return false
    name = next; folk = lightAt(FOLK, Number(name))
    return true
  }
  named()
  return {
    get hour() { return hour }, get folk() { return folk }, get name() { return name },
    toward(goal, seconds, quick) { hour += Math.sign(goal - hour) * Math.min(Math.abs(goal - hour), quick * seconds); return named() },
  }
}
