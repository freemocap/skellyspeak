import type { Tile } from './route'
import type { Plot, TownMap } from './town'
import { nearestStand } from './walker'

/** How far a fully built house rises above its door, in tiles. */
const TALLEST = 7

/** Somewhere to stand beside a building's door, or in front of the square's well.
 * They pick the side where no house further down the hill hides them. */
export function postFor(map: TownMap, plot: Plot): Tile {
  if (plot.archetypeId === 'camp') return nearestStand(map, plot.door) ?? plot.door
  const [dx, dy] = plot.archetypeId === 'plaza' ? [-2, 3] : [2, 1]
  const sides = [dx, -dx].map(side => nearestStand(map, { x: plot.door.x + side, y: plot.door.y + dy })).filter(tile => tile !== null)
  const hidden = (tile: Tile) => map.plots.some(({ archetypeId, door }) => archetypeId !== 'plaza' && archetypeId !== 'garden' && archetypeId !== 'camp'
    && Math.abs(tile.x - door.x) < 4 && door.y > tile.y && door.y - tile.y < TALLEST)
  return sides.find(tile => !hidden(tile)) ?? sides[0] ?? map.plaza
}
