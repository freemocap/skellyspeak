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

/** Something that rises behind a place, from the middle of its foot on: a mountain, or a castle. */
export interface Rising extends Point { tall: number }
/** So much shows of the ground before it, with whoever stands there, and of the sky over it. */
const BEFORE = { ground: 96, over: 14 }
/** So far away from it nobody looks up at it any more, and from here on less and less. */
const LEAVES = { from: 110, to: 260 }

/** Whoever stands before something that rises has it in view, all of it where there is room: so far up they look then. */
export function lookUp(target: Point, lens: Lens, high: Rising | null | undefined): Point {
  if (!high) return target
  const away = Math.hypot(target.x - high.x, target.y - high.y), near = 1 - Math.max(0, Math.min(1, (away - LEAVES.from) / (LEAVES.to - LEAVES.from)))
  const top = high.y - high.tall - BEFORE.over, up = Math.min(lens.height / 2 - BEFORE.ground / 2, target.y - lens.height / 2 - top)
  return { x: target.x, y: target.y - Math.max(0, up) * near * near * (3 - 2 * near) }
}

/** From the whole village at a glance to somebody's face. `ratio` is how many device pixels the screen has
 * for each CSS pixel. A view is never larger than the `land` around the village, and what rises there fits into it. */
export function villageZooms(device: Size, village: Size, land: Size, ratio = 1, high?: Rising | null): Zooms {
  const fills = Math.ceil(Math.max(device.width / land.width, device.height / land.height))
  const comfortable = Math.max(COMFORTABLE.height, high ? high.tall + BEFORE.ground + BEFORE.over : 0)
  const usual = Math.max(1, fills, Math.floor(Math.min(device.width / COMFORTABLE.width, device.height / comfortable)))
  const whole = Math.floor(Math.min(device.width / village.width, device.height / village.height))
  return { least: Math.min(usual, Math.max(1, fills, Math.ceil(ratio * LEGIBLE), whole)), usual, most: usual + CLOSEST }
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

/** A corner from where nothing is in view but the land that there is. */
export function onLand({ x, y }: Point, lens: Lens, land: { left: number; top: number } & Size): Point {
  return { x: clamp(x, land.left, land.left + land.width - lens.width), y: clamp(y, land.top, land.top + land.height - lens.height) }
}

/** What somebody sees of a village: the spot in the middle of the view, in its pixels, and how large each of those is, in
 * CSS pixels. */
export interface Sight extends Point { zoom: number }
/** The first that is to be seen of a village for whoever comes in and looks at `target`. */
export function firstSight(screen: Size, ratio: number, village: Size, land: { left: number; top: number } & Size, target: Point, high?: Rising | null): Sight {
  const { usual } = villageZooms(screen, village, land, ratio, high), lens = lensAt(screen, usual), { x, y } = onLand(aim(lens, lookUp(target, lens, high)), lens, land)
  return { x: x + lens.width / 2, y: y + lens.height / 2, zoom: usual / ratio }
}

/** Ease towards a point: quick at first, settling softly, the same at any frame rate. */
export function glide(from: Point, to: Point, seconds: number, rate = 5.5): Point {
  const share = 1 - Math.exp(-seconds * rate)
  const near = Math.abs(to.x - from.x) < 0.02 && Math.abs(to.y - from.y) < 0.02
  return near ? to : { x: from.x + (to.x - from.x) * share, y: from.y + (to.y - from.y) * share }
}
