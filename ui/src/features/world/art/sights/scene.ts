import { kmTo, type At } from '../../../../domain/world/land'
import type { Ground } from '../../../../domain/world/town'
import type { CityLook } from '../cityscape'
import { plant, type PlantKind } from '../flora'
import { rock } from '../furniture'
import type { Ramp } from '../palette'
import type { Sprite } from '../pixels'
import { UP } from '../relief'
import type { Drawn } from './heap'

/** What there is to see at a place that is no village, built out of many things that stand on real ground: somebody can
 * look around the mountain, the trees at its foot move in the wind, and so does the water of the lake. */

/** Where it is, and what grows and is built there. */
export interface Where {
  land: string
  /** It is warm there all year. */
  warm: boolean
  snowy: boolean
  look: CityLook
  trees: readonly PlantKind[]
  seed: number
  at: At
}
/** Little rain falls there. */
export const dry = ({ land }: Where): boolean => land === 'desert' || land === 'savanna' || land === 'steppe'
/** Of things that belong to spots on the globe, the one whose spot is the nearest: there are no borders between them. */
export function nearestOf<T>(all: readonly (readonly [T, readonly [lat: number, lon: number]])[], { at }: Where): T {
  let [best, least] = [all[0][0], Infinity]
  for (const [thing, [lat, lon]] of all) { const far = kmTo(at, { lat, lon }); if (far < least) [best, least] = [thing, far] }
  return best
}

/** One of the things that a sight is made of. */
export interface Piece {
  key: string
  /** Where it stands, in pixels: to the right of the middle, and back from the front edge. */
  x: number
  back: number
  /** How high the ground is that it stands on. */
  up?: number
  /** What is large stands behind everything that is nearer than this, however far to the front it reaches. */
  behind?: number
  /** One picture, or as many as it moves in. */
  draw: () => Drawn | readonly Drawn[]
  sway?: number
  shade?: number
  /** Radius of its light after dark, and how high above its foot that is. */
  light?: number
  rise?: number
  bobbing?: boolean
  /** Where smoke or steam comes out of it, from its foot. */
  smoke?: { x: number; y: number }
}

export interface Scene {
  /** The ground it takes, in tiles: from left to right, and from the clearing back. */
  wide: number
  deep: number
  /** It lies in the sea. */
  sea?: boolean
  /** Land of its own, by tiles to the right of its middle and back from its front edge. */
  ground?: (right: number, back: number) => Ground | null
  pieces: Piece[]
}

/** Numbers between 0 and 1 that are always the same ones for a place. */
export const rolls = (seed: number) => (nth: number): number => { let n = Math.imul(seed ^ Math.imul(nth + 1, 0x9e37_79b1), 0x85eb_ca6b); n = Math.imul(n ^ n >>> 13, 0xc2b2_ae35); return ((n ^ n >>> 16) >>> 0) / 2 ** 32 }

/** So far apart the rows of a height are drawn, for whatever stands on it. */
export const lifted = (up: number): number => Math.round(up * UP)

export const drawn = (art: Sprite, ax = art.width >> 1, ay = art.height - 2): Drawn => ({ art, ax, ay })

export const tree = ({ trees, seed, snowy }: Where, nth: number, x: number, back: number, size = 1, { kind = trees[nth % trees.length], up = 0 }: { kind?: PlantKind; up?: number } = {}): Piece => ({
  key: `tree-${nth}`, x, back, up, sway: kind === 'cactus' || kind === 'agave' || kind === 'bush' ? 0 : 1, shade: up > 0 ? 0 : Math.round(26 * size),
  draw: () => drawn(plant(kind, seed + nth * 17, size, snowy)),
})

export const boulder = (nth: number, x: number, back: number, ramp: Ramp, up = 0): Piece => ({ key: `rock-${nth}`, x, back, up, shade: up > 0 ? 0 : 16, draw: () => { const { art, anchor } = rock(nth % 7, ramp); return { art, ax: anchor.x, ay: anchor.y } } })
