import { noise2 } from '../../../domain/world/noise'
import { RAMPS, color, type Color, type Ramp } from './palette'
import { fromRows, outline, put, shade, sprite, stamp, type Sprite } from './pixels'

/** What everything is put together from that people on a square have with them, and the hands and sleeves that hold it. All places are
 * counted from the upper left corner of their portrait. */

/** A picture, and where its upper left corner is. */
export interface Piece { art: Sprite; x: number; y: number }
type Spot = readonly [x: number, y: number]
/** A hand and what it does: around something from the side, closed around a stick, or under something. `from` is where its sleeve comes
 * from, if that is not just below it. */
export interface Hand { side: 'left' | 'right'; grip: 'side' | 'fist' | 'under'; x: number; y: number; from?: Spot }
export interface Held { behind?: readonly Piece[]; before: readonly Piece[]; hands: readonly Hand[] }
/** Where the sleeves come from of somebody who holds something wide: far out at both sides, where one sees what color they are. */
export const ELBOWS = { left: [0, 68], right: [64, 68] } as const

const { black: BLACK } = RAMPS
export const ramp = (tones: string): Ramp => tones.split(' ').map(tone => color(tone)) as unknown as Ramp
/** Red as a balloon is red. */
export const SCARLET = ramp('470b1c 851430 b81f33 da3239 f0584b ff9a84')

/** Draws one piece after the other, each with an edge of its own. `whole` is what there is so far, for whatever has no edge. */
type Paint = (part: Sprite) => void
export function made(width: number, height: number, draw: (piece: (paint: Paint, edge?: Color) => void, whole: Sprite) => void): Sprite {
  const whole = sprite(width, height)
  draw((paint, edge = BLACK[0]) => { const part = sprite(width, height); paint(part); outline(part, edge); stamp(whole, part, 0, 0) }, whole)
  return whole
}

/** Something round that is lit from the upper left, with a coat as rough as `rough`. */
export function ball(art: Sprite, cx: number, cy: number, rx: number, ry: number, tones: Ramp, { rough = 0, light = 0 } = {}): void {
  for (let y = Math.floor(cy - ry); y <= cy + ry; y += 1) for (let x = Math.floor(cx - rx); x <= cx + rx; x += 1) {
    const [a, b] = [(x - cx) / rx, (y - cy) / ry], far = a * a + b * b
    if (far > 1) continue
    const coat = rough === 0 ? 0 : (noise2(x / 1.7, y / 2.6, 1) - 0.5) * rough
    put(art, x, y, shade(tones, 0.5 - a * 0.26 - b * 0.34 + Math.sqrt(1 - far) * 0.16 + light + coat))
  }
}

/** Something long and round between two places, as thick at each end as it says there. `tone` is asked with how much of the light falls on
 * it, from -1 to 1, and with how much of the way there it is. */
export function rod(art: Sprite, [x1, y1]: Spot, [x2, y2]: Spot, from: number, to: number, tone: (light: number, along: number) => Color): void {
  const [dx, dy] = [x2 - x1, y2 - y1], long = Math.hypot(dx, dy) || 1, most = Math.max(from, to)
  const [left, right, top, low] = [Math.min(x1, x2) - most, Math.max(x1, x2) + most, Math.min(y1, y2) - most, Math.max(y1, y2) + most]
  for (let y = Math.floor(top); y <= low; y += 1) for (let x = Math.floor(left); x <= right; x += 1) {
    const along = Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / long / long)), half = from + (to - from) * along
    const [a, b] = [x - x1 - dx * along, y - y1 - dy * along]
    if (Math.hypot(a, b) <= half) put(art, x, y, tone(-(a * 0.6 + b * 0.8) / half, along))
  }
}
/** The same for something in two tones, for things that are too thin for more. */
export const twoTone = (light: Color, dark: Color) => (much: number): Color => much > 0 ? light : dark

// --- Hands ---

/** Each finger ends where a `d` is, and `l` is in the light. */
const GRIPS: Record<Hand['grip'], readonly string[]> = {
  side: ['..mmm....', '.lllmmm..', 'lllllmmmm', 'llllddddd', 'llllmmmmm', '.lllddddd', '.lllmmmm.', '..llddd..', '...mmm...'],
  fist: ['..llmm..', '.llllmm.', 'lldddddm', 'lllmmmmm', 'mldddddd', 'mllmmmmd', '.mddddd.', '..mmmd..'],
  under: ['.ll.mm.mm.dd.', 'lllmmmmmmmmdd', 'lldmmdmmdmmdd', 'mldmmdmmdmmdd', '.mmmmmmmmdd..'],
}
export function handOf({ grip, side, x, y }: Hand, skin: Ramp): Piece {
  const left = side === 'left', inner = fromRows(GRIPS[grip], { l: skin[left ? 4 : 3], m: skin[left ? 3 : 4], d: skin[2] }), art = sprite(inner.width + 2, inner.height + 2)
  stamp(art, inner, 1, 1, !left); outline(art, BLACK[0], skin[0])
  return { art, x: x - (art.width >> 1), y: y - (art.height >> 1) }
}
/** A sleeve up to the hand. It is drawn before the hand, and over what that holds. Of an arm that is under something one sees less. */
export function sleeveOf({ side, grip, x, y, from = [side === 'left' ? x - 9 : x + 9, y + 15] }: Hand, shirt: Ramp): Piece {
  const end = grip === 'under' ? y + 8 : y, [left, top] = [Math.floor(Math.min(x, from[0]) - 9), Math.floor(Math.min(end, from[1]) - 9)]
  const art = sprite(Math.ceil(Math.abs(x - from[0]) + 19), Math.ceil(Math.abs(end - from[1]) + 19)), light = side === 'left' ? 0.66 : 0.52
  rod(art, [from[0] - left, from[1] - top], [x - left, end - top], 6.8, 5, much => shade(shirt, light + much * 0.24))
  outline(art, BLACK[0], shirt[0])
  return { art, x: left, y: top }
}
