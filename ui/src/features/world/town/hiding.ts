import type { Tile } from '../../../domain/world/route'
import { standAt } from '../../../domain/world/walker'
import { PERSON } from '../art/people'
import type { Scenery } from './scenery'

/** How much of somebody has to be covered before they count as hidden. */
const MOST = 0.4

/** Where somebody would stand behind something in this village: a hedge, a tree, a house. Worked out
 * once for every tile that is asked about. */
export function hiding({ map, things }: Scenery): (tile: Tile) => boolean {
  const known = new Map<number, boolean>()
  const tall = things.filter(({ box }) => box.height > 14)
  const [wide, high] = [PERSON.width - 6, PERSON.height - 4]
  return ({ x, y }) => {
    const key = y * map.width + x
    const before = known.get(key)
    if (before !== undefined) return before
    const at = standAt({ x, y })
    const [left, top] = [at.x - wide / 2, at.y - high]
    const answer = tall.some(({ x: foot, y: ground, depth, box }) => {
      if (depth < at.y) return false
      const across = Math.min(left + wide, foot + box.left + box.width) - Math.max(left, foot + box.left)
      const down = Math.min(at.y, ground + box.top + box.height) - Math.max(top, ground + box.top)
      return across > 0 && down > 0 && across * down > MOST * wide * high
    })
    known.set(key, answer)
    return answer
  }
}
