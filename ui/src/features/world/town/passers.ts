import type { Tile } from '../../../domain/world/route'
import type { TownMap } from '../../../domain/world/town'
import { nearestStand, strideFrame, type Point } from '../../../domain/world/walker'
import type { HairCut, PersonLook, WorldPaint } from '../../../generated/contracts'
import { toCanvas } from '../art/canvas'
import { person } from '../art/people'
import { figureSheet, live, settledFolk, type Folk } from './folk'
import type { Figure } from './view'

/** Strangers on the square of a town: whoever is looked for there is among such people (`square/`). They stroll and stand about, have
 * nothing to say to the learner, and get in nobody's way. */
export interface Passers {
  step: (seconds: number, random: () => number, still: boolean, hidden: (tile: Tile) => boolean) => void
  figures: () => Figure[]
  /** Whether one of them walks where this can be seen. */
  walk: (seen: (at: Point) => boolean) => boolean
}

/** Where they spend their time, counted in tiles from the middle of the square. Whoever lives there stands at the other places. */
const POSTS = [[3, 1], [-4, 1], [1, 4], [5, -1], [-2, -2]] as const
/** Nobody is close enough to be greeted. */
const NOWHERE: Point = { x: -9999, y: -9999 }

const CUTS: readonly HairCut[] = ['long', 'short', 'curly', 'bun', 'short', 'braids', 'bob']
const TOPS: readonly WorldPaint[] = ['red', 'cobalt', 'leaf', 'gold', 'white', 'violet', 'pink', 'charcoal']

/** So many people nobody has met, who take after those of the town. */
function strangers(many: number, town: readonly PersonLook[], random: () => number): PersonLook[] {
  const one = <T,>(all: readonly T[]) => all[Math.floor(random() * all.length)]
  return Array.from({ length: many }, (_, nth) => {
    const cut = CUTS[(nth + Math.floor(random() * 2)) % CUTS.length], woman = cut !== 'short' && random() < 0.8
    return {
      skin: one(town).skin, hair: one(town).hair, cut, headwear: random() < 0.7 ? 'none' : one(['straw', 'cap']), top: TOPS[(nth * 3 + Math.floor(random() * 3)) % TOPS.length], bottom: one(['indigo', 'cream', 'charcoal', 'teal']),
      skirt: woman, apron: null, beard: !woman && random() < 0.4, glasses: random() < 0.3,
    }
  })
}

/** Has some of them come together on a square. `town` is how the people look who live there. */
export function gatherPassers(map: TownMap, town: readonly PersonLook[], random: () => number): Passers {
  const posts = POSTS.flatMap(([across, down]) => nearestStand(map, { x: map.plaza.x + across, y: map.plaza.y + down }, 2) ?? [])
  const folk: Folk[] = posts.map((post, nth) => settledFolk(`passer-${nth}`, post, random))
  const sheets = strangers(posts.length, town, random).map(look => toCanvas(figureSheet((facing, frame) => person(look, facing, frame))))
  return {
    step(seconds, random, still, hidden) { for (const entry of folk) live(map, entry, NOWHERE, seconds, random, still, hidden) },
    figures: () => folk.map(({ id, walker }, nth) => ({ id, x: walker.x, y: walker.y, heading: walker.heading, frame: strideFrame(walker), sheet: sheets[nth], lift: 0 })),
    walk: seen => folk.some(({ walker }) => walker.walked > 0 && seen(walker)),
  }
}
