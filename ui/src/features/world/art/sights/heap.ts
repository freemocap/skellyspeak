import { CLEAR, mix, type Color } from '../palette'
import { sprite, type Sprite } from '../pixels'
import { SLANT, UP, dots } from '../relief'

/** Land that rises or falls, seen from the south and a little from above: a height for every spot of the ground, and a color
 * for whatever is seen of it. Slopes, walls and gorges all come out of the same few lines, and what is nearer or higher
 * hides what lies behind it. */

/** One pixel of it. `x` goes right from the middle and `back` away from the front edge, both in pixels of the ground. */
export interface Spot {
  x: number
  back: number
  /** How high this pixel is. */
  up: number
  /** How much sun it gets, from 0 to 1. */
  light: number
  /** It belongs to a wall that faces the viewer. */
  wall: boolean
}

export interface Rise {
  /** How far it reaches to either side of the middle, and how far back. */
  half: number
  deep: number
  /** How high it is at a spot, or how deep below the ground. Where it is neither, the ground shows. */
  high: (x: number, back: number) => number
  tone: (spot: Spot) => Color
  /** The line around it, and wherever one part stands before another. */
  edge: Color
  /** From one spot to the next that its slopes are measured between. */
  step?: number
  /** So high up its foot fades into the ground. 0 is not at all. */
  fades?: number
  /** Whether there is a line around it. */
  lined?: boolean
}

/** A picture, and which of its pixels is where it stands. */
export interface Drawn { art: Sprite; ax: number; ay: number; glow?: Sprite }

export function heap({ half, deep, high, tone, edge, step = 2, fades = 5, lined = true }: Rise): Drawn {
  const [width, rows] = [half * 2 + 3, deep + 1], up = new Float32Array(width * rows)
  let tall = 0
  for (let back = 0; back < rows; back += 1) for (let n = 0; n < width; n += 1) {
    const here = high(n - half - 1, back)
    up[back * width + n] = here
    if (Math.abs(here) >= 0.8) tall = Math.max(tall, back + Math.max(0, here) * UP)
  }
  const art = sprite(width, Math.ceil(tall) + 3), ay = art.height - 1, { data } = art, firm = new Uint8Array(data.length)
  const at = (n: number, back: number) => up[Math.max(0, Math.min(rows - 1, back)) * width + Math.max(0, Math.min(width - 1, n))]
  const deeper = Math.max(1, Math.round(step / SLANT))
  for (let n = 0; n < width; n += 1) {
    let low = ay + 1, last = -9
    for (let back = 0; back < rows; back += 1) {
      const here = at(n, back)
      if (Math.abs(here) < 0.8) { low = Math.min(low, ay - back); last = -9; continue }
      const from = ay - back - Math.round(here * UP), to = here < 0 ? low - 1 : Math.min(low - 1, ay - back)
      if (from > to) continue
      const across = (at(n + step, back) - at(n - step, back)) / (2 * step), down = (at(n, back - deeper) - at(n, back + deeper)) / (2 * deeper * SLANT)
      const light = 0.33 + 0.66 * (across * 0.8 - down * 0.16 + 0.56) / Math.sqrt(across * across + down * down + 1), wall = to - from >= 3
      for (let row = from; row <= to; row += 1) {
        const height = wall ? (ay - back - row) / UP : here
        if (height >= 0 && height < fades && height / fades < dots(n, row)) continue
        data[row * width + n] = tone({ x: n - half - 1, back, up: height, light, wall })
        if (height < 0 || height >= fades) firm[row * width + n] = 1
      }
      if (last >= 0 && back - last > 4 && from < low - 1 && low <= ay) data[(low - 1) * width + n] = mix(data[(low - 1) * width + n], edge, 0.62)
      low = from
      last = back
    }
  }
  if (lined) rim(art, edge, firm)
  return { art, ax: half + 1, ay }
}

/** A line along everything `firm` that stands against what is behind it. Its foot has none: it grows out of the ground. */
export function rim({ width, height, data }: Sprite, edge: Color, firm?: Uint8Array): void {
  const from = data.slice(), solid = (x: number, y: number) => x >= 0 && x < width && y >= 0 && y < height && (firm ? firm[y * width + x] === 1 : from[y * width + x] >>> 24 === 255)
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) if (from[y * width + x] === CLEAR && (solid(x, y + 1) || ((solid(x - 1, y) || solid(x + 1, y)) && !solid(x, y - 1)))) data[y * width + x] = edge
}
