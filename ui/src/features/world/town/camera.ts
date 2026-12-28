import type { Point } from '../../../domain/world/walker'
import { NOTHING_COVERED, type Covered } from '../covered'

/** What part of a village is on screen. Everything here is in world pixels. */
export interface Lens {
  zoom: number
  width: number
  height: number
}

interface Size { width: number; height: number }

/** How near a view can come and how far it can go, in pixels of the screen to a pixel of the art. It passes
 * through everything in between, and rests on whole numbers, where the art is crisp. */
export interface Zooms { least: number; usual: number; most: number }

/** Roughly how much of the village should show: a dozen tiles or so either way. */
const COMFORTABLE = { width: 208, height: 236 }
/** How many steps closer than usual the view can come. */
const CLOSEST = 3
/** The least of a room that has to be in view from one side to the other, in world pixels. */
const ACROSS = 168
/** Any smaller, and a person is only a few dots: device pixels to one of the art, on a screen with one for each CSS pixel. */
const LEGIBLE = 0.85

/** How many pixels a view needs for each CSS pixel to look the same. */
const ENOUGH = 1.5
/** How many of the screen's pixels make one of the canvas at this closeness. A phone has nine to a CSS pixel, and all of the
 * art is in pixels that are much larger. So the canvas has fewer of them, and still a whole number to each one of the art. */
export function grainOf(zoom: number, ratio: number): number {
  const whole = Math.max(1, Math.round(zoom))
  return whole / Math.min(whole, Math.ceil(whole * ENOUGH / ratio))
}

export const lensAt = (device: Size, zoom: number): Lens => ({ zoom, width: device.width / zoom, height: device.height / zoom })

/** From the whole village at a glance to somebody's face. `ratio` is how many device pixels the screen has
 * for each CSS pixel. */
export function villageZooms(device: Size, world: Size, ratio = 1): Zooms {
  const usual = Math.max(1, Math.floor(Math.min(device.width / COMFORTABLE.width, device.height / COMFORTABLE.height)))
  const whole = Math.floor(Math.min(device.width / world.width, device.height / world.height))
  return { least: Math.min(usual, Math.max(1, Math.ceil(ratio * LEGIBLE), whole)), usual, most: usual + CLOSEST }
}

/** A room is shown whole, with a little of the dark around it. On a narrow screen it comes closer
 * instead, and the view goes along with whoever walks about in it. */
export function roomZooms(device: Size, room: Size): Zooms {
  const high = device.height / (room.height + 28)
  const whole = Math.max(1, Math.floor(Math.min(device.width / (room.width + 8), high)))
  const usual = Math.max(whole, Math.floor(Math.min(device.width / ACROSS, high / 1.35)))
  return { least: whole, usual, most: usual + CLOSEST }
}

const clamp = (value: number, least: number, most: number) => Math.max(least, Math.min(Math.max(least, most), value))

/** The corner that puts a room in the middle of what is left uncovered. Where it does not fit, it
 * follows whoever is being looked at, no farther than its own walls. */
export function aimRoom(lens: Lens, room: Size, target: Point, covered: Covered = NOTHING_COVERED): Point {
  const along = (at: number, size: number, from: number, to: number) => {
    const middle = (from + to) / 2
    return size <= to - from ? size / 2 - middle : clamp(at - middle, -from, size - to)
  }
  return { x: along(target.x, room.width, covered.left, lens.width - covered.right), y: along(target.y, room.height, 0, lens.height - covered.bottom) }
}

/** Where the middle of what nothing covers is, counted from the corner of the view. */
const middleOf = (lens: Lens, covered: Covered): Point => ({ x: (covered.left + lens.width - covered.right) / 2, y: (lens.height - covered.bottom) / 2 })

/** A view that was moved by hand. Any point of the village can be in the middle of it, and nothing past that. A `room`
 * stays in the middle itself wherever all of it is in view. */
export function within(corner: Point, lens: Lens, world: Size, covered: Covered = NOTHING_COVERED, room = false): Point {
  const middle = middleOf(lens, covered)
  const along = (at: number, from: number, size: number) => (room && size <= from * 2 ? size / 2 : clamp(at + from, 0, size)) - from
  return { x: along(corner.x, middle.x, world.width), y: along(corner.y, middle.y, world.height) }
}

/** The top left corner that puts `target` in the middle of what is left uncovered, wherever in the village that is.
 * Two people `talking` stand a little lower, because what they say stands above them. */
export function aim(lens: Lens, target: Point, covered: Covered = NOTHING_COVERED, talking = false): Point {
  const middle = middleOf(lens, covered)
  return { x: target.x - middle.x, y: target.y - middle.y * (talking ? 1.24 : 1) }
}

/** One stretch of ground in view: where it lies in the village, and which part of the
 * picture it shows. */
interface Stretch { start: number; length: number; at: number; flipped: boolean }

/** What of a picture `size` long shows between `from` and `from + length`. Past either end its last `band` goes on
 * as its own mirror image, back and forth: a road or a river runs on, and nothing from farther in turns up again. */
export function reflected(from: number, length: number, size: number, band = size): Stretch[] {
  const to = from + length
  const stretches: Stretch[] = []
  for (let copy = Math.ceil(-Math.min(0, from) / band) - 1; copy >= 0; copy -= 1) {
    const start = Math.max(from, -(copy + 1) * band)
    const end = Math.min(to, -copy * band)
    if (end > start) stretches.push(copy % 2 === 0 ? { start, length: end - start, at: -end - copy * band, flipped: true } : { start, length: end - start, at: start + (copy + 1) * band, flipped: false })
  }
  if (to > 0 && from < size) { const start = Math.max(0, from); stretches.push({ start, length: Math.min(to, size) - start, at: start, flipped: false }) }
  for (let copy = Math.max(0, Math.floor((from - size) / band)); size + copy * band < to; copy += 1) {
    const start = Math.max(from, size + copy * band)
    const end = Math.min(to, size + (copy + 1) * band)
    if (end > start) stretches.push(copy % 2 === 0 ? { start, length: end - start, at: 2 * size + copy * band - end, flipped: true } : { start, length: end - start, at: start - (copy + 1) * band, flipped: false })
  }
  return stretches
}

/** The same for waves, which go on with the other end of their picture, `shift` farther along: nobody notices where a
 * wave breaks off, but its mirror image would look like a kaleidoscope. */
export function repeated(from: number, length: number, size: number, shift = 0): Stretch[] {
  const stretches: Stretch[] = []
  for (let start = from; start < from + length;) {
    const at = (((start - shift) % size) + size) % size
    const run = Math.min(size - at, from + length - start)
    stretches.push({ start, length: run, at, flipped: false })
    start += run
  }
  return stretches
}

/** Ease towards a point: quick at first, settling softly, the same at any frame rate. */
export function glide(from: Point, to: Point, seconds: number, rate = 5.5): Point {
  const share = 1 - Math.exp(-seconds * rate)
  const near = Math.abs(to.x - from.x) < 0.02 && Math.abs(to.y - from.y) < 0.02
  return near ? to : { x: from.x + (to.x - from.x) * share, y: from.y + (to.y - from.y) * share }
}
