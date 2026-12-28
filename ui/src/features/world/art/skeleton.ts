import { RAMPS, color, type Color } from './palette'
import { across, bandOf, between, cross, egg, inFrame, join, minus, plus, skinOf, times, unit, type Frame, type Relief, type Skin, type Spot, type Stuff } from './solid'

/** The great Skelly, as he is on the icon of the app: a big round head that is always turned a little aside,
 * a red star over the eye that is nearer, and a mouth that laughs. He is drawn from nothing but where his
 * joints are, so that whatever moves them, be it a recording of somebody, moves him. */

const [BONE, DARK, CLOTH, STAR] = [1, 2, 3, 4]
const INK = color('0a1226')
export const STUFFS: readonly (Stuff | null)[] = [
  null,
  { tones: ['43838c', '64a5aa', '84bec0', '9dd0cf', 'bfe6e0'].map(tone => color(tone)), line: INK },
  { tones: [INK], line: INK, flat: true },
  { tones: RAMPS.red.slice(1, 5), line: RAMPS.red[0] },
  { tones: [color('c23450'), color('e0485b'), color('ff7d80')], line: INK },
]
/** What the world throws back at him. */
export const SHINING: Color = color('d3f4ff')

// --- The head, in halves of its height ---

const EYE = { at: [0.46, -0.35], size: [0.26, 0.31] } as const
/** The star reaches from his forehead to his teeth, and two small ones twinkle behind it. */
const STARS: readonly { at: Spot; high: number; wide: number }[] = [
  { at: [EYE.at[0], 1.02, EYE.at[1]], high: 0.7, wide: 0.38 }, { at: [0.84, 0.6, 0.05], high: 0.22, wide: 0.15 }, { at: [0.86, 0.56, -0.78], high: 0.26, wide: 0.15 },
]
const HINGE: Spot = [0, 0.06, -0.81]
/** How far the jaw is open on the icon. */
const LAUGH = 0.2

const cranium = (a: number, b: number, c: number): number => {
  const side = Math.abs(a)
  let away = egg(side, b, c, [0, 0, 0], [1, 1.2, 0.93])
  away = join(away, egg(side, b, c, [0, -0.3, -0.42], [0.7, 0.72, 0.5]), 0.2)
  away = join(away, egg(side, b, c, [0, 0.4, -0.52], [0.84, 0.72, 0.56]), 0.22)
  away = join(away, egg(side, b, c, [0.58, 0.64, -0.26], [0.34, 0.34, 0.34]), 0.22)
  away = join(away, egg(side, b, c, [0.62, 0.6, -0.82], [0.25, 0.27, 0.2]), 0.16)
  away = join(away, egg(side, b, c, [0.76, 0.2, -0.74], [0.1, 0.42, 0.09]), 0.08)
  away = join(away, egg(side, b, c, [0, 0.56, -1.12], [0.5, 0.54, 0.44]), 0.1)
  // Its lower edge goes up toward the ears, which makes it a smile.
  const back = Math.max(0, Math.min(1, (0.86 - b) / 0.5))
  return Math.max(away, -1.4 + 0.42 * back * back * (3 - 2 * back) - c)
}
const HEAD = skinOf(cranium, [0, 0.2, -0.4], 88, 60, 1.9)

/** From one ear down and around the chin to the other: where, how far up and down, and how thick. */
const JAW: readonly [Spot, number, number][] = [
  [[0.71, 0.08, -0.78], 0.1, 0.07], [[0.72, 0.11, -0.94], 0.2, 0.08], [[0.72, 0.17, -1.16], 0.27, 0.09], [[0.69, 0.27, -1.36], 0.27, 0.1],
  [[0.6, 0.43, -1.52], 0.24, 0.11], [[0.46, 0.62, -1.65], 0.23, 0.12], [[0.28, 0.78, -1.75], 0.24, 0.13], [[0.1, 0.86, -1.81], 0.25, 0.14],
]
const CHIN = bandOf([...JAW, ...[...JAW].reverse().map(([[a, b, c], high, thick]): (typeof JAW)[number] => [[-a, b, c], high, thick])].map(([at, high, thick], nth, all) => {
  const way = unit(minus(all[Math.min(all.length - 1, nth + 1)][0], all[Math.max(0, nth - 1)][0]))
  // Outward is away from the middle of his mouth, and up is at right angles to both.
  const out = unit(across(unit([at[0], Math.max(0, at[1] - 0.2) * 1.2, 0]), way))
  return { at: minus(at, HINGE), high: times(cross(way, out), high), thick: times(out, thick) }
}))
/** What is behind his teeth. */
const MOUTH = skinOf((a, b, c) => egg(a, b, c, [0, 0, 0], [0.56, 0.62, 0.42]), [0, 0, 0], 24, 16, 1)

export interface Face {
  /** How far his mouth is open: nothing, or as on the icon at one. */
  open: number
  /** How far his eyes are closed from above, and from below when he is glad. */
  lid: number
  glad: number
  /** How large each of his stars shines. */
  stars: readonly [number, number, number]
}

const slit = (a: number, c: number): boolean => {
  const t = Math.max(0, Math.min(1, (-0.64 - c) / 0.27))
  return (Math.abs(a) - 0.035 - t * 0.085) ** 2 + (c + 0.64 + t * 0.27) ** 2 < (0.034 + t * 0.03) ** 2
}
const socket = (a: number, c: number, { lid, glad }: Face): boolean => {
  const [x, z] = [(Math.abs(a) - EYE.at[0]) / EYE.size[0], (c - EYE.at[1]) / EYE.size[1]]
  if (z > 1 - lid * 1.9 || z < -1 + glad * 1.25 * (1 - x * x * 0.8)) return false
  return Math.abs(x) ** 2.5 + Math.abs(z) ** 2.5 < 1
}
const sized = (frame: Frame, size: number): Frame => ({ at: frame.at, right: times(frame.right, size), ahead: times(frame.ahead, size), up: times(frame.up, size) })

/** His head, `size` pixels for each half of its height. */
function drawHead(to: Relief, head: Frame, size: number, face: Face, part: number): void {
  to.skin(HEAD, head, size, part, (a, b, c) => b > 0.25 && (socket(a, c, face) || slit(a, c)) ? DARK : BONE)
  const turn = (face.open - 1) * LAUGH
  const [c, s] = [Math.cos(turn), Math.sin(turn)]
  const jaw: Frame = { at: inFrame(sized(head, size), HINGE), right: head.right, ahead: plus(times(head.ahead, c), head.up, -s), up: plus(times(head.up, c), head.ahead, s) }
  to.skin(CHIN, jaw, size, part + 1, () => BONE)
  const half = (turn + LAUGH) / 2
  to.skin(MOUTH, { ...jaw, at: inFrame(sized({ ...head, at: jaw.at }, size), [0, 0.36 - half * 0.2, -0.42 - half * 0.5]) }, size, part + 1, () => DARK)
  STARS.forEach(({ at, high, wide }, nth) => to.star(inFrame(sized(head, size), at), wide * size * face.stars[nth], high * size * face.stars[nth], size * 0.6, STAR, part))
}

// --- The rest of him, in meters ---

/** From the knuckle to the tip, the thumb first. */
export type Fingers = readonly (readonly [Spot, Spot, Spot, Spot])[]
export interface Arm { shoulder: Spot; elbow: Spot; wrist: Spot; fingers: Fingers }
/** Where all of him is. Up is up here, and the viewer looks at him from where `z` grows. */
export interface Body {
  head: Frame
  /** In the middle of his ribs, and where his hips would be: nobody sees that far down. */
  chest: Frame
  hips: Frame
  right: Arm
  left: Arm
  /** Along the loose end of his scarf. */
  tail: readonly Spot[]
}
/** Half as high as his head is: it is as large on him as on the icon. */
export const HALF_HEAD = 0.116
const NECK: Spot = [0, -0.035, 0.155]

const RIBS: readonly { up: number; wide: number; deep: number; round: number }[] = [
  { up: 0.112, wide: 0.066, deep: 0.056, round: 1 }, { up: 0.074, wide: 0.1, deep: 0.08, round: 1 }, { up: 0.034, wide: 0.122, deep: 0.096, round: 1 },
  { up: -0.007, wide: 0.132, deep: 0.103, round: 1 }, { up: -0.049, wide: 0.132, deep: 0.102, round: 0.86 }, { up: -0.092, wide: 0.122, deep: 0.094, round: 0.74 },
]
const soft = (t: number) => { const s = Math.max(0, Math.min(1, t)); return s * s * (3 - 2 * s) }

/** Where `at` is in the picture, `scale` pixels for each meter. */
export interface View { x: number; y: number; scale: number }
export const seen = ({ x, y, scale }: View, [a, b, c]: Spot): Spot => [x + a * scale, y - b * scale, c * scale]
const seenFrame = (view: View, { at, right, ahead, up }: Frame): Frame => {
  const down = ([a, b, c]: Spot): Spot => [a, -b, c]
  return { at: seen(view, at), right: down(right), ahead: down(ahead), up: down(up) }
}

/** Where the star is that he has for an eye. */
export const starOf = (body: Body, view: View): Spot => seen(view, inFrame(sized(body.head, HALF_HEAD), STARS[0].at))

/** Puts all of him into a relief. His ribs and his back are the parts up to the number that comes back. */
export function drawBody(to: Relief, body: Body, view: View, face: Face): number {
  const { scale } = view
  const middle = body.chest.at[2]
  let part = 2
  const rod = (a: Spot, b: Spot, thick: number, knob = thick, stuff = BONE, lit = 1) => to.rod(seen(view, a), seen(view, b), Math.max(1, thick * scale), Math.max(1, knob * scale), stuff, part, lit)
  drawHead(to, seenFrame(view, body.head), HALF_HEAD * scale, face, 1)

  // His back, from the neck to the hips, and the ribs around it.
  const { chest, hips } = body
  const spine = [inFrame(chest, [0, -0.07, 0.15]), inFrame(chest, [0, -0.09, 0.02]), inFrame(chest, [0, -0.065, -0.13]), inFrame(hips, [0, -0.035, -0.02])]
  for (let nth = 0; nth <= 17; nth += 1) {
    part += 1
    const t = nth / 17 * 3
    const from = Math.min(2, Math.floor(t))
    const at = between(spine[from], spine[from + 1], t - from)
    const side = times(chest.right, 0.014)
    rod(plus(at, side), minus(at, side), 0.0155, 0.0155, BONE, 0.8)
  }
  const top = inFrame(chest, [0, -0.045, 0.2])
  const skull = inFrame(sized(body.head, HALF_HEAD), [0, -0.12, -0.75])
  for (let nth = 0; nth < 4; nth += 1) { part += 1; const at = between(top, skull, nth / 3); const side = times(chest.right, 0.012); rod(plus(at, side), minus(at, side), 0.0165) }
  for (const { up, wide, deep, round } of RIBS) for (const side of [1, -1]) {
    part += 1
    const on = (nth: number) => {
      const turn = nth / 12 * Math.PI * round
      return inFrame(chest, [side * wide * Math.sin(turn) ** 0.85, 0.008 - deep * Math.cos(turn), up + 0.034 * Math.cos(turn) + 0.03 * soft((turn - 2.2) / 0.9)])
    }
    for (let nth = 0; nth < 12; nth += 1) {
      const [a, b] = [on(nth), on(nth + 1)]
      rod(a, b, 0.0088, 0.0088, BONE, 0.42 + 0.58 * soft(((a[2] + b[2]) / 2 - middle + 0.075) / 0.11))
    }
  }
  part += 1
  rod(inFrame(chest, [0, 0.062, 0.122]), inFrame(chest, [0, 0.108, -0.035]), 0.0135, 0.0165)
  const trunk = part
  for (const arm of [body.right, body.left]) {
    part += 1
    rod(inFrame(chest, [arm === body.right ? 0.018 : -0.018, 0.06, 0.135]), arm.shoulder, 0.0095, 0.0125)
    part += 1
    rod(arm.shoulder, arm.elbow, 0.0135, 0.022)
    drawForearm(arm)
  }
  function drawForearm({ elbow, wrist, fingers }: Arm): void {
    // Two bones, side by side.
    const way = unit(minus(wrist, elbow))
    const apart = times(unit(across(minus(fingers[1][0], fingers[4][0]), way)), 0.011)
    part += 1
    rod(minus(elbow, times(apart, 0.7)), minus(wrist, apart), 0.0085, 0.0125)
    part += 1
    rod(plus(elbow, apart, 0.7), plus(wrist, apart), 0.0095, 0.014)
    part += 1
    rod(wrist, between(wrist, fingers[2][0], 0.28), 0.019)
    fingers.forEach((joints, nth) => {
      const thin = nth === 4 ? 0.86 : 1
      if (nth) rod(wrist, joints[0], 0.0078 * thin, 0.0112 * thin)
      else rod(between(wrist, joints[0], 0.3), joints[0], 0.0085, 0.011)
      part += 1
      for (let joint = 0; joint < 3; joint += 1) rod(joints[joint], joints[joint + 1], [0.0082, 0.0074, 0.0062][joint] * thin, [0.0112, 0.0096, 0.0074][joint] * thin)
    })
  }

  // The scarf, around his neck and away behind him.
  part += 1
  const cloth = (turn: number): Spot => inFrame(chest, [Math.sin(turn) * 0.092, NECK[1] + Math.cos(turn) * 0.09, NECK[2] + 0.03 - Math.cos(turn) * 0.03])
  for (let nth = 0; nth < 28; nth += 1) rod(cloth(nth / 28 * Math.PI * 2), cloth((nth + 1) / 28 * Math.PI * 2), 0.036 + Math.sin(nth * 2.2) * 0.003, 0.036, CLOTH, 0.84 + Math.sin(nth * 1.7 + 1) * 0.16)
  part += 1
  if (body.tail.length > 1) to.skin(ribbon(body.tail.map(at => seen(view, at)), 0.043 * scale), { at: [0, 0, 0], right: [1, 0, 0], ahead: [0, 1, 0], up: [0, 0, 1] }, 1, part, () => CLOTH)
  return trunk
}

/** A strip of cloth along a line. */
function ribbon(line: readonly Spot[], wide: number): Skin {
  const rows = line.length
  const [spots, facing, corners] = [new Float32Array(rows * 6), new Float32Array(rows * 6), new Uint16Array((rows - 1) * 6)]
  line.forEach((at, nth) => {
    const way = unit(minus(line[Math.min(rows - 1, nth + 1)], line[Math.max(0, nth - 1)]))
    const half = wide * (1 - nth / rows * 0.25)
    const over = unit(across([0, 1, 0.25], way))
    let face = cross(way, over)
    if (face[2] < 0) face = times(face, -1)
    spots.set(plus(at, over, -half), nth * 6); spots.set(plus(at, over, half), nth * 6 + 3)
    facing.set(unit(plus(face, over, -0.45)), nth * 6); facing.set(unit(plus(face, over, 0.45)), nth * 6 + 3)
    if (nth) corners.set([nth * 2 - 2, nth * 2 - 1, nth * 2, nth * 2, nth * 2 - 1, nth * 2 + 1], (nth - 1) * 6)
  })
  return { spots, facing, corners }
}
