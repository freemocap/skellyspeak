import { darkness } from '../../../domain/world/sun'
import { color } from '../art/palette'
import { sprite, type Sprite } from '../art/pixels'

/** Colour of the daylight. The finished scene is multiplied by this, so white
 * leaves it alone and night cools and dims it without hiding anything. */
export type Tint = readonly [number, number, number]

const SKY: readonly (readonly [height: number, tint: Tint])[] = [
  [-14, [102, 112, 180]],
  [-8, [120, 121, 191]],
  [-4, [172, 148, 194]],
  [0, [232, 188, 186]],
  [4, [255, 226, 200]],
  [9, [255, 245, 230]],
  [14, [255, 255, 255]],
]

export function daylight(sunDegrees: number): Tint {
  if (sunDegrees <= SKY[0][0]) return SKY[0][1]
  for (let index = 1; index < SKY.length; index += 1) {
    const [height, tint] = SKY[index]
    if (sunDegrees > height) continue
    const [below, from] = SKY[index - 1]
    const t = (sunDegrees - below) / (height - below)
    return [0, 1, 2].map(channel => Math.round(from[channel] + (tint[channel] - from[channel]) * t)) as unknown as Tint
  }
  return SKY[SKY.length - 1][1]
}

/** How strongly lamps and windows shine, from 0 by day to 1 at night. */
export const lampStrength = darkness

/** A pool of lamplight in a few flat bands, dithered where they meet. It is laid
 * over the night tint, so its middle trades the blue of the night for warm light. */
export function lampPool(radius: number): Sprite {
  const size = radius * 2
  const pool = sprite(size, Math.round(size * 0.82))
  const bands = [0, 40, 92, 142, 188, 224]
  for (let y = 0; y < pool.height; y += 1) for (let x = 0; x < size; x += 1) {
    const reach = Math.hypot((x + 0.5 - radius) / radius, (y + 0.5 - pool.height / 2) / (pool.height / 2))
    const near = Math.max(0, 1 - reach) * 1.25 * (bands.length - 1)
    const band = Math.min(bands.length - 1, Math.floor(near + ((x + y) & 1) * 0.34))
    if (band > 0) pool.data[y * size + x] = color('ffd796', bands[band])
  }
  return pool
}

/** Shade from passing clouds, on a tile that repeats in both directions. */
export function cloudShade(size: number, cover: (x: number, y: number) => number): Sprite {
  const tile = sprite(size, size)
  const tone = color('1b2050', 34)
  for (let y = 0; y < size; y += 1) for (let x = 0; x < size; x += 1) {
    // Fold the noise over itself near the seams so the tile wraps without a line.
    const fx = x / size
    const fy = y / size
    const upper = cover(x, y) * (1 - fx) + cover(x - size, y) * fx
    const lower = cover(x, y - size) * (1 - fx) + cover(x - size, y - size) * fx
    const thick = upper * (1 - fy) + lower * fy + (((x + y) & 1) - 0.5) * 0.012
    if (thick > 0.56) tile.data[y * size + x] = tone
  }
  return tile
}
