import { hash2, noise2 } from '../../../domain/world/noise'
import { CLEAR, RAMPS, mix, type Color, type Ramp } from './palette'
import { shade, sprite, type Sprite } from './pixels'

/** Mountains, seen like everything else here: from the south, and a little from above. Each of them is a height over the
 * ground and not a picture, so that no two are alike, neighbors grow together into one range, and what is higher hides
 * what lies behind it. */

export interface Peak {
  /** Where its middle stands on the ground, in pixels. */
  x: number
  y: number
  /** How far it reaches to either side, and how high it rises. */
  reach: number
  high: number
  seed: number
  /** From which share of its height on there is snow. 1 is none at all. */
  snow: number
  rock: Ramp
  /** What grows on its foot. */
  grass: Ramp
}

/** The ground is seen at a slant: it is so much shorter from north to south than from west to east. */
export const SLANT = 1.62
/** So many pixels a height takes on the picture. */
export const UP = 0.86

/** How high one of them is at a spot. Ridges run down its sides, and gullies between them. */
export function heightOf({ x, y, reach, high, seed }: Peak, px: number, py: number): number {
  const dx = (px - x) / reach, dy = (py - y) * SLANT / reach, away = Math.sqrt(dx * dx + dy * dy)
  if (away >= 1.05) return 0
  const u = dx * 2.1 + seed * 7.3, v = dy * 2.1 + seed * 3.1
  const bend = noise2(u * 0.9, v * 0.9, seed + 5) - 0.5
  // Twice the way around it, a ridge comes down that wanders a little.
  const turn = Math.atan2(dy, dx) + bend * 2.2 * away
  const spine = 1 - Math.abs(Math.sin(turn * (2 + (seed % 2) * 0.5) + seed * 1.7))
  const rough = 1 - Math.abs(noise2(u * 1.9, v * 1.9, seed + 11) * 2 - 1)
  const rises = 1 - away * (1.08 - 0.34 * spine) - (1 - rough) * 0.12 * Math.min(1, away * 3)
  return rises <= 0 ? 0 : high * rises ** 0.92
}

/** From 0 to 15, in the pattern in which one thing gives way to another. */
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5]
export const dots = (x: number, y: number): number => (BAYER[(y & 3) * 4 + (x & 3)] + 0.5) / 16

/** Several of them as one land, over a patch of ground: where they meet, the higher one counts. */
interface Field { left: number; top: number; width: number; height: number; up: Float32Array; of: Int16Array; peaks: readonly Peak[] }
function fieldOf(peaks: readonly Peak[], left: number, top: number, width: number, height: number): Field {
  const up = new Float32Array(width * height), of = new Int16Array(width * height).fill(-1)
  peaks.forEach((peak, nth) => {
    const [across, deep] = [peak.reach * 1.05, peak.reach * 1.05 / SLANT]
    const [x0, x1] = [Math.max(left, Math.floor(peak.x - across)), Math.min(left + width - 1, Math.ceil(peak.x + across))]
    const [y0, y1] = [Math.max(top, Math.floor(peak.y - deep)), Math.min(top + height - 1, Math.ceil(peak.y + deep))]
    for (let y = y0; y <= y1; y += 1) for (let x = x0; x <= x1; x += 1) {
      const n = (y - top) * width + x - left, high = heightOf(peak, x, y)
      if (high > up[n]) { up[n] = high; of[n] = nth }
    }
  })
  return { left, top, width, height, up, of, peaks }
}

/** The color of a slope, or null where the ground is as it was. Light comes from the left and a little from the front. It
 * lies on whole planes: a mountain of many small lights looks like crumpled paper. */
function slopeTone({ left, top, width, height, up, of, peaks }: Field, x: number, y: number, wx: number, wy: number): Color | null {
  const [i, j] = [x - left, y - top], n = j * width + i, here = up[n], peak = peaks[of[n]]
  const share = here / peak.high
  if (share < 0.045) return null
  const s = Math.max(1, Math.round(peak.reach / 15)), t = Math.max(1, Math.round(s / SLANT))
  const at = (a: number, b: number) => up[Math.max(0, Math.min(height - 1, b)) * width + Math.max(0, Math.min(width - 1, a))]
  const [west, east, back, front] = [at(i - s, j), at(i + s, j), at(i, j - t), at(i, j + t)]
  const across = (east - west) / (2 * s), down = (front - back) / (2 * t * SLANT)
  const lit = (across * 0.8 - down * 0.16 + 0.56) / Math.sqrt(across * across + down * down + 1)
  // The edge of a ridge catches the light, and a gully lies in the dark.
  const edge = (here * 2 - west - east) / s
  const grain = noise2(wx / 3.1, wy / 2, 21) - 0.5
  const light = 0.33 + lit * 0.66 + Math.max(-0.16, Math.min(0.16, edge * 0.2)) + grain * 0.1
  // Snow holds longest where the sun does not get to it.
  if (peak.snow < 1 && share > peak.snow + (noise2(wx / 5, wy / 3.4, 22) - 0.5) * 0.3 - (lit < 0.25 ? 0.07 : 0)) return shade(RAMPS.snow, light + 0.2)
  const green = share + (noise2(wx / 6, wy / 4.4, 23) - 0.5) * 0.24
  if (green < 0.2) return shade(peak.grass, Math.min(0.62, light * 0.72 + 0.06))
  if (green < 0.27) return mix(shade(peak.rock, light), shade(peak.grass, light * 0.7), 0.5)
  return shade(peak.rock, Math.min(0.92, light))
}

/** Lays mountains over a picture of the ground. For every pixel `depth` says from which row of the ground it comes, so
 * that whatever stands behind them can be hidden. `below` is how far under the picture there are some that reach into it,
 * and `gx`, `gy` where in the world its corner lies: neighbors go on where one ends. */
export function raiseRange(pixels: Uint32Array, depth: Int16Array, width: number, height: number, peaks: readonly Peak[], { gx, gy, below, dim }: { gx: number; gy: number; below: number; dim: (peak: Peak) => ((tone: Color) => Color) | null }): void {
  if (peaks.length === 0) return
  const EDGE = 8
  const [left, right] = [Math.max(-EDGE, Math.floor(Math.min(...peaks.map(({ x, reach }) => x - reach * 1.05)))), Math.min(width + EDGE, Math.ceil(Math.max(...peaks.map(({ x, reach }) => x + reach * 1.05))))]
  const [top, bottom] = [Math.floor(Math.min(...peaks.map(({ y, reach }) => y - reach * 1.05 / SLANT))), Math.min(height + below, Math.ceil(Math.max(...peaks.map(({ y, reach }) => y + reach * 1.05 / SLANT))))]
  if (right <= left || bottom <= top) return
  const field = fieldOf(peaks, left, top, right - left + 1, bottom - top + 1), dims = peaks.map(peak => dim(peak) ?? ((tone: Color) => tone))
  for (let x = Math.max(0, left); x <= Math.min(width - 1, right); x += 1) {
    let low = bottom + 2, last = -1
    for (let y = bottom; y >= top; y -= 1) {
      const n = (y - top) * field.width + x - left, up = field.up[n]
      if (up < 1) { last = -1; continue }
      const from = Math.round(y - up * UP)
      if (from >= low) continue
      const tone = slopeTone(field, x, y, gx + x, gy + y)
      if (tone === null) continue
      const shown = dims[field.of[n]](tone), { rock, high } = peaks[field.of[n]]
      // It comes up out of the land around it, which shows through at its foot.
      const solid = Math.min(1, 0.3 + (up / high - 0.045) * 7)
      for (let row = Math.max(0, from); row < Math.min(low, y + 1, height); row += 1) {
        const o = row * width + x, bare = pixels[o] === CLEAR
        if (solid < 1 && bare && solid < dots(gx + x, gy + row)) continue
        pixels[o] = solid < 1 && !bare ? mix(pixels[o], shown, solid) : shown
        depth[o] = y
      }
      // A dark line where one mountain stands before another.
      if (last >= 0 && last !== field.of[n] && low <= height && low >= 1 && from < low - 1) pixels[(low - 1) * width + x] = dims[field.of[n]](mix(tone, rock[0], 0.6))
      low = from
      last = field.of[n]
    }
    if (low < bottom + 1 && low >= 1 && low <= height) {
      const n = (low - 1) * width + x
      // What lies in front of the sky, so to speak: the outline against the land behind it.
      pixels[n] = mix(pixels[n], RAMPS.stone[0], 0.5)
      depth[n] = Math.max(depth[n], low)
    }
  }
}

/** Mountains by themselves, as a picture, and which of its pixels is the spot 0, 0 on the ground between them. */
export function rangeSprite(peaks: readonly Peak[], seed: number): { art: Sprite; ax: number; ay: number } {
  const [left, right] = [Math.floor(Math.min(...peaks.map(({ x, reach }) => x - reach * 1.05))) - 3, Math.ceil(Math.max(...peaks.map(({ x, reach }) => x + reach * 1.05))) + 3]
  const [top, bottom] = [Math.floor(Math.min(...peaks.map(({ y, reach, high }) => y - reach * 1.05 / SLANT - high * UP))) - 3, Math.ceil(Math.max(...peaks.map(({ y, reach }) => y + reach * 1.05 / SLANT))) + 3]
  const art = sprite(right - left, bottom - top), depth = new Int16Array(art.data.length), pixels = new Uint32Array(art.data.length)
  raiseRange(pixels, depth, art.width, art.height, peaks.map(peak => ({ ...peak, x: peak.x - left, y: peak.y - top })), { gx: seed * 97, gy: seed * 31, below: 0, dim: () => null })
  // Its outline was mixed with what is behind it, and here there is nothing.
  art.data.set(pixels.map(tone => tone === 0 ? CLEAR : tone >>> 24 < 255 ? peaks[0].rock[0] : tone))
  const { cut, left: aside, top: over } = trimmed(art)
  return { art: cut, ax: -left - aside, ay: -top - over }
}

/** One mountain by itself, as a picture, and which of its pixels is where it stands on the ground. */
export function mountainSprite({ wide, high, seed, snow, rock = RAMPS.stone, grass = RAMPS.meadow }: { wide: number; high: number; seed: number; snow: number; rock?: Ramp; grass?: Ramp }): { art: Sprite; ax: number; ay: number } {
  const reach = wide / 2, side = hash2(seed, 1, 3) < 0.5 ? -1 : 1
  return rangeSprite([
    { x: -side * reach * 0.12, y: 0, reach: reach * 0.9, high, seed, snow, rock, grass },
    // A lower shoulder beside it, on one side or the other.
    { x: side * reach * 0.44, y: 1, reach: reach * 0.56, high: high * (0.42 + hash2(seed, 2, 3) * 0.2), seed: seed + 31, snow: snow < 1 ? snow + 0.2 : 1, rock, grass },
  ], seed)
}

/** The same without the empty rows and columns around it. */
function trimmed(art: Sprite): { cut: Sprite; left: number; top: number } {
  let [left, top, right, bottom] = [art.width, art.height, -1, -1]
  art.data.forEach((tone, n) => { if (tone === CLEAR) return; const x = n % art.width, y = (n - x) / art.width; left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y) })
  if (right < 0) return { cut: art, left: 0, top: 0 }
  const cut = sprite(right - left + 1, bottom - top + 1)
  for (let y = 0; y < cut.height; y += 1) cut.data.set(art.data.subarray((top + y) * art.width + left, (top + y) * art.width + left + cut.width), y * cut.width)
  return { cut, left, top }
}
