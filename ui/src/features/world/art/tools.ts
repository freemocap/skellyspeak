import { RAMPS, color, type Ramp } from './palette'
import { STUFFS, seen, type View } from './skeleton'
import { across, cross, egg, join, long, minus, plus, skinOf, times, unit, type Frame, type Relief, type Skin, type Spot, type Stuff } from './solid'

/** What Skelly works with in the garden, and his legs with what he wears on them, there and in the gym. All of it is solid, in the same
 * picture as his bones, so that his fingers go around a handle and his arm passes before his boots as they should. */

const of = (tones: Ramp, from = 1, to = 6): Stuff => ({ tones: tones.slice(from, to), line: tones[0] })
const [WOOD, RUBBER, CREAM, RIM, INSIDE, TIN, BRASS, DENIM] = Array.from({ length: 8 }, (_, nth) => STUFFS.length + nth)
/** What he wears below his ribs, wherever he is: his shorts and their belt, his boots, and the soles of them. */
export const CLOTHES: readonly Stuff[] = [
  of(RAMPS.indigo, 0, 5), of(RAMPS.wood, 1, 5),
  { tones: ['9c5a1f', 'd08a26', 'eeb23a', 'fad55e', 'fff0a4'].map(tone => color(tone)), line: color('4a2413') }, of(RAMPS.wood, 0, 4),
]
/** Everything that a picture of the gardener is made of, his bones among it. */
export const GARDEN_STUFFS: readonly (Stuff | null)[] = [
  ...STUFFS,
  of(RAMPS.wood), of(RAMPS.black), of(RAMPS.cream, 2), of(RAMPS.red), { tones: [RAMPS.red[0]], line: RAMPS.red[0], flat: true },
  of(RAMPS.mint), of(RAMPS.gold, 1, 5), ...CLOTHES,
]

/** Something turned on a lathe: how wide it is at each height, from top to bottom. */
export function turned(profile: readonly (readonly [wide: number, up: number])[], around: number, deep = 1): Skin {
  const rows = profile.length, count = rows * (around + 1)
  const [spots, facing, corners] = [new Float32Array(count * 3), new Float32Array(count * 3), new Uint16Array((rows - 1) * around * 6)]
  const spot = (row: number, column: number): Spot => {
    const [wide, up] = profile[row], turn = column / around * Math.PI * 2
    return [Math.sin(turn) * wide, Math.cos(turn) * wide * deep, up]
  }
  for (let row = 0; row < rows; row += 1) for (let column = 0; column <= around; column += 1) {
    const here = spot(row, column), along = minus(spot(row, (column + 1) % around), spot(row, (column + around - 1) % around))
    const down = minus(spot(Math.min(rows - 1, row + 1), column), spot(Math.max(0, row - 1), column))
    let face = cross(along, down)
    if (Math.hypot(...face) < 1e-9) face = [0, 0, row < rows / 2 ? 1 : -1]
    if (face[0] * here[0] + face[1] * here[1] + (row < rows / 2 ? face[2] : -face[2]) * 0.001 < 0) face = times(face, -1)
    spots.set(here, (row * (around + 1) + column) * 3); facing.set(unit(face), (row * (around + 1) + column) * 3)
  }
  let n = 0
  for (let row = 0; row + 1 < rows; row += 1) for (let column = 0; column < around; column += 1) {
    const a = row * (around + 1) + column, b = a + around + 1
    for (const corner of [a, b, a + 1, a + 1, b, b + 1]) corners[n++] = corner
  }
  return { spots, facing, corners }
}

const down = ([a, b, c]: Spot): Spot => [a, -b, c]
const framed = (view: View, { at, right, ahead, up }: Frame): Frame => ({ at: seen(view, at), right: down(right), ahead: down(ahead), up: down(up) })
/** A frame whose own up goes along `up`, turned so that its front is as near to `ahead` as can be. */
export function along(at: Spot, up: Spot, ahead: Spot): Frame {
  const high = unit(up), front = unit(across(ahead, high))
  return { at, up: high, ahead: front, right: cross(front, high) }
}
const rod = (to: Relief, view: View, a: Spot, b: Spot, thick: number, knob: number, stuff: number, part: number, lit = 1) =>
  to.rod(seen(view, a), seen(view, b), Math.max(1, thick * view.scale), Math.max(1, knob * view.scale), stuff, part, lit)

// --- The slingshot ---

/** How long its handle is, in meters, and how far its two prongs reach from there: up, and apart. */
const FORK = { handle: 0.075, neck: 0.03, high: 0.085, wide: 0.046 }
/** Where the ends of its prongs are for whoever holds it at `hand`: the farther one first. */
export function prongs(hand: Spot, up: Spot, aside: Spot): readonly [Spot, Spot] {
  const top = plus(hand, up, FORK.neck + FORK.high)
  return [plus(top, aside, -FORK.wide), plus(top, aside, FORK.wide)]
}
export function layFork(to: Relief, view: View, hand: Spot, up: Spot, aside: Spot, part: number): void {
  const neck = plus(hand, up, FORK.neck)
  rod(to, view, plus(hand, up, -FORK.handle), neck, 0.0145, 0.016, WOOD, part)
  prongs(hand, up, aside).forEach((end, nth) => {
    const elbow = plus(plus(neck, up, FORK.high * 0.34), aside, (nth ? 1 : -1) * FORK.wide * 0.92)
    rod(to, view, neck, elbow, 0.0125, 0.0125, WOOD, part + 1 + nth); rod(to, view, elbow, end, 0.0115, 0.0135, WOOD, part + 1 + nth)
    rod(to, view, plus(end, up, -0.02), plus(end, up, -0.012), 0.016, 0.016, RUBBER, part + 1 + nth)
  })
}

// --- The megaphone ---

/** From its mouthpiece, at the top of it, to the wide end of its horn, in meters. */
export const HORN = { long: 0.27, wide: 0.092 }
const HORN_SKIN = turned(
  [
    [0.001, 0], [0.026, 0], [0.027, -0.018], [0.02, -0.024], [0.024, -0.07], [0.035, -0.13], [0.052, -0.19], [0.074, -0.24], [0.092, -0.268],
    [0.094, -0.276], [0.084, -0.272], [0.05, -0.2], [0.001, -0.14],
  ],
  16
)
/** `at` is where he speaks into it, and `way` where it points. */
export function layHorn(to: Relief, view: View, at: Spot, way: Spot, part: number): void {
  const up = times(unit(way), -1), frame = along(at, up, [0, 0, 1])
  to.skin(HORN_SKIN, framed(view, frame), view.scale, part, (a, b, c) => {
    const wide = Math.hypot(a, b)
    return c < -0.262 && wide > 0.08 ? RIM : c > -0.02 ? RIM : c < -0.13 && wide < 0.026 + (-c - 0.13) * 0.36 ? INSIDE : CREAM
  })
  // The handle under it.
  const grip = plus(at, up, -0.1), low = plus(grip, unit(across([0, -1, 0.1], up)), 0.082)
  rod(to, view, grip, low, 0.0125, 0.015, RIM, part + 1)
}

// --- The watering can ---

const CAN_SKIN = turned(
  [
    [0.001, 0.086], [0.05, 0.084], [0.064, 0.074], [0.07, 0.06], [0.071, 0.052], [0.078, 0.048], [0.081, 0.0], [0.084, -0.056], [0.088, -0.062],
    [0.086, -0.072], [0.001, -0.072],
  ],
  16
)
const ROSE_SKIN = turned([[0.001, 0.012], [0.033, 0.012], [0.035, 0.004], [0.012, -0.026], [0.001, -0.026]], 10)
/** Where the water comes out of it, for a can that hangs at `hand` and is tipped by so many degrees. */
export const spoutOf = (hand: Spot, tip: number): Spot => spout(hand, tip).at
function spout(hand: Spot, tip: number): { at: Spot; way: Spot } {
  const { middle, up, ahead } = canAt(hand, tip), way = unit(plus(times(ahead, 0.86), up, 0.52))
  return { at: plus(plus(plus(middle, ahead, 0.075), up, -0.02), way, 0.185), way }
}
function canAt(hand: Spot, tip: number): { middle: Spot; up: Spot; ahead: Spot } {
  const turn = tip * Math.PI / 180, ahead: Spot = [Math.cos(turn), -Math.sin(turn), 0.12], up: Spot = [Math.sin(turn), Math.cos(turn), 0]
  return { middle: plus(hand, up, -0.15), up, ahead: unit(ahead) }
}
export function layCan(to: Relief, view: View, hand: Spot, tip: number, part: number): void {
  const { middle, up, ahead } = canAt(hand, tip), frame = along(middle, up, ahead)
  to.skin(CAN_SKIN, framed(view, frame), view.scale, part, (_, __, c) => Math.abs(c - 0.05) < 0.006 || c < -0.058 ? BRASS : TIN)
  const { at, way } = spout(hand, tip), root = plus(plus(middle, ahead, 0.07), up, -0.03)
  rod(to, view, root, at, 0.0125, 0.0165, TIN, part + 1)
  to.skin(ROSE_SKIN, framed(view, along(at, way, up)), view.scale, part + 2, () => BRASS)
  rod(to, view, plus(plus(middle, ahead, 0.066), up, 0.062), between(root, at, 0.72), 0.006, 0.006, BRASS, part + 3)
  // Its handle goes over the top of it and down its back.
  const bow: Spot[] = Array.from({ length: 9 }, (_, nth) => {
    const t = nth / 8 * Math.PI * 0.94
    return plus(plus(middle, ahead, 0.052 - 0.062 * (1 - Math.cos(t)) - 0.02 * Math.sin(t)), up, 0.07 + Math.sin(t) * 0.09 - (nth > 6 ? 0.05 : 0))
  })
  for (let nth = 1; nth < bow.length; nth += 1) rod(to, view, bow[nth - 1], bow[nth], 0.0085, 0.0085, BRASS, part + 4)
}
const between = (a: Spot, b: Spot, t: number): Spot => plus(a, minus(b, a), t)

// --- His legs, and what he wears on them ---

const WAIST = turned([[0.001, 0.055], [0.098, 0.055], [0.102, 0.03], [0.104, 0.018], [0.108, 0], [0.114, -0.03], [0.001, -0.04]], 16, 0.74)
const LEG = turned([[0.001, 0.015], [0.05, 0.005], [0.064, -0.03], [0.068, -0.08], [0.07, -0.105], [0.074, -0.108], [0.074, -0.128], [0.001, -0.126]], 12)
/** A rubber boot in meters from the ankle: across, ahead, and up. It is flat below, and has a heel. */
const WELLY = skinOf(
  (a, b, c) => Math.max(
    join(egg(a, b, c, [0, 0, 0.055], [0.046, 0.044, 0.105]), egg(a, b, c, [0, 0.05, -0.026], [0.042, 0.092, 0.042]), 0.028), -0.054 - c,
    c - 0.118
  ),
  [0, 0.004, 0.01], 16, 14, 0.24
)
/** From the hip to the ankle, in meters: how long each of the two bones is. */
export const BONES = { thigh: 0.24, shin: 0.225, ankle: 0.055 }
export interface Leg {
  hip: Spot
  knee: Spot
  ankle: Spot
  /** Which way the foot points. */
  toe: Spot
  /** How far his heel is up, in degrees, if the foot stands on the floor. Otherwise it goes along with the shin. */
  heel?: number
}
/** `far` is how far his foot is from his hip, and `ahead` which way his knee goes. */
export function legOf(hip: Spot, ankle: Spot, ahead: Spot, toe: Spot): Leg {
  const { thigh, shin } = BONES, way = minus(ankle, hip), far = Math.min(thigh + shin - 0.002, Math.hypot(...way)), on = unit(way)
  const share = (thigh ** 2 - shin ** 2 + far ** 2) / (2 * far)
  return { hip, knee: plus(plus(hip, on, share), unit(across(ahead, on)), Math.sqrt(Math.max(0, thigh ** 2 - share ** 2))), ankle: plus(hip, on, far), toe }
}
/** From the tip of his boot to his ankle while all of the sole is down, in meters: so far back, and so far up. */
const TIP = { back: 0.085, up: BONES.ankle }
/** A leg that stands on the floor. `foot` is where its ankle is while all of the sole is down, and `heel` how far his heel is up at least, in
 * degrees. Where his hip is too far away it comes up as far as it has to, and the tip of his boot stays where it is. */
export function planted(hip: Spot, foot: Spot, ahead: Spot, toe: Spot, heel = 0): Leg {
  const way = unit([toe[0], 0, toe[2]]), tip = plus(plus(foot, way, TIP.back), [0, -1, 0], TIP.up), most = BONES.thigh + BONES.shin - 0.004
  const ankleAt = (degrees: number): Spot => {
    const [s, c] = [Math.sin(degrees * Math.PI / 180), Math.cos(degrees * Math.PI / 180)]
    return plus(plus(tip, way, TIP.up * s - TIP.back * c), [0, 1, 0], TIP.back * s + TIP.up * c)
  }
  let up = heel
  while (up < 64 && long(minus(hip, ankleAt(up))) > most) up += 2
  return { ...legOf(hip, ankleAt(up), ahead, toe), heel: up }
}
/** Which way the shaft of a boot goes. Rubber gives way a little to the shin that is in it. */
function shaftOf({ knee, ankle, toe, heel }: Leg): Spot {
  const shin = unit(minus(knee, ankle))
  if (heel === undefined) return unit(plus(shin, [0, 1, 0], 0.8))
  const turn = heel * Math.PI / 180
  return unit(plus(plus([0, Math.cos(turn), 0], unit([toe[0], 0, toe[2]]), Math.sin(turn)), shin, 0.2))
}
/** `wears` is where his clothes begin among the stuffs of this picture. */
export function layLegs(to: Relief, view: View, hips: Frame, legs: readonly [Leg, Leg], part: number, wears = DENIM): void {
  const [denim, belt, boot, sole] = [wears, wears + 1, wears + 2, wears + 3]
  to.skin(WAIST, framed(view, hips), view.scale, part, (_, __, c) => c > 0.02 && c < 0.046 ? belt : denim)
  legs.forEach((leg, nth) => {
    const { hip, knee, ankle, toe } = leg, own = part + 1 + nth * 6, up = minus(hip, knee), shaft = shaftOf(leg)
    to.skin(LEG, framed(view, along(hip, up, hips.ahead)), view.scale, own, () => denim)
    rod(to, view, hip, knee, 0.0165, 0.025, 1, own + 1)
    rod(to, view, knee, ankle, 0.0145, 0.02, 1, own + 2)
    to.skin(WELLY, framed(view, along(ankle, shaft, toe)), view.scale, own + 3, (_, b, c) => c < -0.04 && (c < -0.046 || b < -0.01) ? sole : boot)
    // Its upper edge is rolled over.
    const top = plus(ankle, shaft, 0.108)
    rod(to, view, plus(top, shaft, 0.007), plus(top, shaft, -0.007), 0.047, 0.047, boot, own + 4)
  })
}
