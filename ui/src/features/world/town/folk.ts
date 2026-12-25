import type { Tile } from '../../../domain/world/route'
import { canStand, type TownMap } from '../../../domain/world/town'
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
/** Seconds until they would greet the same visitor again. */
export const AGAIN = 22
/** How close somebody has to come to be noticed, in world pixels. */
export const NOTICE = 46

export function settledFolk(id: string, post: Tile, random: () => number): Folk {
  return { id, walker: newWalker(post, PACE), post, rest: 1.5 + random() * 5, shy: 0, mood: 'about' }
}

/** Where those who come over stand, counted in tiles from the learner, whom nobody covers. */
const GATHERED = [[1, 0], [-1, 0], [2, 1], [-2, 1], [0, 2]] as const

/** Somebody the thorns have just let go of: before anything else they walk up to the learner,
 * each to a place of their own when they are the `nth` to do so. */
export function arrivingFolk(map: TownMap, id: string, post: Tile, towards: Point, nth = 0): Folk {
  const folk: Folk = { id, walker: newWalker(post, HURRY), post, rest: 0, shy: 0, mood: 'arriving' }
  const [across, down] = GATHERED[nth % GATHERED.length]
  const at = tileAt(towards)
  const beside = nearestStand(map, { x: at.x + across, y: at.y + down })
  if (!beside || !sendTo(map, folk.walker, beside)) sendTo(map, folk.walker, post)
  return folk
}

/** One moment of a villager's day. Returns true when they greet the visitor. `hidden` says where
 * something in front of them would cover them. */
export function live(map: TownMap, folk: Folk, visitor: Point, seconds: number, random: () => number, still = false, hidden: (tile: Tile) => boolean = () => false): boolean {
  const { walker } = folk
  folk.shy = Math.max(0, folk.shy - seconds)
  const away = Math.hypot(visitor.x - walker.x, visitor.y - walker.y)
  const greet = () => {
    if (folk.shy > 0) return false
    folk.shy = AGAIN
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
    // Somebody who is wanted first steps out to where they can be seen.
    if (folk.mood === 'held' && walker.route.length > 0 && advance(walker, seconds)) return false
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
  if (canStand(map, stroll.x, stroll.y) && !hidden(stroll)) sendTo(map, walker, stroll)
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
