import { hash2 } from '../../../domain/world/noise'
import { trimmed } from './beetles'
import { CLEAR, RAMPS, color, type Color, type Ramp } from './palette'
import { put, type Sprite } from './pixels'
import { RAD, along, around, ball, bell, cup, leaf, painter, rays, rest, stem, upward, type Painter, type Shape, type Spot } from './plant-parts'

/** What grows in the garden, from a seed to a flower. Each kind is a rule for stems, leaves and blossoms, so it can be drawn small for a bed
 * and large for a pot, with pixels of the same size. */

export interface Grown {
  art: Sprite
  /** Where it comes out of the earth. */
  x: number
  y: number
  /** The middle of its largest flower. */
  top: { x: number; y: number }
}
/** So many leaves there are on one that nobody has eaten of, and so many steps it takes to a flower. */
export const [LEAVES, BLOOMS] = [3, 4]

const tones = (list: string): Ramp => list.split(' ').map(tone => color(tone)) as unknown as Ramp
const GREEN = {
  fresh: RAMPS.leaf, deep: RAMPS.oak, blue: tones('17363a 27554f 3f7c68 65a583 9bcb9c cfebbd'),
  gray: tones('2f3d45 4c6460 6f8c7c 98b29a c3d3b6 e6ecd3'),
} as const
const EARTH = RAMPS.dirt

interface Kind {
  green: Ramp; petals: readonly Ramp[]
  /** All of it from the second step on. `s` is that step, `on` says how a leaf is: whole, eaten, or not grown yet. */
  grows: (paint: Painter, s: number, on: (nth: number) => 'whole' | 'eaten' | null, petals: Ramp, green: Ramp, seed: number) => Spot
}
/** Puts one of its three leaves there, or what is left of it. */
function one(
  paint: Painter, how: 'whole' | 'eaten' | null, from: Spot, turn: number, long: number, wide: number, green: Ramp, shape: Shape, bends: number
): void {
  if (how === 'whole') leaf(paint, from, turn, long, wide, green, shape, bends)
  else if (how === 'eaten') rest(paint, from, turn, green, Math.min(12, long), wide)
}

const KINDS: readonly Kind[] = [
  { // A sunflower.
    green: GREEN.fresh, petals: [RAMPS.gold, tones('5a1f1c 8c3420 c4582a ea8a35 f8b955 fde39a')],
    grows(paint, s, on, petals, green) {
      const line = upward([0, 0, 15, 26, 33][s], 1.4), size = [0, 0, 0.8, 1, 1.12][s]
      stem(paint, line, 1.9, green)
      one(paint, on(2), along(line, 0.24), 158, 11 * size, 4.4 * size, green, 'heart', 40)
      one(paint, on(1), along(line, 0.42), 24, 11 * size, 4.4 * size, green, 'heart', 42)
      one(paint, on(0), along(line, 0.66), 146, 8.4 * size, 3.4 * size, green, 'heart', 38)
      const top = line[line.length - 1]
      if (s === 2) { leaf(paint, top, 66, 6, 2, green); leaf(paint, top, 116, 6, 2, green) }
      if (s === 3) {
        ball(paint, [top[0], top[1] + 2], 4.6, 4.2, green, petals); leaf(paint, [top[0] - 1, top[1]], 128, 5, 1.6, green)
        leaf(paint, [top[0] + 1, top[1]], 50, 5, 1.6, green)
      }
      if (s === 4) {
        const heart = tones('2a1420 472230 6e3a30 94562f b97a3a d8a45a')
        rays(paint, [top[0] - 0.5, top[1] + 4], 10.6, petals, 15, { heart, inner: 0.46, sharp: 0.75, flat: 0.94 })
      }
      return [top[0], top[1] + 4]
    },
  },
  { // A tulip.
    green: GREEN.blue, petals: [RAMPS.red, RAMPS.pink, tones('6d3d1c a86a1e e0a32c f8cf4a fdea8c fffbdc'), RAMPS.violet],
    grows(paint, s, on, petals, green) {
      const line = upward([0, 0, 9, 20, 27][s], 1), size = [0, 0, 0.72, 0.94, 1.05][s]
      one(paint, on(2), [-1, 0], 116, 21 * size, 2.7, green, 'blade', -34); one(paint, on(1), [1, 0], 62, 22 * size, 2.7, green, 'blade', -30)
      if (s > 2) stem(paint, line, 1.7, green)
      one(paint, on(0), [0.4, 0], 88, 15 * size, 2.5, green, 'blade', 26)
      const top = line[line.length - 1]
      if (s === 3) cup(paint, [top[0], top[1] - 0.5], 6, 9, petals, 0)
      if (s === 4) cup(paint, [top[0], top[1] - 1], 11.5, 12.5, petals, 0.62)
      return [top[0], top[1] + 5]
    },
  },
  { // Daisies.
    green: GREEN.deep, petals: [RAMPS.white, tones('5b3350 8d4a6e c276a0 eba6c4 f9d3e2 fff4f8')],
    grows(paint, s, on, petals, green) {
      one(paint, on(2), [-1, 0.5], 152, 11, 2.6, green, 'jagged', 18); one(paint, on(1), [1, 0.5], 28, 11, 2.6, green, 'jagged', 18)
      const heads = [[-8, 0.62], [8.4, 0.78], [0.5, 1]] as const, tall = [0, 0, 8, 19, 26][s]
      let top: Spot = [0, tall]
      for (const [x, share] of heads) {
        const line = Array.from({ length: 11 }, (_, nth): Spot => { const t = nth / 10; return [x * t ** 1.4, tall * share * t] }), end = line[10]
        if (s > 2) stem(paint, line, 1.1, green)
        if (s === 3) ball(paint, [end[0], end[1] + 1.4], 2.7, 2.6, green, petals)
        if (s === 4) rays(paint, [end[0], end[1] + 1.5], share === 1 ? 6.8 : 5.6, petals, 11, { heart: RAMPS.gold, inner: 0.36, sharp: 0.42, flat: 0.9 })
        if (share === 1) top = [end[0], end[1] + 1.5]
      }
      one(paint, on(0), [0, 1], 84, s === 2 ? 11 : 8, 2.4, green, 'jagged', 12)
      return top
    },
  },
  { // A poppy.
    green: GREEN.gray, petals: [tones('4a0f1c 8a1a24 c93028 ee5638 fb8a5c ffc79c'), tones('57254c 8c3d78 bd62a4 de8fc4 f3bcdc fde4f1')],
    grows(paint, s, on, petals, green) {
      one(paint, on(2), [-0.6, 0.4], 144, 13, 3.6, green, 'jagged', 26); one(paint, on(1), [0.8, 0.4], 34, 13, 3.6, green, 'jagged', 26)
      const tall = [0, 0, 9, 24, 28][s]
      const line = Array.from({ length: 15 }, (_, nth): Spot => {
        const t = nth / 14
        return s === 3 ? [t < 0.72 ? t * 2 : 1.44 + (t - 0.72) * 17, t < 0.8 ? tall * t / 0.8 : tall - (t - 0.8) * 20] : [Math.sin(t * 2.4) * 2.2, tall * t]
      })
      if (s > 2) stem(paint, line, 1.1, green)
      const second = Array.from({ length: 9 }, (_, nth): Spot => { const t = nth / 8; return [-7 * t ** 1.3, tall * 0.6 * t] })
      if (s > 2) { stem(paint, second, 1, green); ball(paint, [second[8][0], second[8][1] + 1.4], 2.2, 2.8, green, s === 4 ? petals : null) }
      one(paint, on(0), [0.2, 1], 82, s === 2 ? 13 : 8, 3, green, 'jagged', 18)
      const top = line[line.length - 1]
      if (s === 3) ball(paint, [top[0], top[1] - 1.6], 2.7, 3.6, green)
      if (s === 4) {
        around(paint, petals[0], [top[0], top[1] + 3], 9.6, (x, y) => {
          const [a, b] = [x / 9.4, y / 6.6], far = Math.hypot(a, b), way = Math.atan2(b, a), edge = 0.9 + 0.1 * Math.sin(way * 7) + 0.05 * Math.sin(way * 13)
          if (far > edge) return CLEAR
          if (Math.hypot(x / 2.6, (y - 0.4) / 2) < 1) return RAMPS.black[Math.hypot(x + 0.8, y - 1) < 1 ? 3 : 1]
          const dotted = (Math.floor((x + 20) * paint.k) + Math.floor((y + 20) * paint.k)) % 2
          if (Math.hypot(x / 3.6, (y - 0.4) / 2.9) < 1) return dotted ? RAMPS.black[0] : petals[2]
          const fold = Math.abs(((way / Math.PI * 2 + 4.35) % 1) - 0.5) > 0.455 && far > 0.4
          return petals[fold ? 1 : b - a * 0.6 > 0.44 ? 5 : b - a * 0.5 > 0 ? 4 : far > 0.72 ? 3 : 2]
        })
      }
      return [top[0], top[1] + 3]
    },
  },
  { // Bellflowers along a stem that bows to them.
    green: GREEN.deep, petals: [RAMPS.indigo, RAMPS.violet, RAMPS.white],
    grows(paint, s, on, petals, green) {
      one(paint, on(2), [-1, 0], 122, 17, 2.2, green, 'blade', 24); one(paint, on(1), [1, 0], 48, 17, 2.2, green, 'blade', 24)
      const tall = [0, 0, 12, 26, 32][s]
      const line = Array.from({ length: 19 }, (_, nth): Spot => {
        const t = nth / 18
        return [-3 * Math.sin(t * 2.2) + (t > 0.55 ? (t - 0.55) ** 1.5 * 46 : 0), tall * Math.sin(Math.min(1, t * 1.06) * Math.PI * 0.62) / 0.95]
      })
      if (s > 2) stem(paint, line, 1.3, green)
      one(paint, on(0), [0, 0.6], 92, s === 2 ? 19 : 12, 2, green, 'blade', 20)
      const bells = s === 4 ? [[0.5, 6.4], [0.64, 7.4], [0.8, 7], [0.97, 5.8]] : s === 3 ? [[0.66, 3.4], [0.82, 3], [0.98, 2.6]] : []
      for (const [t, size] of bells) {
        const from = along(line, t)
        if (s === 3) ball(paint, [from[0] + 0.4, from[1] - 2], 1.7, 2.4, petals)
        else bell(paint, [from[0] + (t < 0.55 ? -2.4 : 0.8), from[1] - 0.6], size, petals)
      }
      return along(line, 0.72)
    },
  },
  { // A rose.
    green: GREEN.deep, petals: [RAMPS.pink, tones('45101f 7a1a2c b32a3a dd4c50 f58a7c ffc9b4'), tones('6a4020 a56f2e dda446 f4cd72 fce7a8 fff9e2')],
    grows(paint, s, on, petals, green) {
      const line = upward([0, 0, 14, 23, 28][s], -1.8), size = [0, 0, 0.9, 1, 1.05][s]
      stem(paint, line, 1.6, green)
      const three = (nth: number, from: Spot, turn: number) => {
        const how = on(nth), way = turn * RAD, mid: Spot = [from[0] + Math.cos(way) * 4.4 * size, from[1] + Math.sin(way) * 4.4 * size]
        if (how === 'eaten') rest(paint, from, turn, green)
        if (how !== 'whole') return
        stem(paint, [from, mid], 0.9, green)
        for (const aside of [58, -58]) leaf(paint, mid, turn + aside, 5.6 * size, 2.3 * size, green)
        leaf(paint, mid, turn, 7 * size, 2.6 * size, green)
      }
      three(2, along(line, 0.2), 162); three(1, along(line, 0.4), 16); three(0, along(line, 0.68), 150)
      const top = line[line.length - 1]
      if (s === 2) leaf(paint, top, 78, 5, 1.8, green)
      if (s === 3) {
        cup(paint, [top[0], top[1] - 0.5], 5.4, 7.6, petals, 0); leaf(paint, [top[0] - 1, top[1]], 118, 4.6, 1.2, green)
        leaf(paint, [top[0] + 1, top[1]], 62, 4.6, 1.2, green)
      }
      if (s === 4) {
        leaf(paint, [top[0], top[1]], 196, 6, 1.8, green); leaf(paint, [top[0], top[1]], -14, 6, 1.8, green)
        around(paint, petals[0], [top[0], top[1] + 4.4], 8, (x, y) => {
          const [a, b] = [x / 7.6, y / 6.8], far = Math.hypot(a, b), way = Math.atan2(b, a)
          if (far > 0.94 + 0.06 * Math.cos(way * 5 + 0.6)) return CLEAR
          // One petal lies around the other, closer and closer to the middle.
          const turns = (far * 3.1 + way / (Math.PI * 2) + 5) % 1
          return petals[far < 0.16 ? 1 : turns < 0.2 ? 1 : b - a * 0.7 > 0.35 ? 5 : turns > 0.62 ? 4 : b - a * 0.6 > -0.3 ? 3 : 2]
        })
      }
      return [top[0], top[1] + 4.4]
    },
  },
  { // A lily, with spots, and its petals rolled back.
    green: GREEN.fresh, petals: [RAMPS.orange, RAMPS.white, tones('5c1f49 94326c cb5590 ea86ae f8bcd0 fff0f2')],
    grows(paint, s, on, petals, green) {
      const line = upward([0, 0, 15, 25, 30][s], 1.6)
      stem(paint, line, 1.4, green)
      one(paint, on(2), along(line, 0.12), 158, 14, 1.9, green, 'blade', 22)
      one(paint, on(1), along(line, 0.3), 22, 14, 1.9, green, 'blade', 22)
      one(paint, on(0), along(line, 0.52), 150, 12, 1.8, green, 'blade', 24)
      const top = line[line.length - 1]
      if (s === 2) { leaf(paint, top, 62, 7, 1.5, green, 'blade'); leaf(paint, top, 116, 7, 1.5, green, 'blade') }
      if (s === 3) { leaf(paint, [top[0], top[1] - 0.4], 74, 9.4, 2, petals, 'blade'); leaf(paint, [top[0] - 0.8, top[1] - 0.4], 128, 7, 1.6, petals, 'blade') }
      if (s === 4) {
        const heart: Spot = [top[0], top[1] + 3]
        for (const [turn, long] of [[90, 9], [152, 9.6], [28, 9.6], [206, 8.8], [-26, 8.8], [268, 7.6]] as const) {
          leaf(paint, heart, turn, long, 2.5, petals, 'oval', turn > 180 || turn < 0 ? -34 : 48)
        }
        const dots = paint.to(heart)
        const dab = (x: number, y: number, tone: Color, size = 1) => {
          for (let b = 0; b < size; b += 1) for (let a = 0; a < size; a += 1) {
            put(paint.art, Math.round(dots[0] + x * paint.k) + a, Math.round(dots[1] - y * paint.k) + b, tone)
          }
        }
        for (const [x, y] of [[-3, 1.4], [-4.6, 2.2], [2.6, 1.6], [4.4, 2.2], [0, 4], [-2.6, -1.6], [2.4, -1.8]]) dab(x, y, petals[1])
        for (const [x, y] of [[-1.8, 5.4], [1.4, 5.8], [3.2, 4.2]]) {
          for (let t = 0; t < 1; t += 0.1) dab(x * t, y * t, GREEN.fresh[5])
          dab(x, y, RAMPS.clay[1], Math.max(1, Math.round(paint.k * 1.2)))
        }
      }
      return [top[0], top[1] + 3]
    },
  },
  { // Lavender.
    green: GREEN.gray, petals: [RAMPS.violet, tones('1f2a5e 35468c 5268b8 7b92da aabcf0 dbe4fc')],
    grows(paint, s, on, petals, green) {
      const tall = [0, 0, 12, 24, 27][s]
      for (const [nth, x] of [[2, -10], [1, 10.5], [2, -5.4], [1, 5.8], [0, 0]] as const) {
        const how = on(nth), share = 1 - Math.abs(x) * 0.026
        const line = Array.from({ length: 11 }, (_, n): Spot => { const t = n / 10; return [x * t ** 0.9, tall * share * t] })
        if (how === 'eaten') { stem(paint, line.slice(0, 4), 1, green); continue }
        if (how !== 'whole') continue
        stem(paint, line, 1, green)
        leaf(paint, along(line, 0.12), x < 0 ? 128 : 52, 8.6, 0.9, green, 'blade', 14)
        if (s > 2) leaf(paint, along(line, 0.3), x < 0 ? 66 : 112, 7, 0.8, green, 'blade', 8)
        if (s < 3) { leaf(paint, line[10], 90, 4, 0.9, green, 'blade'); continue }
        const end = line[10], many = s === 3 ? 3 : 5
        for (let n = many - 1; n >= 0; n -= 1) {
          ball(
            paint, [end[0] + x * 0.03 * n, end[1] - 3 + n * (s === 3 ? 1.9 : 2.3)], (s === 3 ? 1.5 : 2.3) * (1 - n * 0.09), 1.7,
            s === 3 ? green : petals, s === 3 ? petals : null
          )
        }
      }
      return [0, tall + 3]
    },
  },
  { // A cactus, whose leaves are its pads.
    green: GREEN.blue, petals: [RAMPS.pink, RAMPS.gold],
    grows(paint, s, on, petals, green, seed) {
      const size = [0, 0, 0.84, 1, 1.06][s]
      const pad = (how: 'whole' | 'eaten' | null, [x, y]: Spot, wide: number, high: number, turn: number) => {
        if (!how) return
        const [c, q] = [Math.cos(turn * RAD), Math.sin(turn * RAD)], eaten = how === 'eaten'
        around(paint, green[0], [x + q * high / 2, y + c * high / 2], high, (px, py) => {
          const [a, b] = [(px * c - py * q) / wide, (px * q + py * c) / (high / 2)]
          if (a * a + b * b * (b < 0 ? 0.94 : 1) > 1 || (eaten && b > -0.35 + 0.18 * Math.sin(a * 9))) return CLEAR
          const light = b * 0.4 - a * 0.7, cell = [Math.floor((px + 40) / 2.6), Math.floor((py + 40) / 2.6)]
          const [u, v] = [(px + 40) / 2.6 - cell[0], (py + 40) / 2.6 - cell[1]]
          if ((cell[0] + cell[1]) % 2 === 0 && u < 0.42 && v < 0.42) return green[5]
          return green[light > 0.4 ? 4 : light > -0.3 ? 3 : 2]
        })
      }
      pad(on(2), [3.6 * size, 11 * size], 4.4 * size, 12 * size, 38)
      pad(on(1), [-3.4 * size, 12 * size], 4 * size, 11 * size, -34); pad(on(0), [0, 0], 6 * size, 16 * size, 2)
      const tips: Spot[] = [[-9.6 * size, 21.4 * size], [11 * size, 21 * size], [0.4, 16.4 * size]]
      tips.forEach((tip, nth) => {
        if (s < 3 || on([1, 2, 0][nth]) !== 'whole') return
        if (s === 3) ball(paint, [tip[0], tip[1] + 1], 1.7, 2.1, petals)
        else rays(paint, [tip[0], tip[1] + 2.2], nth === 0 ? 5 : 4.4, petals, 8, {
          heart: petals === RAMPS.gold ? RAMPS.orange : RAMPS.gold, inner: 0.32, sharp: 0.6, flat: 0.86, turn: seed,
        })
      })
      return tips[on(1) === 'whole' ? 0 : 2]
    },
  },
  { // A ball of small stars on a tall stem.
    green: GREEN.fresh, petals: [RAMPS.violet, RAMPS.white, RAMPS.sky],
    grows(paint, s, on, petals, green) {
      one(paint, on(2), [-1, 0], 128, 18, 1.9, green, 'blade', 66); one(paint, on(1), [1, 0], 54, 18, 1.9, green, 'blade', 66)
      const line = upward([0, 0, 8, 23, 29][s], 0.8), top = line[line.length - 1]
      if (s > 2) stem(paint, line, 1.4, green)
      one(paint, on(0), [0.3, 0], 88, s === 2 ? 17 : 11, 1.7, green, 'blade', 44)
      if (s === 3) ball(paint, [top[0], top[1] + 2.4], 3.2, 3.8, green, petals)
      if (s === 4) {
        ball(paint, [top[0], top[1] + 6], 8, 7.6, [petals[0], petals[1], petals[1], petals[2], petals[2], petals[3]])
        const middle = paint.to([top[0], top[1] + 6])
        for (let nth = 0; nth < 44; nth += 1) {
          const [r, way] = [Math.sqrt((nth + 0.5) / 44) * 7.4, nth * 2.39996]
          const [x, y] = [Math.cos(way) * r, Math.sin(way) * r * 0.95]
          const tone = petals[y - x * 0.7 > 1.5 ? 5 : y - x * 0.6 > -3 ? 4 : 3]
          const [px, py] = [Math.round(middle[0] + x * paint.k), Math.round(middle[1] - y * paint.k)]
          const arm = Math.max(1, Math.round(paint.k * 0.8))
          for (let far = -arm; far <= arm; far += 1) { put(paint.art, px + far, py, tone); put(paint.art, px, py + far, tone) }
          put(paint.art, px, py, RAMPS.gold[4])
        }
      }
      return [top[0], top[1] + 6]
    },
  },
]
export const PLANTS = KINDS.length

/** `leaves` are the ones that nobody has eaten. With none of them only a stump is there, with a new shoot at its side. */
export function plantOf(seed: number, step: number, leaves: number = LEAVES, size = 1): Grown {
  const { green, petals, grows } = KINDS[seed % KINDS.length], paint = painter(size), { art, to } = paint, [x, y] = to([0, 0])
  const done = (top: Spot): Grown => {
    const [tx, ty] = to(top), { art: seen, x: left, y: low } = trimmed({ art, x: Math.round(x), y: Math.round(y) })
    return { art: seen, x: left, y: low, top: { x: Math.round(tx - x) + left, y: Math.round(ty - y) + low } }
  }
  if (step === 0) {
    // A small heap of earth with a seed in it, and holes where somebody has been at it.
    const holes = [[0, 3, 3], [4, 1.4, 2.2], [-4, 1.6, 2.2]].slice(leaves)
    around(paint, EARTH[0], [0, 0.6], 8, (a, b) => {
      if ((a / 7.4) ** 2 + ((b + 0.6) / (b > -0.6 ? 4 : 1.6)) ** 2 > 1 || holes.some(([x, y, r]) => Math.hypot(a - x, b - y) < r)) return CLEAR
      return EARTH[hash2(Math.round(a * 2) + 9, Math.round(b * 2) + 9, seed) > 0.8 ? 1 : b > 1.8 && a < 1 ? 4 : b > 0 ? 3 : 2]
    })
    if (leaves > 0) ball(paint, [0.2, 4], 1.7, 2.3, tones('3a2a20 7c5a34 b98d4a e2be72 f6e2a6 fffae0'))
    return done([0, 4])
  }
  if (leaves === 0) {
    const tall = step > 2 ? 9 : 6.4
    stem(paint, [[0, 0], [0.5, tall * 0.5], [-0.4, tall]], step > 2 ? 2.2 : 1.6, green)
    leaf(paint, [-0.6, tall - 1], 168, 6.4, 1.6, GREEN.gray, 'oval', 82); leaf(paint, [0.8, tall - 1.6], 8, 4, 1.3, GREEN.gray, 'oval', 70, true)
    leaf(paint, [2.4, 0.2], 70, 4.4, 1.2, GREEN.fresh); leaf(paint, [2.4, 0.2], 20, 3.4, 1, GREEN.fresh)
    return done([0, tall])
  }
  if (step === 1) {
    stem(paint, upward(6.4, 0.8), 1.4, green)
    if (leaves > 1) leaf(paint, [0.3, 5.4], 152, 7, 2.3, GREEN.fresh, 'oval', 30)
    else rest(paint, [0.3, 5.4], 152, GREEN.fresh)
    if (leaves > 2) leaf(paint, [0.6, 5.4], 28, 7, 2.3, GREEN.fresh, 'oval', 30)
    else rest(paint, [0.6, 5.4], 28, GREEN.fresh)
    leaf(paint, [0.6, 6], 84, 4, 1.2, GREEN.fresh)
    return done([0, 9])
  }
  return done(
    grows(paint, Math.min(BLOOMS, step), nth => nth < leaves ? 'whole' : 'eaten', petals[Math.floor(seed / KINDS.length) % petals.length], green, seed)
  )
}
