import type { Point } from '../../../domain/world/walker'
import { NOTHING_COVERED, type Covered } from '../covered'

/** What part of a village is on screen. Everything here is in world pixels; the
 * zoom is always a whole number of device pixels, so the art stays crisp. */
export interface Lens {
  zoom: number
  width: number
  height: number
}

interface Size { width: number; height: number }

/** Roughly how much of the village should show: a dozen tiles or so either way. */
const COMFORTABLE = { width: 208, height: 236 }

/** `closer` steps nearer than is comfortable for walking about. */
export function fitLens(device: Size, world: Size, closer = 0): Lens {
  const comfortable = Math.floor(Math.min(device.width / COMFORTABLE.width, device.height / COMFORTABLE.height))
  const covering = Math.max(Math.ceil(device.width / world.width), Math.ceil(device.height / world.height))
  const zoom = Math.max(1, comfortable, covering) + closer
  return { zoom, width: device.width / zoom, height: device.height / zoom }
}

/** The least of a room that has to be in view from one side to the other, in world pixels. */
const ACROSS = 168
/** A room is shown whole, with a little of the dark around it. On a narrow screen it comes closer
 * instead, and the view goes along with whoever walks about in it. */
export function fitRoom(device: Size, room: Size, closer = 0): Lens {
  const high = device.height / (room.height + 28)
  const zoom = Math.max(1, Math.floor(Math.min(device.width / (room.width + 8), high)), Math.floor(Math.min(device.width / ACROSS, high / 1.35))) + closer
  return { zoom, width: device.width / zoom, height: device.height / zoom }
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

/** A view that was moved by hand stays over the village, but for a strip past its edge that
 * shows where it ends. */
export function within(corner: Point, lens: Lens, world: Size): Point {
  const strip = 24
  return { x: clamp(corner.x, -strip, world.width - lens.width + strip), y: clamp(corner.y, -strip, world.height - lens.height + strip) }
}

/** Room to keep around whatever is being looked at: half a house and whoever stands
 * beside it to either side, and from the middle of one down past its doorstep. */
const ROOM: Point = { x: 96, y: 42 }
/** And around two people talking. They belong near the middle of the picture, even where
 * that shows what lies past the edge of the village. */
export const COMPANY: Point = { x: 96, y: 104 }

/** The top left corner that puts `target` in the middle of what is left uncovered.
 * The view stops at the edge of the village, and only goes past it when a panel would
 * otherwise hide what the learner is looking at, or for COMPANY. Everything is in world
 * pixels. */
export function aim(lens: Lens, world: Size, target: Point, covered: Covered = NOTHING_COVERED, around: Point = ROOM): Point {
  const past = around === COMPANY
  /** `middle` is where the target goes, as a share of what is uncovered. */
  const along = (at: number, wanted: number, size: number, view: number, from: number, to: number, middle = 0.5) => {
    // Where there is less, they still stand clear of its edges.
    const room = Math.min(wanted, (to - from) * 0.32)
    return clamp(
      at - from - (to - from) * middle,
      Math.min(0, past ? at - room - from : Math.max(at - room - from, 0 - from)),
      Math.max(size - view, past ? at + room - to : Math.min(at + room - to, size - to)),
    )
  }
  return {
    x: along(target.x, around.x, world.width, lens.width, covered.left, lens.width - covered.right),
    // What people say stands above them, so they stand a little lower.
    y: along(target.y, around.y, world.height, lens.height, 0, lens.height - covered.bottom, past ? 0.62 : 0.5),
  }
}

/** One stretch of ground in view: where it lies in the village, and which part of the
 * picture it shows. */
interface Stretch { start: number; length: number; at: number; flipped: boolean }

/** What of a picture `size` long shows between `from` and `from + length`, when it goes on
 * past either end as its own mirror image. */
export function reflected(from: number, length: number, size: number): Stretch[] {
  const stretches: Stretch[] = []
  for (let copy = Math.floor(from / size); copy * size < from + length; copy += 1) {
    const start = Math.max(from, copy * size)
    const end = Math.min(from + length, (copy + 1) * size)
    const flipped = copy % 2 !== 0
    stretches.push({ start, length: end - start, at: flipped ? (copy + 1) * size - end : start - copy * size, flipped })
  }
  return stretches
}

/** Ease towards a point: quick at first, settling softly, the same at any frame rate. */
export function glide(from: Point, to: Point, seconds: number, rate = 5.5): Point {
  const share = 1 - Math.exp(-seconds * rate)
  const near = Math.abs(to.x - from.x) < 0.02 && Math.abs(to.y - from.y) < 0.02
  return near ? to : { x: from.x + (to.x - from.x) * share, y: from.y + (to.y - from.y) * share }
}
