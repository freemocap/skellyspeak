import {
  BUILDS, INKS, KINGS, belly, dome, eye, inside, layered, legsOf, neckOf, shell, skullOf, trimmed, trunkOf, whole, type Part, type Pose,
  type Written,
} from './beetles'
import { LETTERS } from './letters'
import { RAMPS, color } from './palette'
import { disc, fromRows, outline, put, sprite, stamp, type Sprite } from './pixels'

/** The king of the beetles, who comes last: as large as three of them, in ermine, with a mustache that he is proud of and a crown that is
 * too small for him. All the words that nobody has understood tonight are on his back. */

const FUR = { light: RAMPS.white[5], soft: RAMPS.white[4], shade: RAMPS.white[2], edge: color('2c2a4a') }

const CROWN = ['r....g....r', 'g...ggg...g', 'gg..gGg..gg', 'gGg.gGg.gGg', 'GGGgGGGgGGG', 'GGrGGbGGrGG', 'dDDDDDDDDDd']
/** His crown, by itself: it comes off when he does. */
export function crownOf(): Sprite {
  const { gold } = RAMPS, art = sprite(CROWN[0].length + 2, CROWN.length + 2)
  stamp(art, fromRows(CROWN, { g: gold[5], G: gold[4], D: gold[3], d: gold[2], r: RAMPS.red[3], b: RAMPS.cobalt[4] }), 1, 1)
  outline(art, gold[0])
  return art
}

/** Rows of writing on his back, the largest in the middle. */
export function written(half: number, high: number): Written[] {
  const one = (nth: number, far: number, up: number, large: boolean): Written => {
    const { small, large: big } = LETTERS[(nth * 7 + 3) % LETTERS.length]
    return { rows: large ? big : small, x: far * half, y: dome(far) * high * up, tone: INKS[nth % INKS.length] }
  }
  return [
    one(1, -0.62, 0.3, false), one(2, -0.34, 0.58, true), one(3, -0.18, 0.2, false), one(4, 0.06, 0.52, true), one(5, 0.28, 0.2, false),
    one(6, 0.42, 0.55, true), one(8, 0.68, 0.3, false),
  ]
}

export interface Bearing extends Pose {
  /** How far his crown has jumped up from his head, and how far it has slipped aside, in pixels. There is none once it has come off. */
  crown: readonly [up: number, aside: number] | null
  /** His feelers hold on to something, and are not drawn with his head. */
  grips?: boolean
}

export function kingBody(pose: Pose): Part {
  const { half, high } = BUILDS.king, { shell: paint, body } = KINGS, trunk = trunkOf('king', pose, body[0]), { art, cx, ground, floor, layer } = trunk
  // He wears boots, with a cuff of gold.
  const boot = (part: Sprite, x: number, y: number, far: boolean) => {
    for (let b = -4; b <= 2; b += 1) for (let a = b < 0 ? -1 : -5; a < 6; a += 1) if (!(b === 0 && a === -5)) {
      put(part, x + a, y + b, b === -4 ? RAMPS.gold[far ? 2 : 4] : RAMPS.black[far ? 1 : b === 2 ? 1 : a < 1 ? 4 : 2])
    }
  }
  const legs = (far: boolean) => { const into = legsOf(trunk, 'king', pose, far, body, 5, boot); outline(into, body[0]); stamp(art, into, 0, 0) }
  legs(true)
  layer(part => belly(part, trunk, half, 5 + pose.fat * 7, body, 9))
  if (pose.opens > 0) layer(part => inside(part, trunk, half, high, body))
  layer(part => shell(part, cx, floor, half, high * (1 + pose.fat * 0.05), paint, pose.bare ? [] : written(half, high), pose.opens), paint[0])
  // A band of gold runs around the edge of it.
  if (pose.opens === 0) for (let x = Math.round(cx - half * 0.97); x < cx + half * 0.97; x += 1) {
    put(art, x, floor - 2, RAMPS.gold[x % 7 === 0 ? 5 : 3]); put(art, x, floor - 1, RAMPS.gold[x % 7 === 0 ? 4 : 2])
  }
  legs(false)
  // His collar is of ermine, with its black tails in two rows.
  const on = (t: number) => [cx - half * (0.7 + 0.12 * Math.sin(t * Math.PI)), floor - high * 0.86 + t * high * 0.92] as const
  layer(
    part => {
      for (let nth = 0; nth < 8; nth += 1) {
        const [x, y] = on(nth / 7)
        disc(part, x, y, 6.4, 5.2, FUR.shade); disc(part, x - 1, y - 0.8, 5.4, 4.2, FUR.soft)
        disc(part, x - 1.6, y - 1.6, 3.4, 2.6, FUR.light)
      }
    },
    FUR.edge
  )
  for (let nth = 0; nth < 9; nth += 1) {
    const [x, y] = on(0.04 + nth * 0.115), left = Math.round(x) + (nth % 2 ? 2 : -4)
    for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1], [0, 2]]) put(art, left + a, Math.round(y) + b, RAMPS.black[b === 2 ? 2 : 0])
  }
  return trimmed({ art, x: cx, y: ground })
}

export function kingHead(pose: Bearing): Part {
  const { head } = BUILDS.king, { body } = KINGS, art = sprite(68, 74), layer = layered(art, body[0]), [hx, hy] = [38, 46], { look } = pose
  const feeler = (far: boolean) => layer(part => {
    let [x, y, turn] = [hx - head * (far ? 0.62 : 0.4), hy - head * 0.72, -Math.PI / 2 + (far ? -0.55 : -0.1) + pose.feelers * 0.6]
    for (let nth = 0; nth < (far ? 19 : 25); nth += 1) {
      put(part, Math.round(x), Math.round(y), body[far ? 3 : 4]); put(part, Math.round(x) + 1, Math.round(y), body[far ? 2 : 3])
      x += Math.cos(turn); y += Math.sin(turn); turn -= 0.01 + nth * (far ? 0.012 : 0.009)
    }
    disc(part, Math.round(x), Math.round(y), 2, 2, RAMPS.gold[4])
  })
  if (!pose.grips) { feeler(true); feeler(false) }
  layer(part => skullOf(part, hx, hy, head, 1.06, body))
  const wide = look === 'wide'
  eye(art, hx - head * 0.66, hy - head * 0.2, 8, wide ? 15 : 13, look, pose.gaze, 1, body[2], body[0])
  eye(art, hx + head * 0.16, hy - head * 0.2, wide ? 15 : 13, wide ? 16 : 14, look, pose.gaze, -1, body[2], body[0])
  // White brows, which go up when he is surprised and together when he is not amused.
  for (const [from, long, slope] of [[hx - head * 0.96, 8, 1], [hx - head * 0.2, 13, -1]] as const) for (let a = 0; a < long; a += 1) {
    const [x, y] = [
      Math.round(from) + a,
      Math.round(hy - head * 0.62 - (wide ? 4 : 0) + (look === 'cross' ? (slope > 0 ? a : long - a) * 0.3 : Math.abs(a - long / 2) * 0.2)),
    ]
    put(art, x, y - 1, FUR.edge); put(art, x, y, FUR.light); put(art, x, y + 1, FUR.soft)
  }
  const [mx, my] = [hx - head * 0.42, hy + head * 0.44], opens = Math.round(pose.bites * 6)
  if (opens > 0) for (let y = 0; y <= opens; y += 1) for (let x = -5; x < 6; x += 1) if (!(y === opens && Math.abs(x) > 3)) {
    put(art, Math.round(mx) + x, Math.round(my) + 3 + y, y > opens - 2 ? RAMPS.red[3] : RAMPS.red[0])
  }
  layer(part => {
    for (const side of [-1, 1]) for (let nth = 0; nth < 15; nth += 1) {
      const t = nth / 14, x = mx + side * (1.5 + t * (side < 0 ? 11 : 13))
      const y = my + 2 + Math.sin(t * Math.PI * 0.9) * 3 - (t > 0.62 ? (t - 0.62) * 17 : 0), r = 3.4 * (1 - t * 0.72)
      disc(part, x, y, r, r, FUR.soft); disc(part, x - 0.5, y - 0.8, r * 0.62, r * 0.55, FUR.light)
    }
  }, FUR.edge)
  if (pose.crown) {
    const crown = crownOf()
    stamp(art, crown, Math.round(hx - crown.width / 2 + 1 + pose.crown[1]), Math.round(hy - head * 0.98 - crown.height + 3 - pose.crown[0]))
  }
  return trimmed({ art, x: hx, y: hy })
}
export const king = (pose: Bearing): Part => whole(kingBody(pose), kingHead(pose), neckOf('king', pose))
