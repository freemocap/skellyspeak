import { CLEAR, RAMPS, type Color, type Ramp } from './palette'
import { outline, put, sprite, stamp, type Sprite } from './pixels'

/** What a beetle turns into once it has been understood. They are seen from a little above and fly to the left, the small ones away from
 * the viewer as well, so that both of their wings are to be seen, and the king across the picture. */

/** The color of its wings, what they end in, and what is drawn on them. */
interface Dress { wing: Ramp; edge: Ramp; spot: Color }
const DRESSES: readonly Dress[] = [
  { wing: RAMPS.orange, edge: RAMPS.black, spot: RAMPS.cream[5] }, { wing: RAMPS.sky, edge: RAMPS.indigo, spot: RAMPS.gold[4] },
  { wing: RAMPS.gold, edge: RAMPS.wood, spot: RAMPS.red[3] },
  { wing: RAMPS.pink, edge: RAMPS.violet, spot: RAMPS.gold[4] }, { wing: RAMPS.mint, edge: RAMPS.teal, spot: RAMPS.orange[3] },
  { wing: RAMPS.violet, edge: RAMPS.black, spot: RAMPS.sky[5] },
  { wing: RAMPS.white, edge: RAMPS.grey, spot: RAMPS.orange[3] },
]
export const DRESSED = DRESSES.length
const KINGLY: Dress = {
  wing: RAMPS.red, edge: [RAMPS.black[0], RAMPS.black[1], RAMPS.violet[0], RAMPS.violet[1], RAMPS.violet[2], RAMPS.violet[3]],
  spot: RAMPS.gold[4],
}
const RAD = Math.PI / 180
/** How high its wings are in each picture of one beat, in degrees. They are never seen from their edge, which would be a line. */
const BEATS = { small: [80, 62, 30, 2, -16, 2, 34, 64], king: [76, 58, 2, -20, -28, -12, 50, 70] } as const
export const FLAPS = BEATS.small.length
/** Which way they fly, from across the picture to straight away from the viewer, and from how far above they are seen. */
const VIEWS = { small: { yaw: 66, over: 50 }, king: { yaw: 0, over: 31 } } as const

/** How near a place on a wing is to the edge of an oval on it: along the body toward the head, and outward. */
const oval = (u: number, v: number, cu: number, cv: number, ru: number, rv: number, turn: number): number => {
  const [c, s] = [Math.cos(turn), Math.sin(turn)], [a, b] = [u - cu, v - cv]
  return Math.hypot((a * c + b * s) / ru, (b * c - a * s) / rv)
}

/** `opens` is how far its wings have unfolded since it came out of its beetle. */
export function butterfly(seed: number, flap: number, size = 1, { king = false, opens = 1 }: { king?: boolean; opens?: number } = {}): Sprite {
  const { wing, edge, spot } = king ? KINGLY : DRESSES[seed % DRESSES.length]
  const [width, height] = [Math.round(25 * size), Math.round(28 * size)], art = sprite(width, height)
  const [cx, cy] = [width / 2, height * 0.56]
  const { yaw, over } = VIEWS[king ? 'king' : 'small'], lifts = BEATS[king ? 'king' : 'small'][flap % FLAPS] * RAD
  const [cosY, sinY, cosT, sinT] = [Math.cos(yaw * RAD), Math.sin(yaw * RAD), Math.cos(over * RAD), Math.sin(over * RAD)]
  /** Where a place is in the picture that is so far ahead, so far to its right, and so high. */
  const seen = (ahead: number, right: number, up: number): readonly [number, number] =>
    [cx + (-cosY * ahead + sinY * right) * size, cy - (up * cosT + (sinY * ahead + cosY * right) * sinT) * size]
  const [high, out, step] = [Math.sin(lifts), Math.cos(lifts), 0.36 / size]
  const wings = (near: boolean) => {
    const part = sprite(width, height), light = near ? 0.52 + out * 0.26 + high * 0.08 : 0.4 + out * 0.2 + high * 0.05
    for (let v = 0; v < 11; v += step) for (let u = -8; u < 8; u += step) {
      // The larger one is in front, and the one behind it ends in a small tail.
      const [fore, hind] = king ? [oval(u, v, 2.7, 5, 2.9, 5.2, -0.5), oval(u, v, -2.7, 3.6, 2.6, 4, 0.62)]
        : [oval(u, v, 3, 4.8, 2.7, 5.2, -0.62), oval(u, v, -3.2, 3.2, 2.2, 3.6, 0.7)]
      const far = Math.min(fore, hind), tail = king ? oval(u, v, -5.6, 7.4, 0.8, 1.7, 0.9) : 9
      if (far > 1 && tail > 1) continue
      const front = fore < hind
      let tone = tail <= 1 || (king ? far > 0.8 : front && v > 6.6 && far > 0.45) ? edge[near ? 2 : 1]
        : wing[Math.max(1, Math.min(5, Math.round(light * 5 + (0.5 - far) * 1.5)))]
      if (front ? king && Math.hypot(u - 4, v - 7.3) < 0.95 : Math.hypot(u + 3.4, v - (king ? 4.9 : 3.9)) < (king ? 1.15 : 1)) tone = spot
      if (king && front && Math.hypot(u - 2.6, v - 4.6) < 1.5) tone = Math.hypot(u - 2.6, v - 4.6) < 0.8 ? edge[0] : RAMPS.gold[5]
      if (king && far > 0.62 && far < 0.7) tone = RAMPS.gold[near ? 4 : 2]
      const reach = v * opens, [x, y] = seen(u * (0.6 + opens * 0.4), (near ? -1 : 1) * reach * out, reach * high)
      put(part, Math.floor(x), Math.floor(y), tone)
    }
    fill(part); outline(part, king ? edge[0] : edge[1]); stamp(art, part, 0, 0)
  }
  wings(false)
  const body = sprite(width, height), thick = Math.max(1.4, 1.7 * size)
  for (let t = 0; t <= 1; t += 0.05 / size) {
    const [x, y] = seen(4.2 - t * 8.4, 0, 0)
    const wide = Math.max(1, Math.round(thick * Math.sin(Math.min(1, t * 2.6 + 0.25) * Math.PI / 2) * (1 - Math.max(0, t - 0.3) * 0.9)))
    for (let b = 0; b < wide; b += 1) for (let a = 0; a < (king ? 1 : wide); a += 1) {
      put(body, Math.floor(x) + a, Math.floor(y - wide / 2) + b, a + b === 0 ? RAMPS.wood[4] : RAMPS.wood[2])
    }
  }
  // Two thin feelers, with a dot at each end.
  for (const side of [-1, 1]) for (let t = 0; t <= 1; t += 0.12 / size) {
    const [x, y] = seen(4 + t * 3, side * t * 1.7, t ** 0.7 * 2.4)
    put(body, Math.floor(x), Math.floor(y), t > 0.84 ? RAMPS.gold[4] : RAMPS.black[1])
  }
  if (king) outline(body, RAMPS.black[0])
  stamp(art, body, 0, 0)
  wings(true)
  return art
}
/** Closes the gaps that a wing has which is seen aslant. */
function fill(part: Sprite): void {
  const { width, height, data } = part
  for (let y = 1; y < height - 1; y += 1) for (let x = 1; x < width - 1; x += 1) {
    const n = y * width + x
    if (data[n] === CLEAR && data[n - 1] !== CLEAR && data[n + 1] !== CLEAR && (data[n - width] !== CLEAR || data[n + width] !== CLEAR)) data[n] = data[n - 1]
  }
}
