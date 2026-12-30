import { css } from './canvas'
import { RAMPS, color, type Ramp } from './palette'
import { at as toneAt, fromRows, line, outline, put, rect, shade, sprite, stamp, type Sprite } from './pixels'
import { STUFFS, seen, type View } from './skeleton'
import { cross, egg, join, minus, plus, skinOf, times, unit, across, type Frame, type Relief, type Skin, type Spot, type Stuff } from './solid'

/** What there is to hit in the gym, and what it is hit with. Bags, gloves and trunks are solid things in the same picture as
 * Skelly, so that a fist goes into the bag and is hidden by it as it should be. */

const leather = (tones: Ramp, from = 1, to = 6): Stuff => ({ tones: tones.slice(from, to), line: tones[0] })
const [GLOVE, CUFF, HIDE, BAND, MARK, IRON, TRUNKS, TRIM, PEAR] = Array.from({ length: 9 }, (_, nth) => STUFFS.length + nth)
/** Everything that a picture of the ring is made of, his bones among it. */
export const RING_STUFFS: readonly (Stuff | null)[] = [
  ...STUFFS,
  { tones: ['8e1c38', 'b7294a', 'dc3d55', 'f2636b', 'ff9c96'].map(tone => color(tone)), line: color('4a0f27') },
  leather(RAMPS.cream, 2), { tones: RAMPS.indigo.slice(0, 5), line: RAMPS.black[0] }, leather(RAMPS.cream, 2),
  { tones: [color('b7294a'), color('dc3d55'), color('f2636b')], line: RAMPS.red[0] },
  leather(RAMPS.silver), { tones: RAMPS.charcoal.slice(0, 5), line: RAMPS.black[0] }, leather(RAMPS.gold, 1, 5), leather(RAMPS.clay),
]

// --- Gloves ---

/** From the wrist to the front of a fist, in meters, and how far its side is from its middle. */
export const FIST = { long: 0.15, wide: 0.058 }
/** A glove in meters from the wrist: toward the thumb, ahead, and to the back of the hand. */
const MITT = skinOf((a, b, c) => join(join(
  egg(a, b, c, [-0.004, 0.08, 0.004], [0.052, 0.068, 0.05]),
  egg(a, b, c, [-0.002, 0.1, -0.014], [0.05, 0.05, 0.048]), 0.02),
  egg(a, b, c, [0, 0.03, 0], [0.037, 0.045, 0.036]), 0.02), [0, 0.07, 0], 26, 18, 0.16)

/** Which way a hand points, and where its palm is. */
export interface Handed { wrist: Spot; point: Spot; palm: Spot }
export function gloveFrame(side: 'right' | 'left', { wrist, point, palm }: Handed): Frame {
  const ahead = unit(point), out = unit(across(palm, ahead))
  return { at: wrist, ahead, up: times(out, -1), right: side === 'right' ? cross(ahead, out) : cross(out, ahead) }
}
const framed = (view: View, { at, right, ahead, up }: Frame): Frame => {
  const down = ([a, b, c]: Spot): Spot => [a, -b, c]
  return { at: seen(view, at), right: down(right), ahead: down(ahead), up: down(up) }
}
const within = ({ at, right, ahead, up }: Frame, [a, b, c]: Spot): Spot => plus(plus(plus(at, right, a), ahead, b), up, c)

export function layGlove(to: Relief, view: View, frame: Frame, part: number): void {
  const { scale } = view, rod = (a: Spot, b: Spot, thick: number, stuff: number, own: number) => to.rod(seen(view, within(frame, a)), seen(view, within(frame, b)), Math.max(1, thick * scale), Math.max(1, thick * scale), stuff, own)
  rod([0, -0.03, 0], [0, 0.012, 0], 0.032, CUFF, part)
  rod([0, -0.004, 0], [0, 0.002, 0], 0.034, GLOVE, part + 1)
  to.skin(MITT, framed(view, frame), scale, part + 2, () => GLOVE)
  rod([0.043, 0.035, -0.016], [0.037, 0.083, -0.036], 0.0185, GLOVE, part + 3)
}

// --- His trunks ---

/** Something turned on a lathe: how wide it is at each height, from top to bottom, and `change` for what is pushed in. */
function lathe(profile: readonly (readonly [wide: number, up: number])[], around: number, { deep = 1, change }: { deep?: number; change?: (turn: number, up: number) => number } = {}): Skin {
  const rows = profile.length, count = rows * (around + 1)
  const [spots, facing, corners] = [new Float32Array(count * 3), new Float32Array(count * 3), new Uint16Array((rows - 1) * around * 6)]
  const spot = (row: number, column: number): Spot => {
    const [wide, up] = profile[row], turn = column / around * Math.PI * 2, r = Math.max(0, wide - (change?.(turn, up) ?? 0))
    return [Math.sin(turn) * r, Math.cos(turn) * r * deep, up]
  }
  for (let row = 0; row < rows; row += 1) for (let column = 0; column <= around; column += 1) {
    const here = spot(row, column), along = minus(spot(row, (column + 1) % around), spot(row, (column + around - 1) % around)), down = minus(spot(Math.min(rows - 1, row + 1), column), spot(Math.max(0, row - 1), column))
    let face = cross(along, down)
    if (Math.hypot(...face) < 1e-9) face = [0, 0, row < rows / 2 ? 1 : -1]
    if (face[0] * here[0] + face[1] * here[1] + (row < rows / 2 ? face[2] : -face[2]) * 0.001 < 0) face = times(face, -1)
    spots.set(here, (row * (around + 1) + column) * 3)
    facing.set(unit(face), (row * (around + 1) + column) * 3)
  }
  let n = 0
  for (let row = 0; row + 1 < rows; row += 1) for (let column = 0; column < around; column += 1) {
    const a = row * (around + 1) + column, b = a + around + 1
    for (const corner of [a, b, a + 1, a + 1, b, b + 1]) corners[n++] = corner
  }
  return { spots, facing, corners }
}
const WAIST = lathe([[0.001, 0.05], [0.108, 0.05], [0.112, 0.03], [0.113, 0.018], [0.12, 0], [0.127, -0.03], [0.001, -0.035]], 24, { deep: 0.72 })
const LEG = lathe([[0.001, 0.01], [0.055, 0], [0.071, -0.03], [0.078, -0.08], [0.084, -0.16], [0.001, -0.16]], 18)
/** `hips` is where his back ends, and which way he has turned them. */
export function layTrunks(to: Relief, view: View, hips: Frame, part: number): void {
  to.skin(WAIST, framed(view, hips), view.scale, part, (_, __, c) => c > 0.016 ? TRIM : TRUNKS)
  for (const side of [1, -1]) {
    // With a stripe down its outer side.
    to.skin(LEG, framed(view, { ...hips, at: within(hips, [side * 0.063, 0, -0.012]) }), view.scale, part + (side > 0 ? 1 : 2), (a, b) => a * side > 0.03 && Math.abs(b) < 0.016 ? TRIM : TRUNKS)
  }
}

// --- The bag ---

/** The heavy bag on its chain, in meters: how thick and long it is, from the top of it to where its straps meet, and from there to
 * the beam. */
export const BAG = { thick: 0.118, long: 0.57, straps: 0.095, chain: 0.5 }
/** Where a fist is in it, or was: how far around, how far up from its middle, and how deep. */
export interface Dent { turn: number; up: number; deep: number }

const PROFILE = Array.from({ length: 21 }, (_, nth): readonly [number, number] => {
  const t = nth / 20, half = BAG.long / 2, up = half - t * BAG.long, edge = Math.min(half - up, up + half)
  // Rounded where it ends, and a little fuller below, where everything in it has sunk to.
  const round = edge >= 0.05 ? 1 : 0.74 + 0.26 * Math.sqrt(1 - (1 - edge / 0.05) ** 2)
  return [BAG.thick * round * (0.97 + t * 0.05), up]
})
const CLOSED = [[0.001, BAG.long / 2] as const, ...PROFILE, [0.001, -BAG.long / 2] as const]
const apart = (a: number, b: number) => Math.abs(((a - b) % (Math.PI * 2) + Math.PI * 3) % (Math.PI * 2) - Math.PI)
export const bagSkin = (dents: readonly Dent[]): Skin => lathe(CLOSED, 30, {
  change: dents.length === 0 ? undefined : (turn, up) => dents.reduce((sum, dent) => {
    const far = Math.hypot(apart(turn, dent.turn) * BAG.thick / 0.075, (up - dent.up) / 0.075)
    // What is pushed in comes out again around it.
    return sum + dent.deep * (Math.exp(-far * far) * 1.12 - 0.3 * Math.exp(-((far - 1.55) ** 2) * 3))
  }, 0),
})
/** The star of his eye, on a disk of canvas, and two bands around it. */
function hide(a: number, b: number, c: number): number {
  if (Math.abs(c - 0.215) < 0.017 || Math.abs(c + 0.215) < 0.017) return BAND
  const u = Math.atan2(a, b) * BAG.thick, v = c - 0.02, far = Math.hypot(u, v)
  if (far > 0.082) return HIDE
  return Math.abs(u) ** 0.62 + Math.abs(v) ** 0.62 < 0.066 ** 0.62 ? MARK : BAND
}

/** `up` is which way the bag's own axis goes, from its middle at `at`. */
export function layBag(to: Relief, view: View, bag: Frame, skin: Skin, beam: Spot, part: number): void {
  const { scale } = view, half = BAG.long / 2, meet = plus(bag.at, bag.up, half + BAG.straps)
  to.skin(skin, framed(view, bag), scale, part, hide)
  const rod = (a: Spot, b: Spot, thick: number, own: number) => to.rod(seen(view, a), seen(view, b), Math.max(0.8, thick * scale), Math.max(0.8, thick * scale), IRON, own)
  for (let strap = 0; strap < 4; strap += 1) {
    const turn = Math.PI / 4 + strap * Math.PI / 2
    rod(within(bag, [Math.sin(turn) * BAG.thick * 0.7, Math.cos(turn) * BAG.thick * 0.7, half - 0.006]), meet, 0.0052, part + 1)
  }
  chain(to, view, meet, beam, part + 2)
}
/** Links that lie across one another. */
function chain(to: Relief, view: View, from: Spot, end: Spot, part: number): void {
  const way = minus(end, from), long = Math.hypot(...way), links = Math.max(1, Math.round(long / 0.036))
  for (let nth = 0; nth < links; nth += 1) {
    const [a, b] = [plus(from, way, nth / links), plus(from, way, (nth + 0.86) / links)], thick = Math.max(1, (nth % 2 ? 0.0062 : 0.011) * view.scale)
    to.rod(seen(view, a), seen(view, b), thick, thick, IRON, part + nth % 2)
  }
}

// --- The speed bag ---

/** The small bag under its board, in meters: how thick and long it is with its neck, and the board. */
export const PEAR_BAG = { thick: 0.068, long: 0.2, board: 0.19, slab: 0.034 }
const PEAR_SKIN = lathe([[0.001, 0], [0.012, -0.002], [0.013, -0.026], [0.03, -0.05], [0.049, -0.078], [0.062, -0.106], [0.068, -0.132], [0.064, -0.16], [0.047, -0.184], [0.022, -0.197], [0.001, -0.2]], 20)
/** `lean` is how far it swings to the right, from straight down, around the joint it hangs from. */
export function layPear(to: Relief, view: View, joint: Spot, lean: number, part: number): void {
  const up: Spot = [-Math.sin(lean), Math.cos(lean), 0], frame: Frame = { at: joint, up, right: unit(across([0.4, 0, 0.9], up)), ahead: unit(across([0.9, 0, -0.4], up)) }
  to.skin(PEAR_SKIN, framed(view, frame), view.scale, part, (_, __, c) => Math.abs(c + 0.088) < 0.007 ? BAND : PEAR)
  to.rod(seen(view, joint), seen(view, plus(joint, up, -0.014)), Math.max(1, 0.012 * view.scale), Math.max(1, 0.012 * view.scale), IRON, part + 1)
}

// --- Drawn flat ---

const finish = (art: Sprite): Sprite => { outline(art, RAMPS.black[0], RAMPS.shingle[0]); return art }

/** The board over the speed bag, seen from its edge. */
export function boardOf(scale: number): Sprite {
  const wide = Math.round(PEAR_BAG.board * 2 * scale), high = Math.max(4, Math.round(PEAR_BAG.slab * scale)), art = sprite(wide + 2, high + 2), top = 1
  for (let y = 0; y < high; y += 1) for (let x = 0; x < wide; x += 1) put(art, 1 + x, top + y, shade(RAMPS.wood, 0.86 - y / high * 0.62 + (x % 9 === 0 ? -0.12 : 0)))
  put(art, 1, top, 0); put(art, wide, top, 0); put(art, 1, top + high - 1, 0); put(art, wide, top + high - 1, 0)
  return finish(art)
}

/** The beam that the heavy bag hangs from. */
export function beamOf(width: number): Sprite {
  const art = sprite(width, 7)
  rect(art, 0, 0, width, 6, RAMPS.grey[2]); rect(art, 0, 0, width, 1, RAMPS.grey[1]); rect(art, 0, 4, width, 1, RAMPS.grey[4]); rect(art, 0, 6, width, 1, RAMPS.black[0])
  for (let x = 6; x < width; x += 22) put(art, x, 2, RAMPS.grey[4])
  return art
}

/** What one can do in the gym, as a picture for its card. */
export function stationPicture(station: 'bar' | 'bag' | 'speed_bag'): Sprite {
  const art = sprite(46, 34)
  const mat = (tones: Ramp) => { rect(art, 5, 30, 36, 2, tones[3]); rect(art, 5, 30, 36, 1, tones[4]); rect(art, 5, 32, 36, 1, tones[1]) }
  if (station === 'bar') {
    mat(RAMPS.slate)
    rect(art, 3, 17, 40, 2, RAMPS.silver[4]); rect(art, 3, 19, 40, 1, RAMPS.silver[1])
    for (const [out, tones, tall] of [[0, RAMPS.red, 11], [5, RAMPS.gold, 9], [9, RAMPS.teal, 7]] as const) for (const side of [-1, 1]) {
      const x = side < 0 ? 13 - out - 2 : 31 + out - 1
      rect(art, x, 18 - tall, 4, tall * 2 + 1, tones[3]); rect(art, x, 18 - tall, 1, tall * 2 + 1, tones[5]); rect(art, x + 3, 18 - tall, 1, tall * 2 + 1, tones[1]); rect(art, x, 18 - tall, 4, 1, tones[4]); rect(art, x, 18 + tall, 4, 1, tones[1])
    }
  } else if (station === 'bag') {
    rect(art, 9, 0, 28, 3, RAMPS.grey[2]); rect(art, 9, 0, 28, 1, RAMPS.grey[4])
    for (let y = 3; y < 6; y += 1) put(art, 23, y, RAMPS.silver[y % 2 ? 4 : 2])
    line(art, 23, 5, 18, 8, RAMPS.silver[3]); line(art, 23, 5, 28, 8, RAMPS.silver[3])
    for (let y = 8; y < 33; y += 1) for (let x = 0; x < 15; x += 1) {
      const edge = Math.min(y - 8, 32 - y), gone = edge === 0 ? 3 : edge === 1 ? 1 : 0
      if (x < gone || x >= 15 - gone) continue
      put(art, 16 + x, y, y === 11 || y === 12 || y === 28 || y === 29 ? shade(RAMPS.cream, 0.9 - x / 15 * 0.5) : RAMPS.indigo[x < 2 ? 4 : x < 9 ? 3 : x < 13 ? 2 : 1])
    }
    stamp(art, fromRows(['..ccccc..', '.cccrccc.', 'cccrrrccc', 'ccrrrrrcc', 'crrrrrrrc', 'ccrrrrrcc', 'cccrrrccc', '.cccrccc.', '..ccccc..'], { c: RAMPS.cream[4], r: color('dc3d55') }), 19, 16)
  } else {
    rect(art, 9, 5, 28, 4, RAMPS.wood[3]); rect(art, 9, 5, 28, 1, RAMPS.wood[5]); rect(art, 9, 8, 28, 1, RAMPS.wood[1])
    for (const x of [15, 28]) { rect(art, x, 0, 3, 5, RAMPS.grey[3]); rect(art, x, 0, 1, 5, RAMPS.grey[5]) }
    rect(art, 22, 9, 2, 3, RAMPS.silver[3])
    for (let y = 0; y < 15; y += 1) { const wide = [2, 3, 4, 5, 5, 6, 6, 7, 7, 7, 7, 6, 5, 4, 2][y]; for (let x = -wide; x < wide; x += 1) put(art, 23 + x, 12 + y, shade(y === 3 ? RAMPS.cream : RAMPS.clay, 0.78 - (x / wide) * 0.4 - y * 0.01)) }
    // It has just been hit.
    for (const [x, y] of [[11, 14], [9, 17], [9, 20], [35, 14], [37, 17], [37, 20]] as const) rect(art, x, y, 1, 2, RAMPS.cream[5])
  }
  return finish(art)
}

const G = { d: color('8e1c38'), r: color('dc3d55'), l: color('f2636b'), h: color('ff9c96'), c: RAMPS.cream[4], w: RAMPS.cream[5], t: RAMPS.gold[3], T: RAMPS.gold[4] }
/** The glove of each punch with the way it has come, for the left hand: straight and short, around, and from below. Those of the
 * right hand come from the other side, and the cross is the longer one. */
const SIGNS: Record<'jab' | 'cross' | 'hook' | 'uppercut', readonly string[]> = {
  jab: [
    '...............',
    '...............',
    '.......lhhll...',
    '......lhrrrrl..',
    '.TTcccrrrrrrrl.',
    '...cccrrrrrrrr.',
    '.tTcccdllrrrrr.',
    '......lhrdrrrd.',
    '......drrdrrd..',
    '.......dd.dd...',
    '...............',
    '...............'],
  cross: [
    '...............',
    '........lhhll..',
    '..T....lhrrrrl.',
    '.TTTcccrrrrrrrl',
    '....cccrrrrrrrr',
    'TTTTcccdllrrrrr',
    '.......lhrdrrrd',
    '.tTTT..drrdrrd.',
    '..t.....dd.dd..',
    '...............',
    '...............',
    '...............'],
  hook: [
    '...TTTTT.......',
    '..TTTTTTTT.....',
    '.TTT....TTT....',
    '.TT............',
    '.TT.....lhhll..',
    '.tT....lhrrrrl.',
    '..t....lrrrrrrr',
    '.......rrrrrrrr',
    '......lhrdrrrrd',
    '......drrdrrrd.',
    '.......dcccdd..',
    '........ccc....'],
  uppercut: [
    '.......lhhl....',
    '......lhrrrl...',
    '......lrrrrrl..',
    '......rrrrrrr..',
    '.....lhdrrrrr..',
    '.T...lrrdrrrd..',
    '.TT..drrdrrd...',
    '.TT...dcccd....',
    '.TTT...ccc.....',
    '..TTT..........',
    '...TTTTTT......',
    '....ttTTT......'],
}
export function gloveOf(which: 1 | 2 | 3 | 4 | 5 | 6): Sprite {
  const picture = fromRows(SIGNS[which === 1 ? 'jab' : which === 2 ? 'cross' : which < 5 ? 'hook' : 'uppercut'], G), art = sprite(17, 14)
  for (let y = 0; y < picture.height; y += 1) for (let x = 0; x < picture.width; x += 1) { const tone = toneAt(picture, which % 2 ? x : picture.width - 1 - x, y); if (tone) put(art, x + 1, y + 1, tone) }
  outline(art, RAMPS.black[0], RAMPS.black[1])
  return art
}
/** A flash of white where a fist lands, `t` from 0 to 1 while it lasts. */
export function burst(to: CanvasRenderingContext2D, x: number, y: number, size: number, t: number): void {
  const r = Math.round(size * (t < 0.34 ? 1 : 0.7)), white = css(t < 0.34 ? RAMPS.white[RAMPS.white.length - 1] : RAMPS.cream[RAMPS.cream.length - 1])
  to.fillStyle = white
  for (let b = -r; b <= r; b += 1) for (let a = -r; a <= r; a += 1) {
    const straight = Math.sqrt(Math.abs(a)) + Math.sqrt(Math.abs(b)) < Math.sqrt(r) + 0.35
    const [p, q] = [(a + b) * 0.95, (a - b) * 0.95], aslant = Math.sqrt(Math.abs(p)) + Math.sqrt(Math.abs(q)) < Math.sqrt(r) * 0.92
    if ((straight || aslant) && !(t >= 0.34 && Math.hypot(a, b) < r * 0.34)) to.fillRect(x + a, y + b, 1, 1)
  }
}
