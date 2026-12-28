import type { At } from '../../../domain/world/land'
import { findRoute } from '../../../domain/world/route'
import { GROUND, PH, PW, offPage, onPage, type Page } from './page'

/** What a tile costs somebody who walks wherever he likes, brambles or not. Skelly likes trails, and takes the boat only
 * where the way around would be longer. */
const COSTS: Record<number, number> = { [GROUND.trail]: 1, [GROUND.sand]: 1.4, [GROUND.land]: 1.4, [GROUND.sea]: 2.1 }

type Spot = { x: number; y: number }
/** Takes the corners off, as they are off the trails that are drawn. */
const rounded = (way: readonly Spot[]): Spot[] => way.map((spot, nth) => {
  const [before, after] = [way[nth - 1], way[nth + 1]]
  return before && after ? { x: (before.x + spot.x * 2 + after.x) / 4, y: (before.y + spot.y * 2 + after.y) / 4 } : spot
})

/** The way over a page of the map from one spot to another, or nothing where one of the two is not on it. */
export function trailOver({ at, ground }: Page, from: At, to: At): At[] | null {
  const ends = [onPage(at, from.lat, from.lon), onPage(at, to.lat, to.lon)]
  if (ends.some(({ x, y }) => x < 0 || y < 0 || x >= PW || y >= PH)) return null
  const [first, last] = ends.map(({ x, y }) => ({ x: Math.floor(x), y: Math.floor(y) }))
  const way = findRoute(PW, PH, first, last, (x, y) => COSTS[ground[y * PW + x]])
  if (!way) return null
  const spots = rounded(rounded([ends[0], ...way.slice(1, -1).map(({ x, y }) => ({ x: x + 0.5, y: y + 0.65 })), ends[1]]))
  return [from, ...spots.slice(1, -1).map(({ x, y }) => offPage(at, x, y)), to]
}
