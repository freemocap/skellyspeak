import { hash2 } from '../../../domain/world/noise'
import { TILE, groundAt, type TownMap } from '../../../domain/world/town'
import { blank, css, drawing, toCanvas } from '../art/canvas'
import type { Prop } from '../art/furniture'
import { RAMPS } from '../art/palette'
import { disc, sprite } from '../art/pixels'
import { thicket } from '../art/thorns'

/** What lies around every village: brambles, as far as anybody can look from in there, darker with every step. They stand
 * in a pattern that fits to itself on all sides. So out where it is darkest one piece of it is laid out again and
 * again, and each village only has the way there of its own. Everything is in world pixels, counted from the corner of
 * the village. */

export interface Layer { art: HTMLCanvasElement; x: number; y: number }

export interface Wilds {
  /** How much of the ground at the edge of the village goes on past it, as its own mirror image and back again. By a
   * harbor also from which row on there is only the sea. */
  rim: { side: number; below: number; sea: number | null }
  piece: HTMLCanvasElement
  /** The way from the village to where it is darkest, as far as it grows behind everybody in there, */
  behind: Layer
  /** and where it grows in front of them. None along open water. */
  before: Layer | null
  /** Past this it is all the same, one piece after the other. */
  whole: { left: number; top: number; right: number; bottom: number }
  /** Along open water: how the brambles end out there, to be repeated to both sides. */
  hem: Layer | null
}

/** One thicket to so many pixels, across and down, and how many until it all begins again. */
const APART = { x: 48, y: 36 }
const COUNT = { columns: 8, rows: 8 }
export const PIECE = { width: APART.x * COUNT.columns, height: APART.y * COUNT.rows }
/** How far from its foot a thicket reaches: to either side, up and down. */
const REACH = { side: 51, up: 88, down: 6 }
/** How far from the village the first ones stand: beside it, above it and below it. */
const FROM = { side: 14, above: 10, below: 26 }
/** The first ones are low, so that nobody at the edge of the village is hidden behind them. */
const LOW = { side: 30, below: 54 }
/** How much of the light is gone, a step at a time, and how wide a step is. */
const DARK = [0, 0.24, 0.46, 0.64, 0.78]
const STEP = 34
/** How far out no ground shows any more, and how high the dark is there: on a beach it must not reach past the last of them. */
const CLOSED = 40
const FAR = 24
const BEACH = FAR - 7 + 1 - REACH.down
const DEEP = DARK.length - 1

const SHAPES = { high: 14, low: 11 }
type Kind = keyof typeof SHAPES
interface Shape { art: HTMLCanvasElement; anchor: Prop['anchor'] }

const once = <T,>(make: () => T) => { let made: T | null = null; return () => (made ??= make()) }

/** The same picture with some of the light gone. */
function dimmed(art: HTMLCanvasElement, dark: number): HTMLCanvasElement {
  if (dark === 0) return art
  const { art: dim, paint: view } = drawing(art.width, art.height)
  if (!view) return dim
  view.drawImage(art, 0, 0)
  view.globalCompositeOperation = 'source-atop'
  view.globalAlpha = dark
  view.fillStyle = css(RAMPS.bramble[0])
  view.fillRect(0, 0, dim.width, dim.height)
  return dim
}
const shapes = once(() => {
  const draw = (kind: Kind) => Array.from({ length: SHAPES[kind] }, (_, variant) => { const { art, anchor } = thicket(kind, variant); return DARK.map((dark): Shape => ({ art: dimmed(toCanvas(art), dark), anchor })) })
  return { high: draw('high'), low: draw('low') }
})
/** The dark under them, where no ground shows through: under each one near the village, and everywhere farther out. */
const shadows = once(() => {
  const draw = (width: number, height: number): Shape => { const art = sprite(width * 2 + 1, height * 2 + 1); disc(art, width, height, width, height, RAMPS.bramble[0]); return { art: toCanvas(art), anchor: { x: width, y: height + 7 } } }
  return { near: draw(27, 12), far: draw(36, FAR) }
})

interface Grown { x: number; y: number; kind: Kind; /** Which of them it is, never the one that its neighbor is. */ nth: number; roll: number }
const wrap = (value: number, size: number) => ((value % size) + size) % size

/** Every thicket whose picture can reach into an area, the farthest from the viewer first. */
function growing(left: number, top: number, right: number, bottom: number): Grown[] {
  const grown: Grown[] = []
  for (let row = Math.floor((top - REACH.down) / APART.y) - 1; row * APART.y < bottom + REACH.up + APART.y; row += 1)
    for (let column = Math.floor((left - REACH.side) / APART.x) - 1; column * APART.x < right + REACH.side + APART.x; column += 1) {
      const [across, down] = [wrap(column, COUNT.columns), wrap(row, COUNT.rows)]
      const roll = (kind: number) => hash2(across, down, 311 + kind)
      grown.push({
        x: Math.round((column + wrap(row, 2) / 2) * APART.x + (roll(1) - 0.5) * 14), y: Math.round((row + 0.5) * APART.y + (roll(2) - 0.5) * 9),
        kind: roll(3) < 0.2 ? 'low' : 'high', nth: across * 3 + down * 5 + Math.floor(roll(4) * 2), roll: roll(4),
      })
    }
  return grown.sort((a, b) => a.y - b.y || a.x - b.x)
}

/** How one of them looks here, how many steps into the dark it is, and whether no ground shows around it. */
interface How { kind: Kind; step: number; closed: boolean }

function paint(left: number, top: number, right: number, bottom: number, choose: (thicket: Grown) => How | null, filled = false): Layer {
  const { art, paint: view } = blank(right - left, bottom - top)
  if (!view) return { art, x: left, y: top }
  if (filled) { view.fillStyle = css(RAMPS.bramble[0]); view.fillRect(0, 0, art.width, art.height) }
  const stand = ({ art: drawn, anchor }: Shape, { x, y }: Grown) => view.drawImage(drawn, x - anchor.x - left, y - anchor.y - top)
  const chosen = growing(left, top, right, bottom).flatMap(thicket => { const how = choose(thicket); return how ? [{ thicket, how }] : [] })
  if (!filled) for (const { thicket, how } of chosen) if (how.closed) stand(shadows().far, thicket); else if (how.kind === 'high') stand(shadows().near, thicket)
  for (const { thicket, how } of chosen) { const drawn = shapes()[how.kind]; stand(drawn[thicket.nth % drawn.length][how.step], thicket) }
  return { art, x: left, y: top }
}

const piece = once(() => paint(0, 0, PIECE.width, PIECE.height, ({ kind }) => ({ kind, step: DEEP, closed: true }), true).art)

/** Under the first brambles, only so much that a road or a river does not end in a line. More of the open sea. */
const RIM = 40
const SEA = 64
/** How far in from both sides a harbor has no planks. They are part of the ground, and nobody is to see the same pier twice. */
const freeOfPlanks = (map: TownMap) => TILE * map.ground.reduce((free, ground, index) => ground === 'dock' ? Math.min(free, index % map.width, map.width - 1 - (index % map.width)) : free, map.width)

/** Below its last piece of land, and what that sheds into the water. */
const seaBelow = (map: TownMap) => (Math.floor(map.ground.reduce((last, ground, index) => ground === 'water' || ground === 'dock' ? last : index, 0) / map.width) + 2) * TILE

/** Where the beach begins out there, to both sides of a harbor. */
function shoreOf(map: TownMap): number | null {
  if (map.setting !== 'harbor') return null
  const wet = (y: number) => [0, map.width - 1].some(x => ['sand', 'water'].includes(groundAt(map, x, y)))
  let row = map.height
  while (row > 0 && wet(row - 1)) row -= 1
  return row * TILE
}

export function growWilds(map: TownMap): Wilds {
  const [width, height] = [map.width * TILE, map.height * TILE]
  const shore = shoreOf(map)
  const below = shore ?? height + FROM.below
  const far = STEP * DEEP
  const whole = { left: -FROM.side - far - REACH.side, top: FROM.above - far - REACH.up, right: width + FROM.side + far + REACH.side, bottom: shore === null ? below + far + REACH.down : shore + REACH.down }
  /** How far out one stands, to the side and above or below. */
  const out = ({ x, y }: Grown) => ({ side: Math.max(-FROM.side - x, x - width - FROM.side), above: FROM.above - y, below: shore === null ? y - below : -Infinity })
  const grown = (thicket: Grown) => {
    const { side, above, below: under } = out(thicket)
    if (side < 0 && above < 0 && under < 0) return null
    const away = Math.hypot(Math.max(0, side), Math.max(0, above, under))
    const low = above < 0 && (side >= 0 ? side < LOW.side && under < LOW.below : under < LOW.below)
    return { kind: low ? 'low' as const : thicket.kind, step: Math.min(DEEP, Math.floor(away / STEP + (thicket.roll * 7) % 1 * 0.7)), closed: away > CLOSED && (shore === null || thicket.y <= shore - BEACH) }
  }
  return {
    rim: shore === null ? { side: RIM, below: RIM, sea: null } : { side: Math.max(RIM, freeOfPlanks(map)), below: SEA, sea: seaBelow(map) },
    piece: piece(), whole,
    behind: paint(whole.left, whole.top, whole.right, below + REACH.down, thicket => thicket.y >= below ? null : grown(thicket)),
    before: shore === null ? paint(whole.left, below - 44, whole.right, whole.bottom, thicket => thicket.y < below ? null : grown(thicket)) : null,
    hem: shore === null ? null : paint(0, shore - REACH.up, PIECE.width, shore + REACH.down, ({ y, kind }) => y >= shore ? null : { kind, step: DEEP, closed: y <= shore - BEACH }),
  }
}
