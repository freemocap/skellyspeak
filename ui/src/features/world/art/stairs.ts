import { hash2 } from '../../../domain/world/noise'
import { CLEAR, RAMPS, color, type Color } from './palette'
import { PERSON } from './people'
import { at, fromRows, line, outline, put, rect, sprite, stamp, type Sprite } from './pixels'

/** How hard talks are, as stairs with the little skeleton on them. He stands where the next message is written; a
 * flag marks where he belongs while a talk still begins easier. Every good answer lays some stones of the next
 * step, and when that is whole he hops onto it. */
export interface StairsPlan {
  /** How many steps there are. */
  count: number
  /** The highest one that stands, counted from 0, and how much of the next one is laid, from 0 to 1. */
  step: number
  laid: number
  /** Good answers that make a step: so many rows of stones. */
  enough: number
  /** The step he is on. */
  now: number
}

export const TREAD = 34
const [RISE, BASE, GROUND] = [10, 14, 3]
/** Room above the highest step for somebody who hops. */
const HEADROOM = PERSON.height + 9

export const sizeOf = (count: number): { width: number; height: number } => ({ width: count * TREAD + 4, height: HEADROOM + (count - 1) * RISE + BASE + GROUND })
/** Where his feet are on a step. Between two steps he is between two places. */
export const footing = (step: number, count: number): { x: number; y: number } =>
  ({ x: 2 + (step + 0.5) * TREAD, y: sizeOf(count).height - GROUND - BASE - step * RISE })

const [STONE, GRASS, NEW] = [RAMPS.stone, RAMPS.leaf, RAMPS.gold]
const GHOST: Color = color('8a7a6a', 120)
/** One of so many, the same every time for the same place. */
const pick = (x: number, y: number, seed: number, of: number): number => Math.floor(hash2(x, y, seed) * of)

/** Courses of stone, laid with their joints apart. */
function wall(to: Sprite, x: number, top: number, width: number, bottom: number, seed: number, ramp = STONE): void {
  for (let y = top; y < bottom; y += 1) {
    const course = Math.floor((bottom - 1 - y) / 5), row = (bottom - 1 - y) % 5
    for (let across = 0; across < width; across += 1) {
      const joint = (across + course * 5 + (pick(seed, course, 3, 3))) % 10
      const block = Math.floor((across + course * 5) / 10)
      const light = 3 + (pick(seed + block, course, 7, 5) === 0 ? 1 : 0)
      const tone = row === 0 || joint === 0 ? ramp[1] : row === 4 || joint === 1 ? ramp[Math.min(5, light + 1)] : joint === 9 || row === 1 ? ramp[2] : ramp[light]
      put(to, x + across, y, tone)
    }
  }
}

/** One step that stands: stone below, and grass on it where he can stand. */
function block(to: Sprite, nth: number, floor: number): void {
  const [x, top] = [2 + nth * TREAD, floor - BASE - nth * RISE]
  const own = sprite(to.width, to.height)
  wall(own, x, top + 2, TREAD, floor, 11 + nth)
  for (let across = 0; across < TREAD; across += 1) {
    const hangs = pick(across, nth, 5, 4) === 0 ? 2 : pick(across, nth, 6, 3) === 0 ? 1 : 0
    for (let y = 0; y < 3 + hangs; y += 1) put(own, x + across, top + y, GRASS[y === 0 ? 5 : y === 1 ? 4 : y === 2 ? 3 : 2])
    if (pick(across, nth, 9, 7) === 0) put(own, x + across, top - 1, GRASS[4])
  }
  // A few flowers, so that no two of them are the same.
  if (nth % 2 === 1) { const at = x + 5 + (pick(nth, 1, 2, 6)); put(own, at, top - 2, RAMPS.pink[4]); put(own, at, top - 1, GRASS[3]) }
  for (let y = top + 3; y < floor; y += 1) { put(own, x + TREAD - 1, y, STONE[1]); if (at(own, x + TREAD - 2, y) !== CLEAR) put(own, x + TREAD - 2, y, STONE[2]) }
  outline(own, RAMPS.black[0], STONE[0])
  stamp(to, own, 0, 0)
}

/** Dots where a step will stand. */
function ghost(to: Sprite, nth: number, floor: number): void {
  const [x, top] = [2 + nth * TREAD, floor - BASE - nth * RISE]
  for (let across = 0; across < TREAD; across += 1) if (across % 4 < 2) put(to, x + across, top, GHOST)
  for (let y = top; y < floor; y += 1) if ((y - top) % 4 < 2) { if (at(to, x + TREAD - 1, y) === CLEAR) put(to, x + TREAD - 1, y, GHOST); if (nth > 0 && y < top + RISE && at(to, x, y) === CLEAR) put(to, x, y, GHOST) }
}

/** The stones that good answers have laid already, row by row from the ground, bright because they are new. */
function laying(to: Sprite, nth: number, floor: number, laid: number, enough: number): void {
  const [x, full] = [2 + nth * TREAD, BASE + nth * RISE]
  const rows = Math.round(laid * enough)
  if (rows < 1) return
  const own = sprite(to.width, to.height)
  for (let row = 0; row < rows; row += 1) {
    const [from, until] = [floor - Math.round(full * (row + 1) / enough), floor - Math.round(full * row / enough)]
    const inset = 2
    const middle = x + inset + Math.round((TREAD - 2 * inset) * (row % 2 ? 0.62 : 0.4))
    for (let y = from; y < until; y += 1) for (let across = x + inset; across < x + TREAD - inset; across += 1) {
      const edge = y === until - 1 || across === middle
      put(own, across, y, edge ? NEW[1] : y === from ? NEW[4] : across === x + inset || across === middle + 1 ? NEW[4] : y === until - 2 || across === middle - 1 ? NEW[2] : NEW[3])
    }
  }
  outline(own, RAMPS.black[0], NEW[0])
  stamp(to, own, 0, 0)
}

/** Where the stones lie that were laid between two states of the stairs, with the line around them. */
export function newStones(before: StairsPlan, { laid, enough, count }: StairsPlan): { left: number; top: number; width: number; height: number } {
  const nth = before.step + 1, full = BASE + nth * RISE, floor = sizeOf(count).height - GROUND
  const [from, until] = [Math.round(before.laid * before.enough) / before.enough, Math.round(laid * enough) / enough]
  const [top, bottom] = [floor - Math.round(full * until), floor - Math.round(full * from)]
  return { left: nth * TREAD + 2, top: top - 1, width: TREAD, height: bottom - top + 1 }
}

function flag(to: Sprite, nth: number, floor: number): void {
  const [x, top] = [2 + nth * TREAD + TREAD - 8, floor - BASE - nth * RISE]
  const own = sprite(to.width, to.height)
  line(own, x, top, x, top - 17, RAMPS.wood[4])
  for (let y = 0; y < 7; y += 1) for (let across = 1; across <= 9 - Math.abs(y - 3) * 2; across += 1) put(own, x + across, top - 17 + y, RAMPS.red[y < 3 ? 4 : 3])
  outline(own, RAMPS.black[0], RAMPS.red[0])
  stamp(to, own, 0, 0)
}

/** The stairs without him: he is drawn on top of them, because he moves. */
export function stairs({ count, step, laid, enough, now }: StairsPlan): Sprite {
  const { width, height } = sizeOf(count)
  const art = sprite(width, height)
  const floor = height - GROUND
  for (let nth = count - 1; nth > step; nth -= 1) ghost(art, nth, floor)
  if (step + 1 < count) laying(art, step + 1, floor, laid, enough)
  for (let nth = step; nth >= 0; nth -= 1) block(art, nth, floor)
  if (now < step) flag(art, step, floor)
  // The ground they stand on.
  for (let x = 0; x < width; x += 1) { put(art, x, floor, RAMPS.meadow[2]); if (x % 5 < 3) put(art, x, floor + 1, RAMPS.meadow[1]) }
  return art
}

/** His head, small enough for a button. The star over his eye is a single red dot. */
const HEAD = fromRows([
  '.bbbbb.',
  'bllllbb',
  'blkrlkb',
  'bblllbb',
  '.bkbkb.',
], { b: RAMPS.teal[3], l: RAMPS.teal[5], k: RAMPS.black[0], r: RAMPS.red[3] })

export const GAUGE = { width: 27, height: 17 } as const
const BAR = 5
const FAINT: Color = color('8a7a6a', 170)

/** The same stairs, small enough to be a sign: a bar for each step that stands, the frame of one for each that does
 * not yet, what is laid of the next one, and where he is. */
export function gauge({ count, step, laid, now }: StairsPlan): Sprite {
  const art = sprite(count * BAR + 2, GAUGE.height)
  const floor = GAUGE.height - 1
  const tall = (nth: number) => 3 + nth * 2
  for (let nth = 0; nth < count; nth += 1) {
    const [x, height] = [1 + nth * BAR, tall(nth)]
    const top = floor - height
    if (nth <= step) {
      rect(art, x, top, BAR - 1, height, STONE[2])
      rect(art, x, top, 1, height, STONE[4])
      rect(art, x, top, BAR - 1, 1, GRASS[3])
      continue
    }
    rect(art, x, top, BAR - 1, 1, FAINT); rect(art, x, floor - 1, BAR - 1, 1, FAINT)
    rect(art, x, top + 1, 1, height - 2, FAINT); rect(art, x + BAR - 2, top + 1, 1, height - 2, FAINT)
    const done = nth === step + 1 ? Math.round(height * laid) : 0
    if (done > 0) { rect(art, x, floor - done, BAR - 1, done, NEW[3]); rect(art, x, floor - done, BAR - 1, 1, NEW[4]) }
  }
  stamp(art, HEAD, Math.min(now * BAR - 1, art.width - HEAD.width), floor - tall(now) - HEAD.height)
  return art
}
