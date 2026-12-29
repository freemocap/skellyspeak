import type { At } from '../../../domain/world/land'
import { color, type Color } from '../art/palette'
import type { PixelSheet, Spot } from './network-pixels'
import { EDGE, LIT } from './network-ways'

/** What stands at the towns of SkellyNet: how far a hub has got, the town to aim at, and the light when a line arrives. */

const GOLD = color('ffcc4a'), RING = color('ffeea2'), TEAL = color('8af0dc'), AIM = color('ffd24e'), GLOW = color('ffdd6e', 225)
const DISC = color('2b1a2e', 150), EMPTY = color('5a3d58')
const STEPS = [1, 2, 3, 4]

/** What the map knows about a place: where it is, the picture of its houses, and how much of that is there, from 0 to 1.
 * Without one it is a light, which reaches `light` pixels of the screen from its middle. `sign` is how much there is of
 * either: none where the village itself is to be seen. */
export interface Placed { at: At & { capital?: boolean }; houses: HTMLCanvasElement | null; picture: number; sign?: number; light?: number }
/** The room that something takes, in pixels. */
export interface Box { left: number; right: number; top: number; foot: number }

/** So far down from where a town stands its picture goes, and so much higher it is with the star of a capital. */
const UNDER = 8, STAR = 10

const boxes = new WeakMap<HTMLCanvasElement, Box>()
/** The part of a picture that there is something on. Over low houses there is a lot of room. */
function drawnOn(art: HTMLCanvasElement): Box {
  const known = boxes.get(art)
  if (known) return known
  // Test environments have no pixels; there it is as large as its picture.
  const { width, height } = art, data = width > 0 && height > 0 ? art.getContext('2d', { willReadFrequently: true })?.getImageData(0, 0, width, height)?.data : undefined
  const box: Box = data ? { left: width, right: 0, top: height, foot: 0 } : { left: 0, right: width, top: 0, foot: height }
  if (data) for (let at = 3; at < data.length; at += 4) {
    if (data[at] === 0) continue
    const nth = at >> 2, x = nth % width, y = Math.floor(nth / width)
    box.left = Math.min(box.left, x)
    box.right = Math.max(box.right, x + 1)
    box.top = Math.min(box.top, y)
    box.foot = Math.max(box.foot, y + 1)
  }
  boxes.set(art, box)
  return box
}
/** Where the houses of a town are that stands at a spot, once there is a picture of them. */
export function housesAt({ x, y }: Spot, placed: Placed | null | undefined): Box | null {
  if (!placed?.houses || placed.picture < 0.5) return null
  const { width, height } = placed.houses, { left, right, top, foot } = drawnOn(placed.houses), [west, north] = [x - (width >> 1), y + UNDER - height]
  return { left: west + left, right: west + right, top: north + (placed.at.capital ? Math.min(top, -STAR) : top), foot: north + foot }
}

/** The plate under a hub that has no picture yet: where its middle is, how far it goes, and whose it is. */
export interface Plate extends Spot { radius: number; rank: number; chosen: boolean }
/** A disc without the points that one gets above and below from counting whole pixels. */
function round(sheet: PixelSheet, { x, y }: Spot, radius: number, tone: Color): void {
  for (let row = -radius; row <= radius; row += 1) sheet.row(x, y + row, Math.floor(Math.sqrt(radius * (radius + 0.8) - row * row)), tone)
}
/** What makes a hub out of a town, from the whole globe down to its houses. Plates that touch are one, with one line around
 * them: from space all the towns of a net that lie close together are one golden shape. */
export function drawPlates(sheet: PixelSheet, plates: readonly Plate[]): void {
  const lying = [...plates].sort((one, other) => Number(one.chosen) - Number(other.chosen))
  for (const plate of lying) round(sheet, plate, plate.radius + 1, EDGE)
  for (const plate of lying) round(sheet, plate, plate.radius, plate.chosen ? LIT : plate.rank === 4 ? TEAL : GOLD)
  for (const plate of lying) round(sheet, plate, plate.radius - 1, DISC)
  for (const { x, y, radius, chosen } of lying) if (chosen) sheet.ring(x, y, radius + 3, RING, 2)
}

/** What rank a hub has: four steps, of which so many are lit, as on its card. They end at `foot`. */
export function drawSteps(sheet: PixelSheet, { x, y: foot }: Spot, wide: number, rank: number): void {
  const size = Math.min(3, wide + 1), across = STEPS.length * (size + 1) - 1, left = Math.floor(x - across / 2), top = Math.floor(foot) - size
  sheet.box(left - 1, top - 1, across + 2, size + 2, EDGE)
  for (const step of STEPS) sheet.box(left + (step - 1) * (size + 1), top, size, size, step > rank ? EMPTY : rank === 4 ? TEAL : GOLD)
}

/** Four corners around a town: this is the one to get to. `near` is how much closer they are at the moment. */
export function drawAim(sheet: PixelSheet, { x, y }: Spot, houses: Box | null, wide: number, near: number): void {
  const out = 7 + wide, long = 3 + wide, thick = Math.max(1, wide - 1)
  const { left, right, top, foot } = houses ?? { left: x - out + 2, right: x + out - 2, top: y - out + 2, foot: y + out - 1 }
  const [west, east, north, south] = [Math.round(left) - 2 + near, Math.round(right) + 2 - near, Math.round(top) - 2 + near, Math.round(foot) + 1 - near]
  for (const [grown, tone] of [[1, EDGE], [0, AIM]] as const) for (const [column, inward] of [[west, 1], [east, -1]]) for (const [row, down] of [[north, 1], [south, -1]]) {
    const from = (start: number, way: number, size: number) => (way > 0 ? start : start - size + 1) - grown
    sheet.box(from(column, inward, long), from(row, down, thick), long + grown * 2, thick + grown * 2, tone)
    sheet.box(from(column, inward, thick), from(row, down, long), thick + grown * 2, long + grown * 2, tone)
  }
}

/** The light on the ground around a town. `power` goes from 1 to 0. Where a line has just come in it flashes white, and a
 * ring goes out from there. */
export function drawFlash(sheet: PixelSheet, spot: Spot, houses: Box | null, wide: number, power: number, arrives: boolean, hidden: (x: number, y: number) => boolean): void {
  const x = houses ? (houses.left + houses.right) / 2 : spot.x, y = houses ? houses.top * 0.35 + houses.foot * 0.65 : spot.y
  const out = (houses ? (houses.right - houses.left) / 2 : 4) + 4 * wide
  sheet.glow(x, y, out * 1.25, out, power, arrives && power > 0.7 ? LIT : GLOW, hidden)
  if (!arrives) return
  const ring = out + (1 - power) * 14, fresh = power > 0.35
  sheet.ring(x, y, ring + 1, EDGE, fresh ? 0 : 2)
  sheet.ring(x, y, ring, fresh ? LIT : GOLD, fresh ? 0 : 2)
  if (fresh) sheet.ring(x, y, ring - 1, GOLD)
}
