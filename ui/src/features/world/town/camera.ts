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

export function fitLens(device: Size, world: Size): Lens {
  const comfortable = Math.floor(Math.min(device.width / COMFORTABLE.width, device.height / COMFORTABLE.height))
  const covering = Math.max(Math.ceil(device.width / world.width), Math.ceil(device.height / world.height))
  const zoom = Math.max(1, comfortable, covering)
  return { zoom, width: device.width / zoom, height: device.height / zoom }
}

const clamp = (value: number, least: number, most: number) => Math.max(least, Math.min(Math.max(least, most), value))

/** Room to keep around whatever is being looked at: half a house to either side, and
 * from the middle of one down past its doorstep. */
const ROOM = { x: 72, y: 42 }

/** The top left corner that puts `target` in the middle of what is left uncovered.
 * The view stops at the edge of the village, and only goes past it when a panel
 * would otherwise hide what the learner is looking at. Everything is in world pixels. */
export function aim(lens: Lens, world: Size, target: Point, covered: Covered = NOTHING_COVERED): Point {
  const along = (at: number, room: number, size: number, view: number, from: number, to: number) => clamp(
    at - (from + to) / 2,
    Math.min(0, Math.max(at - room - from, 0 - from)),
    Math.max(size - view, Math.min(at + room - to, size - to)),
  )
  return {
    x: along(target.x, ROOM.x, world.width, lens.width, covered.left, lens.width - covered.right),
    y: along(target.y, ROOM.y, world.height, lens.height, 0, lens.height - covered.bottom),
  }
}

/** Ease towards a point: quick at first, settling softly, the same at any frame rate. */
export function glide(from: Point, to: Point, seconds: number, rate = 5.5): Point {
  const share = 1 - Math.exp(-seconds * rate)
  const near = Math.abs(to.x - from.x) < 0.02 && Math.abs(to.y - from.y) < 0.02
  return near ? to : { x: from.x + (to.x - from.x) * share, y: from.y + (to.y - from.y) * share }
}
