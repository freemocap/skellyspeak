import { hash2 } from '../../../domain/world/noise'
import { dressed } from './cafe-wall'
import { lantern } from './openings'
import { RAMPS, color } from './palette'
import { crop, glaze, rect, sprite, stamp, type Sprite } from './pixels'
import { ROOM, room, type RoomArt, type RoomPlan } from './rooms'
import { wall } from './walls'

/** The café as whoever works there sees it: the room of the talks, as wide and as high as the screen is. */

/** What the walls and the counter go on with at either side, beyond the room itself, and what of that room is a corner. */
const [STRIP, CORNER] = [38, 6]
/** So far apart the lamps hang, and so far down those of the talks do, which make room for them. */
const [LAMPS, LOW] = [74, 17]
/** So far up over the counter there are heads, and what they say over those. Nothing hangs where that would cover it. */
const TALKS = 128

/** Goes on to both sides with the same wall and the same counter. */
function wider(art: Sprite, width: number): Sprite {
  if (width <= art.width) return crop(art, (art.width - width) >> 1, 0, width, art.height)
  const whole = sprite(width, art.height), middle = crop(art, CORNER, 0, art.width - 2 * CORNER, art.height), left = (width - middle.width) >> 1
  const [before, after] = [crop(middle, 0, 0, STRIP, art.height), crop(middle, middle.width - STRIP, 0, STRIP, art.height)]
  for (let x = left - STRIP; x > -STRIP; x -= STRIP) stamp(whole, before, x, 0)
  for (let x = left + middle.width; x < width; x += STRIP) stamp(whole, after, x, 0)
  stamp(whole, middle, left, 0)
  return whole
}

/** `height` is all of it, down to the edge of the counter. */
export function cafeRoom(width: number, height: number, plan: RoomPlan): RoomArt {
  const { back, front } = room('cafe', plan), { look, seed } = plan
  const art = { back: sprite(width, height), front: wider(front, width) }
  // Under the ceiling of the talks begins the wall of this one, which goes up as far as there is room.
  const above = height - ROOM.height + LOW + 1, wood = RAMPS[look.frame]
  if (above > 0) {
    // Its own edges and its foot stay outside of the picture.
    const whole = sprite(width + 40, above + 30)
    wall(whole, 0, 0, whole.width, whole.height, look.wall === 'lattice' ? 'stucco' : look.wall, RAMPS[look.paints[0]], wood, seed, 0)
    stamp(art.back, crop(whole, 20, 0, width, above), 0, 0)
    dressed(art.back, height - TALKS, plan)
  }
  const lower = wider(back, width), cut = above > 0 ? LOW : 0
  stamp(art.back, crop(lower, 0, cut, width, ROOM.height - cut), 0, height - ROOM.height + cut)
  rect(art.back, 0, 0, width, 5, wood[2]); rect(art.back, 0, 0, width, 1, wood[4]); rect(art.back, 0, 4, width, 1, wood[0])
  for (let y = 0; y < 8; y += 1) for (let x = 0; x < width; x += 1) glaze(art.back, x, 5 + y, color('1b1230', Math.round(84 - y * 10)))
  const lamps = Math.max(1, Math.round(width / LAMPS))
  for (let nth = 0; nth < lamps && above > 14; nth += 1) {
    const x = Math.round((nth + 0.5) * width / lamps), long = Math.min(above - 12, 7 + Math.round(hash2(nth, seed) * 8))
    rect(art.back, x + 2, 5, 1, long, RAMPS.black[1])
    lantern(art.back, sprite(width, height), x, 5 + long, RAMPS[look.accents[look.accents.length - 1]])
  }
  return art
}
