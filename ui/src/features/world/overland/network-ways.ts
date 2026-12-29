import type { At } from '../../../domain/world/land'
import type { SkellyNetEdgeView } from '../../../state/world/board'
import { color, type Color } from '../art/palette'
import type { NetNode } from '../board/net'
import { slerp } from './flight'
import { Way, pave, type PixelSheet, type Spot } from './network-pixels'

/** What runs from town to town over the globe and the map, in whole pixels: golden roads, bridges between two languages,
 * cables, borders, and the way to a town that is a little too far. */

/** The dark edge that keeps a line apart from any land and any sea, brown as around everything on the map. */
export const EDGE = color('4a2208', 225)
export const LIT = color('fffce0')
const ROAD = { light: color('fff0a8'), body: color('ffcc4a'), joint: color('cf8f2c') }
const FEEDER = { light: color('ffdc80'), body: color('e6b04a'), joint: color('b98030') }
const BRIDGE = { light: color('d6fff2'), body: color('86ecd2'), joint: color('3a9c8c') }
const CABLE = { light: color('b4fbe8'), body: color('4fd6bc'), joint: color('2a8a80') }
const BORDER = { light: color('ecd0ff'), body: color('b87cf0') }
const GAP = { way: color('ffe084', 235), missing: color('ffc02e'), lit: LIT }

/** A town as it is on the screen: `front` says how far it is from the edge of the globe, where it goes out of sight. */
export interface Town extends Spot { node: NetNode; front: number }
export interface Lines {
  sheet: PixelSheet
  project: (at: At) => Spot & { front: number }
  /** How many pixels of the screen one is that somebody sees. */
  ratio: number
  /** How wide a line is, in pixels of the sheet. */
  wide: number
  clock: number
  still: boolean
  /** Whether a pixel is behind something that stands on the map. */
  hidden: (x: number, y: number) => boolean
}

/** Over how many spots a bend goes. */
const bends = (long: number, ratio: number) => Math.max(4, Math.min(28, Math.ceil(long / (12 * ratio))))
const between = (from: number, to: number, share: number) => from + (to - from) * share

/** The way of a link over the screen, from one town to the other. Roads bend a little, and what crosses a border or a sea
 * rises over it. */
export function wayOf({ sheet, project, ratio }: Lines, kind: string, from: Town, to: Town): Way {
  const long = Math.hypot(to.x - from.x, to.y - from.y) || 1, parts = bends(long, ratio), shares = Array.from({ length: parts + 1 }, (_, nth) => nth / parts)
  if (kind === 'border') return new Way([sheet.on(from), sheet.on(to)])
  if (kind === 'road') {
    // The same bend from whichever end one looks.
    const side = from.node.villageId < to.node.villageId ? 1 : -1, bend = Math.min(18 * ratio, long * 0.12) * 0.35 * side
    const middle = { x: (from.x + to.x) / 2 - (to.y - from.y) / long * bend, y: (from.y + to.y) / 2 + (to.x - from.x) / long * bend }
    return new Way(shares.map(t => sheet.on({ x: between(between(from.x, middle.x, t), between(middle.x, to.x, t), t), y: between(between(from.y, middle.y, t), between(middle.y, to.y, t), t) })))
  }
  const lift = kind === 'cable' ? Math.min(54 * ratio, long * 0.18) : Math.min(24 * ratio, long * 0.12), a = project(from.node), b = project(to.node)
  return new Way(shares.flatMap(t => {
    const spot = project(slerp(from.node, to.node, t))
    // Its ends are where the towns stand, which from close by is not quite where they are.
    return spot.front < 0.04 ? [] : [sheet.on({ x: spot.x + between(from.x - a.x, to.x - b.x, t), y: spot.y + between(from.y - a.y, to.y - b.y, t) - Math.sin(t * Math.PI) * lift })]
  }))
}

/** Something goes along a line now and then, from the first town to the other: a few bright pixels. */
function runner(way: Way, { clock, still, wide }: Lines, pace: number, seed: number): (step: number) => boolean {
  if (still) return () => false
  const long = 2 + wide * 2, at = ((clock * pace + seed) % 1 + 1) % 1 * (way.steps + long)
  return step => step <= at && step > at - long
}

/** Draws a link, or as much of it as there is while it is still on its way: `ran` goes from 0 to 1. Says where it ends. */
export function drawLink(lines: Lines, edge: Pick<SkellyNetEdgeView, 'kind' | 'feeder'>, from: Town, to: Town, ran = 1): Spot {
  const { sheet, wide, hidden } = lines, way = wayOf(lines, edge.kind, from, to), until = way.steps * ran
  if (way.steps === 0) return sheet.on(to)
  const seen = (tone: (step: number) => Color) => (step: number, x: number, y: number) => hidden(x, y) ? 0 : tone(step)
  if (edge.kind === 'border') {
    pave(sheet, way, Math.max(1, wide - 1), EDGE, seen(step => step % 7 < 4 ? step % 7 < 2 ? BORDER.light : BORDER.body : 0), until)
    if (ran < 1) return way.at(until)
    const { x, y } = way.at(way.steps / 2)
    for (const [out, tone] of [[wide + 3, EDGE], [wide + 2, BORDER.body], [wide, BORDER.light]] as const) sheet.gem(x, y, out, tone)
    return way.at(until)
  }
  if (edge.kind === 'cable') {
    const runs = runner(way, lines, 0.28, 0)
    pave(sheet, way, wide, EDGE, seen(step => runs(step) ? LIT : step % 9 < 6 ? step % 9 === 0 ? CABLE.light : CABLE.body : CABLE.joint), until)
    return way.at(until)
  }
  const tones = edge.kind === 'bridge' ? BRIDGE : edge.feeder ? FEEDER : ROAD, broad = edge.feeder ? Math.max(1, wide - 1) : wide
  const runs = runner(way, lines, edge.feeder ? 0.36 : 0.22, (from.node.lat + to.node.lon) * 0.05)
  // Stones on a road, and planks on a bridge.
  const every = edge.kind === 'bridge' ? 4 : 9
  pave(sheet, way, broad, EDGE, seen(step => runs(step) ? LIT : step % every === 0 ? tones.joint : broad === 1 ? tones.light : tones.body), until)
  // The light comes from above and from the left, as everywhere on the map.
  if (broad > 1) way.go(sheet, broad, (x, y, step) => { if (step % every !== 0 && !hidden(x, y)) sheet.block(x - (broad - 1) / 2, y - (broad - 1) / 2, 1, tones.light) }, until)
  return way.at(until)
}

/** The way to a town that is a little too far: dots as far as the links of the one that reaches farther go, and brighter
 * ones for the part that is missing. `shown` says how far they go while a town joins. */
export function drawGap(lines: Lines, from: Spot, to: Spot, missing: number, shown = 1): void {
  const { sheet, wide, clock, still, hidden } = lines, way = new Way([sheet.on(from), sheet.on(to)]), edge = way.steps * (1 - missing), size = Math.max(2, wide), every = size + 5
  const light = still ? -1 : Math.floor(clock * 9) % 24
  pave(sheet, way, size, EDGE, (step, x, y) => {
    const dot = Math.floor(step / every), on = step % every < size
    return !on || hidden(x, y) ? 0 : step < edge ? GAP.way : dot % 24 === light || (dot + 12) % 24 === light ? GAP.lit : GAP.missing
  }, way.steps * shown)
}

/** Dots around a town, as far away as its links go. */
export function drawReach({ sheet, project, wide }: Lines, around: readonly At[], tone: Color): void {
  for (const at of around) {
    const spot = project(at)
    if (spot.front < 0.06) continue
    const { x, y } = sheet.on(spot)
    sheet.block(x, y, wide, tone)
  }
}
