import type { BeetleKind, Part } from '../art/beetles'
import type { Plot } from '../art/garden'
import type { Bearing } from '../art/king'
import type { Ramp } from '../art/palette'
import type { Spot } from '../art/solid'
import type { Act } from './gardener'
import type { Specks } from './stage-specks'

/** Small scenes without a word, for after a night: what they are made of, and how anything in them gets from one moment to the next. Each
 * keeps its times in one place, for whoever moves in it and for whoever makes the noises. */

export type Noise = 'step' | 'thud' | 'pop' | 'splash' | 'whoosh' | 'munch'
/** Something that can be heard, so many seconds after the scene has begun. */
export interface Moment { at: number; kind: Noise }
export interface Place { x: number; y: number }

/** How a picture is drawn: the other way round, wider and higher than it is, and with its top leaning over by so many pixels. Nothing of it
 * is seen that is lower than `below`. */
export interface Shape { back?: boolean; below?: number; wide?: number; high?: number; leans?: number }
/** What of a beetle is drawn, and where its head is if it is not where it belongs. `below` is for its head alone. */
export interface Parts { back?: boolean; body?: boolean; head?: boolean | Place; below?: number }

/** Where a scene is played, in pixels of the picture, and what can be put there. Whatever is drawn is in the light of the hour. */
export interface Stage {
  readonly plot: Plot
  /** Where whoever goes along has their feet, and where the brambles begin. */
  readonly foot: number
  readonly right: number
  readonly specks: Specks
  /** Where something is that is told from the middle of his chest, in meters. */
  him: (at: Spot) => Place
  /** Where his water comes out, the middle of his head, and the right edge of him. */
  readonly spout: Place
  readonly head: Place
  readonly beside: number
  /** How large he is, where 1 is how large he is on a computer, and how far he has been pushed from where he stands. */
  readonly tall: number
  readonly moved: Place
  /** Draws a picture that is held at this place. */
  put: (name: string, make: () => Part, x: number, y: number, how?: Shape) => void
  /** A beetle by the middle of its shell on the ground, or only a part of it, with its head somewhere else if it says so. */
  beetle: (kind: BeetleKind, own: number, pose: Bearing, x: number, y: number, how?: Parts) => void
  /** Has it drawn while there is time for it. */
  ahead: (kind: BeetleKind, own: number, pose: Bearing) => void
  /** Where the middle of its head is. */
  neck: (kind: BeetleKind, pose: Bearing, x: number, y: number, back?: boolean) => Place
  fly: (seed: number, beats: number, x: number, y: number, right?: boolean, opens?: number) => void
  shade: (x: number, y: number, wide: number) => void
  /** A stem through these places, or whatever else can be bent and drawn out: light along its upper left side, and as thick as is said for
   * each part of its length. */
  stem: (places: readonly Place[], thick: number | ((share: number) => number), ramp?: Ramp) => void
  /** A stroke of light from one place to another, as when something is very fast. */
  streak: (from: Place, to: Place, thick: number, much: number) => void
  /** All of the brambles shake, or one row of them. */
  rustle: (much: number, row?: number) => void
  shake: (much: number) => void
}

/** What happens in one of them. Times are in seconds from its beginning. */
export interface Reel {
  him: (t: number) => Act
  /** Whom he looks at, and how far he has been pushed from where he stands, in pixels. */
  looks?: (t: number) => Place | null
  moved?: (t: number) => Place
  /** `passes` is whether this moment has just come. */
  step: (t: number, seconds: number, passes: (at: number) => boolean) => void
  /** What is on the lawn behind him, and what is before him. */
  behind: (t: number) => void
  before?: (t: number) => void
  /** Where it gets light first, and dark last. */
  looked: (t: number) => Place
}
export interface Cartoon {
  /** So long it takes until the light is out. */
  readonly seconds: number
  readonly moments: readonly Moment[]
  /** Where he stands, as a share of the width of the picture, if that is not where he always does. */
  readonly stands?: number
  play: (stage: Stage) => Reel
}

// --- From one moment to the next ---

export type Way = (t: number) => number
export const [even, soft, brakes, gathers]: readonly Way[] = [t => t, t => t * t * (3 - 2 * t), t => 1 - (1 - t) ** 3, t => t * t * t]
/** It goes too far, and comes back. */
export const beyond: Way = t => 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2
export type Key = readonly [at: number, value: number, way?: Way]
/** What something is at a time. Every key says how it is reached from the one before it. */
export function keyed(t: number, keys: readonly Key[]): number {
  const nth = keys.findIndex(([at]) => at > t)
  if (nth === 0) return keys[0][1]
  if (nth < 0) return keys[keys.length - 1][1]
  const [from, was] = keys[nth - 1], [to, will, way = soft] = keys[nth]
  return was + (will - was) * way((t - from) / (to - from))
}
/** So much of the way between two moments is behind us, from 0 to 1. */
export const along = (t: number, from: number, to: number): number => Math.max(0, Math.min(1, (t - from) / (to - from)))
/** It swings after something has happened, less and less. */
export const swings = (since: number, quick: number, holds: number): number => since < 0 ? 0 : Math.sin(since * quick) * Math.exp(-since * holds)
/** Up and down again, once. */
export const arc = (t: number): number => t <= 0 || t >= 1 ? 0 : Math.sin(t * Math.PI)
/** Places along a bow from one to another, which leaves the first one toward `by` and comes to the second one from there. */
export const bow = (from: Place, by: Place, to: Place, many: number): Place[] => Array.from({ length: many + 1 }, (_, nth) => {
  const t = nth / many, [a, b, c] = [(1 - t) ** 2, 2 * (1 - t) * t, t * t]
  return { x: a * from.x + b * by.x + c * to.x, y: a * from.y + b * by.y + c * to.y }
})
