import type { Kind } from '../../../domain/world/land'
import { hash2, noise2 } from '../../../domain/world/noise'
import { plant } from '../art/flora'
import { RAMPS, type Ramp } from '../art/palette'
import type { Sprite } from '../art/pixels'
import { mountainSprite, type Peak } from '../art/relief'
import { TURF } from '../art/turf'
import { T } from './page'

/** What stands on the land of the map, tile by tile: mountains, and what grows. A page of the map and its finer leaves
 * draw it at different sizes, so both ask here what there is. Nothing in here needs a browser. */

export type PlantKey = 'pine' | 'palm' | 'oak' | 'birch' | 'olive' | 'agave' | 'banana' | 'cactus' | 'snowy'
export interface Kit { art: Sprite; ax: number; ay: number }

const SIZE: Partial<Record<PlantKey, number>> = { cactus: 0.5 }
const grown = new Map<PlantKey, Kit[]>()
/** Four of a kind, drawn when somebody first needs them. */
export function plantsOf(key: PlantKey): Kit[] {
  const known = grown.get(key)
  if (known) return known
  const kind = key === 'snowy' ? 'pine' : key
  const made = [0, 1, 2, 3].map((nth): Kit => { const art = plant(kind, 40 + nth * 17 + kind.length, SIZE[key] ?? 0.55, key === 'snowy'); return { art, ax: art.width >> 1, ay: art.height - 2 } })
  grown.set(key, made)
  return made
}

export const WOODS: Record<Kind, { list: readonly PlantKey[]; grove: number; open: number }> = {
  jungle: { list: ['palm', 'oak', 'banana', 'oak'], grove: 0.4, open: 0.13 },
  temperate: { list: ['oak', 'oak', 'birch', 'pine'], grove: 0.34, open: 0.08 },
  taiga: { list: ['pine', 'pine', 'pine', 'birch'], grove: 0.42, open: 0.2 },
  savanna: { list: ['olive', 'oak'], grove: 0.14, open: 0.04 },
  steppe: { list: ['birch'], grove: 0.04, open: 0.008 },
  desert: { list: ['palm'], grove: 0.03, open: 0.008 },
  tundra: { list: ['pine'], grove: 0.04, open: 0.004 },
  rock: { list: ['pine'], grove: 0.16, open: 0.05 },
  snowcap: { list: ['snowy'], grove: 0.1, open: 0.03 },
  ice: { list: ['snowy'], grove: 0, open: 0 },
}
/** Which trees there are, on this side of the ocean or on that. */
export const treesIn = (kind: Kind, west: boolean): readonly PlantKey[] =>
  west && kind === 'desert' ? ['cactus', 'cactus', 'agave'] : west && kind === 'savanna' ? [...WOODS.savanna.list, 'agave'] : WOODS[kind].list
/** Whether a page lies in the Americas. */
export const isWest = (lon: number): boolean => lon > -170 && lon < -30
/** How much of a wood there is on a tile, counted over the whole band: above 0.55 it is one. */
export const groveAt = (X: number, Y: number): number => noise2(X / 6, Y / 6, 60)

/** The foot of whatever stands on a tile, in pixels of the page. No two of them stand in line. */
export const footOf = (x: number, y: number, X: number, Y: number): { x: number; y: number } => ({ x: (x + 0.5) * T + (hash2(X, Y, 51) - 0.5) * 9, y: (y + 1) * T + (hash2(X, Y, 52) - 0.5) * 7 })

/** From how high on land is a mountain, and from how high on one that keeps its snow. */
const [HIGH, SNOWY] = [0.46, 0.7]
/** On how much of the high land the summits stand. The rest is what lies between them. */
const SUMMITS = 0.24
const COLD: ReadonlySet<Kind> = new Set(['ice', 'snowcap', 'tundra', 'taiga'])
/** The mountain of a tile, in pixels of the page, or none. */
export function mountainOn(kind: Kind, up: number, x: number, y: number, X: number, Y: number): Peak | null {
  if (up <= HIGH || hash2(X, Y, 61) >= SUMMITS) return null
  const foot = footOf(x, y, X, Y), tall = Math.min(1, (up - HIGH) / 0.42), lot = hash2(X, Y, 53)
  const snow = kind === 'snowcap' || kind === 'ice' ? 0.12 : up > SNOWY || COLD.has(kind) ? 0.62 - tall * 0.2 : 1
  return { x: foot.x, y: foot.y, reach: 15 + tall * 5 + lot * 5, high: 15 + tall * 12 + lot * 6, seed: 1 + Math.floor(hash2(X, Y, 54) * 997), snow, rock: rockIn(kind), grass: TURF[kind] }
}
const hills = new Map<string, Kit>()
/** How it looks on a page, where there is room for its shape and not for every ridge. A few of a kind will do. */
export function hillOf({ reach, high, seed, snow, rock, grass }: Peak): Kit {
  const one = { wide: Math.round(reach / 4) * 8, high: Math.round(high / 7) * 7, seed: 3 + seed % 5 * 13, snow: Math.round(snow * 5) / 5, rock, grass }
  const key = [one.wide, one.high, one.seed, one.snow, rock[3], grass[3]].join(' '), known = hills.get(key)
  if (known) return known
  const made = mountainSprite(one)
  hills.set(key, made)
  return made
}
/** What the rock is colored in there. */
const rockIn = (kind: Kind): Ramp => kind === 'desert' || kind === 'savanna' ? RAMPS.limestone : kind === 'steppe' ? RAMPS.shingle : RAMPS.stone
