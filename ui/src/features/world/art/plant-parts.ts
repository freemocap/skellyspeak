import { CLEAR, type Color, type Ramp } from './palette'
import { crop, outline, put, sprite, stamp, type Sprite } from './pixels'

/** What plants are put together from: stems, leaves, buds and blossoms, each drawn in the measure of its plant, whatever size that has. */

export type Spot = readonly [x: number, y: number]
export const RAD = Math.PI / 180

/** Draws in the measure of the plant: `x` to the right and `y` up from where it comes out of the earth, each part with an edge around it. */
export interface Painter {
  art: Sprite
  k: number
  /** `reach` is how far a part goes from its middle. */
  layer: (edge: Color, middle: Spot, reach: number, draw: (into: Sprite) => void) => void
  to: (spot: Spot) => Spot
}
export function painter(k: number): Painter {
  const [width, height] = [Math.round(56 * k), Math.round(58 * k)], art = sprite(width, height)
  const to = ([x, y]: Spot): Spot => [width / 2 + x * k, height - 5 * k - y * k]
  return {
    art, k, to,
    // Only the piece of it that a part can reach is gone over.
    layer(edge, middle, reach, draw) {
      const part = sprite(width, height), [cx, cy] = to(middle), far = reach * k + 3
      draw(part)
      const [left, top] = [Math.max(0, Math.floor(cx - far)), Math.max(0, Math.floor(cy - far))]
      const piece = crop(part, left, top, Math.min(width, Math.ceil(cx + far)) - left, Math.min(height, Math.ceil(cy + far)) - top)
      outline(piece, edge); stamp(art, piece, left, top)
    },
  }
}
/** Every pixel around a place, with where it is from there in the measure of the plant. What is found there gets an edge. */
export function around(paint: Painter, edge: Color, middle: Spot, reach: number, tone: (x: number, y: number) => Color): void {
  const { k, to } = paint, [cx, cy] = to(middle), far = reach * k + 1
  paint.layer(edge, middle, reach, art => {
    const [left, right] = [Math.max(0, Math.floor(cx - far)), Math.min(art.width - 1, cx + far)]
    const [top, low] = [Math.max(0, Math.floor(cy - far)), Math.min(art.height - 1, cy + far)]
    for (let y = top; y <= low; y += 1) for (let x = left; x <= right; x += 1) {
      const found = tone((x + 0.5 - cx) / k, (cy - y - 0.5) / k)
      if (found !== CLEAR) put(art, x, y, found)
    }
  })
}

/** A stem along a line, light on its left side. */
export function stem(paint: Painter, line: readonly Spot[], thick: number, ramp: Ramp): void {
  const [first, end] = [line[0], line[line.length - 1]]
  const middle: Spot = [(first[0] + end[0]) / 2, (first[1] + end[1]) / 2]
  const reach = Math.max(...line.map(([x, y]) => Math.hypot(x - middle[0], y - middle[1])))
  paint.layer(ramp[0], middle, reach + thick, art => {
    const wide = Math.max(1, Math.round(thick * paint.k))
    for (let nth = 1; nth < line.length; nth += 1) {
      const [[ax, ay], [bx, by]] = [paint.to(line[nth - 1]), paint.to(line[nth])], steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) * 1.5))
      for (let step = 0; step <= steps; step += 1) {
        const [x, y] = [ax + (bx - ax) * step / steps - wide / 2, Math.round(ay + (by - ay) * step / steps)]
        for (let side = 0; side < wide; side += 1) put(art, Math.round(x) + side, y, ramp[wide > 1 && side >= wide / 2 ? 2 : 4])
      }
    }
  })
}
/** From the earth up, leaning a little to one side and back. */
export const upward = (tall: number, lean: number, from = 0): Spot[] => Array.from({ length: 13 }, (_, nth) => {
  const t = nth / 12
  return [from + lean * Math.sin(t * Math.PI * 0.85) * 0.5 + lean * t * 0.6, tall * t]
})
export const along = (line: readonly Spot[], t: number): Spot => {
  const at2 = Math.max(0, Math.min(1, t)) * (line.length - 1), nth = Math.min(line.length - 2, Math.floor(at2)), s = at2 - nth
  return [line[nth][0] + (line[nth + 1][0] - line[nth][0]) * s, line[nth][1] + (line[nth + 1][1] - line[nth][1]) * s]
}

export type Shape = 'oval' | 'heart' | 'blade' | 'jagged'
/** How wide a leaf is at each part of its length. */
const WIDTHS: Record<Shape, (t: number) => number> = {
  oval: t => Math.sin(Math.PI * t ** 0.85) ** 0.8, heart: t => t < 0.16 ? Math.sqrt(t / 0.16) * 0.96 : (1 - ((t - 0.16) / 0.84) ** 1.6) ** 0.9,
  blade: t => Math.min(1, t * 5) ** 0.6 * (1 - t ** 2.6),
  jagged: t => Math.sin(Math.PI * t ** 0.8) ** 0.7 * (0.62 + 0.38 * Math.abs(((t * 4.5) % 1) * 2 - 1)),
}
/** A leaf from a spot, in degrees from the right, that bends down by so many on its way. */
export function leaf(paint: Painter, [x, y]: Spot, turn: number, long: number, wide: number, ramp: Ramp, shape: Shape = 'oval', bends = 0, bitten = false): void {
  const spine: Spot[] = [[x, y]], turns: number[] = [], many = 18
  for (let nth = 1; nth <= many; nth += 1) {
    const way = (turn - bends * Math.sign(Math.cos(turn * RAD) || 1) * nth / many) * RAD
    turns.push(way)
    const [a, b] = spine[nth - 1]
    spine.push([a + Math.cos(way) * long / many, b + Math.sin(way) * long / many])
  }
  around(paint, ramp[0], [x, y], long + 1, (a, b) => {
    let [best, nth] = [Infinity, 0]
    for (let n = 0; n <= many; n += 1) { const d = (spine[n][0] - x - a) ** 2 + (spine[n][1] - y - b) ** 2; if (d < best) { best = d; nth = n } }
    const t = nth / many, half = Math.max(0.32, wide * WIDTHS[shape](Math.min(0.999, Math.max(0.02, t))))
    const way = turns[Math.min(many - 1, nth)], [dx, dy] = [a + x - spine[nth][0], b + y - spine[nth][1]]
    const side = -Math.sin(way) * dx + Math.cos(way) * dy, over = Math.sqrt(best)
    if (over > half || (t >= 1 && over > 0.4)) return CLEAR
    // Whoever has eaten of it has left the marks of their teeth.
    if (bitten && t * long > long * 0.5 + Math.sin(side * 2.6 + 1) * 1.1) return CLEAR
    if (Math.abs(side) < 0.42 / Math.min(1.6, paint.k) && t < 0.86 && wide > 1.4) return ramp[2]
    // The side that looks up is in the light.
    const up = side * (Math.cos(way) >= 0 ? 1 : -1)
    return ramp[up > 0 ? (over < half * 0.62 && t > 0.2 ? 5 : 4) : 3]
  })
}
/** What is left of a leaf that has been eaten. */
export const rest = (paint: Painter, from: Spot, turn: number, ramp: Ramp, long = 7, wide = 1.8) =>
  leaf(paint, from, turn, long * 0.84, wide * 0.8, ramp, 'oval', 12, true)

/** Petals around a middle, as one sees them a little from below. */
export function rays(
  paint: Painter, middle: Spot, r: number, petals: Ramp, many: number,
  { inner = 0.42, sharp = 0.6, flat = 0.86, heart, turn = 0 }: { inner?: number; sharp?: number; flat?: number; heart: Ramp; turn?: number }
): void {
  around(paint, petals[0], middle, r, (x, y) => {
    const [a, b] = [x / r, y / r / flat], far = Math.hypot(a, b), way = (Math.atan2(b, a) + turn) / (Math.PI * 2) * many
    const share = ((way % 1) + 1) % 1, out = 1 - Math.abs(share * 2 - 1)
    if (far > 0.55 + 0.45 * out ** sharp) return CLEAR
    if (far < inner) {
      const dots = (Math.floor((x + 40) * paint.k) + Math.floor((y + 40) * paint.k) * 2) % 3
      return heart[far > inner * 0.78 ? 1 : dots === 0 ? 2 : a + b * -1 < 0 ? 4 : 3]
    }
    if (out < 0.22 && far > inner + 0.12) return petals[2]
    const light = (b - a) * 0.4 + (far - 0.5) * 0.5 + (Math.floor(way) % 2 ? 0.05 : -0.05)
    return petals[light > 0.3 ? 5 : light > 0.02 ? 4 : light > -0.2 ? 3 : 2]
  })
}
/** A cup of petals that stand up. `opens` is how far. */
export function cup(paint: Painter, [x, y]: Spot, wide: number, high: number, petals: Ramp, opens: number): void {
  around(paint, petals[0], [x, y + high / 2], Math.max(wide, high), (a, b) => {
    const t = b / high + 0.5
    if (t < 0 || t > 1) return CLEAR
    const half = wide / 2 * (Math.min(1, Math.sin(Math.min(1, t * 1.5 + 0.12) * Math.PI / 2)) - (t > 0.55 ? (t - 0.55) * (0.72 - opens) : 0)), far = a / half
    // Three tips at its upper edge.
    if (Math.abs(far) > 1 || t > 1 - (0.5 - 0.5 * Math.cos(far * Math.PI * 3)) * -0.26 - 0.26) return CLEAR
    const seam = Math.abs(Math.abs(far) - 0.42 - (1 - t) * 0.06) < 0.085 / Math.min(1.5, paint.k) * 1.2 && t > 0.3
    return petals[seam ? 2 : far < -0.5 ? 4 : far < -0.05 ? 5 : far < 0.44 ? 4 : far < 0.75 ? 3 : 2]
  })
}
export function ball(paint: Painter, middle: Spot, wide: number, high: number, ramp: Ramp, tip: Ramp | null = null): void {
  around(paint, ramp[0], middle, Math.max(wide, high), (x, y) => {
    const [a, b] = [x / wide, y / high]
    if (a * a + b * b > 1) return CLEAR
    const light = b * 0.6 - a * 0.6, on = tip && b > 0.1 + Math.abs(((x * 0.9 + 10) % 1) - 0.5) * 0.3 ? tip : ramp
    return on[light > 0.45 ? 5 : light > 0.05 ? 4 : light > -0.4 ? 3 : 2]
  })
}
/** A bell that hangs from a spot. */
export function bell(paint: Painter, [x, y]: Spot, size: number, petals: Ramp): void {
  around(paint, petals[0], [x, y - size * 0.55], size, (a, b) => {
    const t = 0.55 - b / size
    if (t < 0 || t > 1.02) return CLEAR
    const half = size * (0.2 + 0.24 * Math.sqrt(t) + (t > 0.74 ? (t - 0.74) * 0.7 : 0))
    if (Math.abs(a) > half || (t > 0.9 && Math.abs(((a / half + 1) * 1.5) % 1 - 0.5) > 0.36)) return CLEAR
    return petals[t > 0.93 ? 5 : a < -half * 0.3 ? 4 : a < half * 0.4 ? 3 : 2]
  })
}
