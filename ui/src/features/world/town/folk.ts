import type { Tile } from '../../../domain/world/route'
import { canStand, type Plot, type TownMap } from '../../../domain/world/town'
import { advance, lookAt, nearestStand, newWalker, sendTo, standAt, tileAt, type Heading, type Point, type Walker } from '../../../domain/world/walker'
import { PERSON, WALK_FRAMES, type Facing } from '../art/people'
import { sprite, stamp, type Sprite } from '../art/pixels'

/** The villagers: where they spend the day, when they stroll and how they react. */

export interface Folk {
  id: string
  walker: Walker
  /** Where they spend the day. */
  post: Tile
  /** Seconds until they stroll again. */
  rest: number
  /** Seconds until they would greet the same visitor again. */
  shy: number
  /** `held` waits for the learner; `arriving` is walking in for the first time. */
  mood: 'about' | 'held' | 'arriving'
}

const PACE = 27
const HURRY = 62
/** How far from their post they wander, in tiles. */
const ROAM = 4
/** How far a fully built house rises above its door, in tiles. */
const TALLEST = 7
/** How close somebody has to come to be noticed, in world pixels. */
export const NOTICE = 46

/** Somewhere to stand beside a building's door, or in front of the square's well.
 * They pick the side where no house further down the hill hides them. */
export function postFor(map: TownMap, plot: Plot): Tile {
  const [dx, dy] = plot.archetypeId === 'plaza' ? [-2, 3] : [2, 1]
  const sides = [dx, -dx].map(side => nearestStand(map, { x: plot.door.x + side, y: plot.door.y + dy })).filter(tile => tile !== null)
  const hidden = (tile: Tile) => map.plots.some(({ archetypeId, door }) => archetypeId !== 'plaza' && archetypeId !== 'garden'
    && Math.abs(tile.x - door.x) < 4 && door.y > tile.y && door.y - tile.y < TALLEST)
  return sides.find(tile => !hidden(tile)) ?? sides[0] ?? map.plaza
}

export function settledFolk(id: string, post: Tile, random: () => number): Folk {
  return { id, walker: newWalker(post, PACE), post, rest: 1.5 + random() * 5, shy: 0, mood: 'about' }
}

/** Somebody moving in: they walk up from the road to meet the learner first. */
export function arrivingFolk(map: TownMap, id: string, post: Tile, towards: Point): Folk {
  const folk: Folk = { id, walker: newWalker(map.arrival, HURRY, 'up'), post, rest: 0, shy: 0, mood: 'arriving' }
  const beside = nearestStand(map, { x: tileAt(towards).x + 1, y: tileAt(towards).y })
  if (!beside || !sendTo(map, folk.walker, beside)) sendTo(map, folk.walker, post)
  return folk
}

/** One moment of a villager's day. Returns true when they greet the visitor. */
export function live(map: TownMap, folk: Folk, visitor: Point, seconds: number, random: () => number, still = false): boolean {
  const { walker } = folk
  folk.shy = Math.max(0, folk.shy - seconds)
  const away = Math.hypot(visitor.x - walker.x, visitor.y - walker.y)
  const greet = () => {
    if (folk.shy > 0) return false
    folk.shy = 22
    return true
  }
  if (folk.mood === 'arriving') {
    if (advance(walker, seconds)) return false
    lookAt(walker, visitor)
    folk.mood = 'about'
    walker.pace = PACE
    folk.rest = 4
    return greet()
  }
  if (folk.mood === 'held' || away < NOTICE) {
    walker.route = []
    walker.walked = 0
    if (away > 1) lookAt(walker, visitor)
    folk.rest = Math.max(folk.rest, 1.5)
    return folk.mood !== 'held' && greet()
  }
  if (still || advance(walker, seconds)) return false
  folk.rest -= seconds
  if (folk.rest > 0) return false
  folk.rest = 2.5 + random() * 6
  const stroll = {
    x: folk.post.x + Math.round((random() - 0.5) * 2 * ROAM),
    // Stay in front of the building, where people can be seen.
    y: folk.post.y + Math.round(random() * 2.4 - 0.7),
  }
  if (canStand(map, stroll.x, stroll.y)) sendTo(map, walker, stroll)
  else walker.heading = random() > 0.5 ? 'down' : random() > 0.5 ? 'left' : 'right'
  return false
}

const POSES: readonly (readonly [Heading, Facing, boolean])[] = [['down', 'down', false], ['up', 'up', false], ['right', 'side', false], ['left', 'side', true]]
export const SHEET_ROW: Record<Heading, number> = { down: 0, up: 1, right: 2, left: 3 }

/** Every pose of one figure in a single picture: headings down, strides across. */
export function figureSheet(draw: (facing: Facing, frame: number) => Sprite): Sprite {
  const sheet = sprite(PERSON.width * WALK_FRAMES, PERSON.height * POSES.length)
  POSES.forEach(([, facing, flip], row) => {
    for (let frame = 0; frame < WALK_FRAMES; frame += 1) stamp(sheet, draw(facing, frame), frame * PERSON.width, row * PERSON.height, flip)
  })
  return sheet
}

export const homeOf = (folk: Folk): Point => standAt(folk.post)
