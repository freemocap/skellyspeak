import { hash2 } from '../../../domain/world/noise'
import { plant } from './flora'
import { bunting } from './openings'
import { ACCENTS, RAMPS, type Ramp } from './palette'
import { disc, glaze, line, put, rect, shade, stamp, type Sprite } from './pixels'
import { lookout, mug, shelf, teapot, type RoomPlan } from './rooms'

/** What hangs on the wall of the café where that is high, as on a phone: shelves with all that is needed there, and between them a window
 * and pictures. Whatever is on them can be told apart from as far off as whoever stands at the counter. */

/** So high one row of it is, and so far down from the ceiling the first one begins, under the lamps. */
const [ROW, LAMPLIGHT] = [58, 30]
/** So much of the wall there is to see at either side of a shelf. */
const ASIDE = 13

/** Something that stands on a shelf: how much room it takes, and how it is drawn with its foot at `y`. */
interface Ware { wide: number; draw: (art: Sprite, x: number, y: number) => void }

const jar = (fill: Ramp): Ware => ({ wide: 11, draw(art, x, y) {
  rect(art, x, y - 13, 11, 13, ACCENTS.glassShine); rect(art, x + 1, y - 9, 9, 9, fill[3]); rect(art, x + 1, y - 9, 9, 1, fill[5]); rect(art, x + 8, y - 9, 2, 9, fill[2])
  rect(art, x, y - 15, 11, 3, RAMPS.wood[3]); rect(art, x, y - 15, 11, 1, RAMPS.wood[5]); rect(art, x + 1, y - 11, 1, 10, ACCENTS.white)
  for (const [dx, dy] of [[4, -6], [6, -4], [3, -3], [7, -7]]) put(art, x + dx, y + dy, fill[1])
} })
/** Cups in one another, the way they are stacked where many are needed. */
const cups = (clays: readonly Ramp[]): Ware => ({ wide: 11, draw(art, x, y) {
  clays.forEach((clay, nth) => {
    const low = y - nth * 4
    rect(art, x, low - 6, 9, 6, clay[4]); rect(art, x, low - 6, 9, 1, clay[5]); rect(art, x + 6, low - 5, 3, 5, clay[2]); rect(art, x + 1, low - 1, 7, 1, clay[1])
    rect(art, x + 9, low - 5, 2, 1, clay[3]); rect(art, x + 10, low - 5, 1, 3, clay[2]); rect(art, x + 9, low - 3, 1, 1, clay[2])
  })
} })
/** A plate on its edge, for everybody to see. */
const plate = (rim: Ramp): Ware => ({ wide: 17, draw(art, x, y) {
  disc(art, x + 8.5, y - 8, 8, 8, rim[1]); disc(art, x + 8, y - 8.5, 7.4, 7.4, rim[4]); disc(art, x + 8, y - 8.5, 5.4, 5.4, RAMPS.cream[5]); disc(art, x + 8, y - 8.5, 2.6, 2.6, rim[3])
  for (let nth = 0; nth < 8; nth += 1) put(art, Math.round(x + 8 + Math.cos(nth * Math.PI / 4) * 6.4), Math.round(y - 8.5 + Math.sin(nth * Math.PI / 4) * 6.4), RAMPS.cream[5])
} })
/** Coffee as it comes: a sack, tied up, with a bean on it. */
const sack: Ware = { wide: 16, draw(art, x, y) {
  for (let row = 0; row < 15; row += 1) {
    const slim = row < 3 ? 4 - row : row > 12 ? 1 : 0
    for (let at = slim; at < 15 - slim; at += 1) put(art, x + at, y - 15 + row, shade(RAMPS.thatch, 0.78 - at * 0.035 - ((at + row * 3) % 5 === 0 ? 0.16 : 0)))
  }
  rect(art, x + 4, y - 17, 7, 3, RAMPS.thatch[4]); rect(art, x + 4, y - 14, 7, 1, RAMPS.red[2])
  disc(art, x + 7, y - 6, 3, 3.6, RAMPS.wood[1]); disc(art, x + 6.4, y - 6.4, 2, 2.6, RAMPS.wood[3]); line(art, x + 7, y - 9, x + 7, y - 3, RAMPS.wood[1])
} }
const pots: Ware = { wide: 25, draw(art, x, y) { teapot(art, x + 2, y, RAMPS.teal) } }
const loaves: Ware = { wide: 28, draw(art, x, y) {
  rect(art, x, y - 5, 27, 5, RAMPS.wood[2]); rect(art, x, y - 5, 27, 1, RAMPS.wood[5]); for (let at = 2; at < 27; at += 4) rect(art, x + at, y - 4, 1, 3, RAMPS.wood[1])
  for (const [dx, tone] of [[5, 3], [13, 4], [21, 3]] as const) { disc(art, x + dx, y - 8, 4.4, 3.6, RAMPS.ochre[tone - 1]); disc(art, x + dx - 1, y - 9, 2.8, 2, RAMPS.ochre[tone + 1]); line(art, x + dx - 2, y - 10, x + dx, y - 7, RAMPS.ochre[1]) }
} }
/** Green that hangs down over the edge of a shelf. */
const ivy = (seed: number): Ware => ({ wide: 17, draw(art, x, y) {
  rect(art, x + 3, y - 8, 11, 8, RAMPS.clay[3]); rect(art, x + 2, y - 9, 13, 2, RAMPS.clay[4]); rect(art, x + 11, y - 7, 3, 7, RAMPS.clay[2])
  const bush = plant('bush', seed, 0.5)
  stamp(art, bush, x + 8 - (bush.width >> 1), y - 6 - bush.height + 3)
  for (const [dx, long] of [[1, 15], [5, 9], [12, 19], [15, 11]]) for (let down = 0; down < long; down += 1) {
    const at = x + dx + Math.round(Math.sin(down * 0.5 + dx) * 1.2), row = y - 8 + down
    put(art, at, row, RAMPS.leaf[2])
    if (down % 3 === 0) { put(art, at - 1, row, RAMPS.leaf[4]); put(art, at + 1, row + 1, RAMPS.leaf[3]) }
  }
} })
const mugs = (one: Ramp, other: Ramp): Ware => ({ wide: 22, draw(art, x, y) { mug(art, x, y, one); mug(art, x + 11, y, other) } })

/** A long shelf with as much on it as there is room for, everything a little apart from the next. */
function board(art: Sprite, foot: number, { seed }: RoomPlan, nth: number, accent: Ramp, second: Ramp, wood: Ramp): void {
  const wares = [
    ivy(seed + nth), cups([RAMPS.white, RAMPS.white, accent]), jar(RAMPS.wood), jar(RAMPS.orange), plate(second), sack, mugs(RAMPS.cream, accent), jar(RAMPS.leaf), pots, plate(accent),
    cups([RAMPS.cream, second]), loaves, jar(RAMPS.red), ivy(seed + nth + 5), sack, mugs(second, RAMPS.white),
  ]
  const [left, right] = [ASIDE, art.width - ASIDE], y = foot - 6
  shelf(art, left, y, right - left, wood)
  const from = Math.floor(hash2(nth, seed, 3) * wares.length), all: Ware[] = []
  let room = right - left - 8
  for (let step = 0; step < wares.length * 3; step += 1) { const ware = wares[(from + step) % wares.length]; if (ware.wide + 4 > room) break; all.push(ware); room -= ware.wide + 4 }
  let x = left + 4 + Math.round(room / (all.length + 1) / 2)
  for (const ware of all) { ware.draw(art, Math.round(x), y); x += ware.wide + 4 + room / all.length }
}

/** A picture in its frame, of the country around here. */
function framed(art: Sprite, x: number, y: number, width: number, height: number, tones: Ramp, land: Ramp, seed: number): void {
  for (let row = 0; row < height + 5; row += 1) glaze(art, x + width + 2, y + row, ACCENTS.shadow)
  for (let at = 0; at < width + 5; at += 1) glaze(art, x - 1 + at, y + height + 2, ACCENTS.shadow)
  rect(art, x - 2, y - 2, width + 4, height + 4, RAMPS.gold[2]); rect(art, x - 2, y - 2, width + 4, 1, RAMPS.gold[4]); rect(art, x - 2, y - 2, 1, height + 4, RAMPS.gold[4]); rect(art, x, y, width, height, tones[4])
  disc(art, x + width * (0.3 + hash2(seed, 1) * 0.4), y + height * 0.32, 2.6, 2.6, RAMPS.cream[5])
  for (let at = 0; at < width; at += 1) for (const [share, tone] of [[0.52, 2], [0.72, 4]] as const) {
    const top = Math.round(height * share + Math.sin(at / width * 5 + seed + tone) * height * 0.09)
    rect(art, x + at, y + top, 1, height - top, land[tone])
  }
}

/** The clock over the counter. It shows no hour that anybody would have to believe. */
function clock(art: Sprite, x: number, y: number, wood: Ramp): void {
  disc(art, x + 1, y + 1, 12, 12, ACCENTS.deepShadow); disc(art, x, y, 12, 12, wood[1]); disc(art, x - 0.5, y - 0.5, 11, 11, wood[4]); disc(art, x, y, 8.6, 8.6, RAMPS.cream[5])
  for (let hour = 0; hour < 12; hour += 1) put(art, Math.round(x + Math.sin(hour * Math.PI / 6) * 7), Math.round(y - Math.cos(hour * Math.PI / 6) * 7), hour % 3 ? RAMPS.cream[2] : RAMPS.black[1])
  line(art, x, y, x - 4, y - 3, RAMPS.black[1]); line(art, x, y, x + 2, y - 6, RAMPS.black[1]); put(art, x, y, RAMPS.red[3])
}

/** A window in the middle, and what one likes to look at on both sides of it. */
function between(art: Sprite, foot: number, plan: RoomPlan, accent: Ramp, wood: Ramp): void {
  const { seed } = plan, middle = art.width >> 1, top = foot - 48, land = RAMPS[plan.look.grass === 'sand' ? 'dry' : plan.look.grass]
  lookout(art, middle - 23, top + 3, 46, 38, plan, accent)
  clock(art, middle + 52, top + 19, wood)
  framed(art, middle - 63, top + 6, 22, 16, RAMPS.sky, land, seed)
  framed(art, middle - 57, top + 31, 16, 11, RAMPS.rose, RAMPS.dirt, seed + 1)
  // Where it is wider there are more of them.
  if (middle > 104) { framed(art, middle - 92, top + 12, 16, 22, RAMPS.mint, land, seed + 2); framed(art, middle + 76, top + 8, 20, 15, RAMPS.ochre, RAMPS.water, seed + 3) }
}

/** Fills the wall from under the lamps down to `low`, as far as there is room. */
export function dressed(art: Sprite, low: number, plan: RoomPlan): void {
  const { look } = plan, [accent, second, wood] = [RAMPS[look.accents[0]], RAMPS[look.accents[look.accents.length - 1]], RAMPS[look.frame]]
  const rows = Math.floor((low - LAMPLIGHT) / ROW), left = low - LAMPLIGHT - rows * ROW
  for (let nth = 0; nth < rows; nth += 1) {
    const foot = Math.round(low - nth * (ROW + left / Math.max(1, rows)))
    if (nth % 2 === 0) board(art, foot, plan, nth, accent, second, wood); else between(art, foot, plan, accent, wood)
  }
  // Where a row more would not fit, a string of little flags does.
  bunting(art, 0, LAMPLIGHT - 14, art.width, [accent, RAMPS.gold, second])
}
