import { hash2, noise2 } from '../../../domain/world/noise'
import { RAMPS, color, type Color } from './palette'
import { disc, put, sprite, type Sprite } from './pixels'

/** What is over the garden: the sky at each hour, the moon that is its clock, stars, clouds, and the sun that ends the night. */

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5]
const list = (tones: string): readonly Color[] => tones.split(' ').map(tone => color(tone))
/** From the top of it to the horizon. */
export const SKIES = {
  dusk: list('26265c 40357a 6e4a90 a85f8c dd7a76 f6a566 ffd07a'), night: list('0c1030 111a46 182659 24386f 355087 4f6d9d'),
  deep: list('060818 090d28 0f1638 172248 22325c'),
  dawn: list('4d62b0 7a7cc4 b38fc0 e79aa6 ffb482 ffd68a fff0b8'), day: list('4a9ade 66b0e6 86c4ec a6d5f0 c6e6f4 e2f3f4'),
} as const

export function skyOf(width: number, height: number, tones: readonly Color[]): Sprite {
  const art = sprite(width, height)
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
    const at = y / height * tones.length - 0.5 + (BAYER[(y & 3) * 4 + (x & 3)] / 16 - 0.47) * 0.95
    put(art, x, y, tones[Math.max(0, Math.min(tones.length - 1, Math.round(at)))])
  }
  return art
}

/** Where the stars are, and how bright each of them is, from 0 to 2. */
export const starsOf = (width: number, height: number): { x: number; y: number; bright: number; nth: number }[] =>
  Array.from({ length: Math.round(width * height / 260) }, (_, nth) => ({
    x: Math.floor(hash2(nth, 1, 3) * width), y: Math.floor(hash2(nth, 2, 3) ** 1.4 * height * 0.9),
    bright: hash2(nth, 3, 3) > 0.93 ? 2 : hash2(nth, 3, 3) > 0.6 ? 1 : 0, nth,
  }))

export const MOON = 23
export function moonOf(): Sprite {
  const art = sprite(MOON, MOON), [light, soft, dark] = list('fbf6e0 e9e2c8 cfc8b4'), middle = MOON / 2
  for (let y = 0; y < MOON; y += 1) for (let x = 0; x < MOON; x += 1) {
    const [a, b] = [(x + 0.5 - middle) / (middle - 0.6), (y + 0.5 - middle) / (middle - 0.6)]
    if (a * a + b * b > 1) continue
    const crater = [[-0.32, -0.3, 0.26], [0.28, 0.1, 0.32], [-0.2, 0.42, 0.18], [0.36, -0.46, 0.14]].some(([u, v, r]) => Math.hypot(a - u, b - v) < r)
    put(art, x, y, crater ? (noise2(x / 2, y / 2, 5) > 0.4 ? dark : soft) : a * 0.7 + b * 0.7 > 0.72 ? soft : light)
  }
  return art
}

export const SUN = 31
export function sunOf(): Sprite {
  const art = sprite(SUN, SUN), [heart, light, rim] = list('fffdea ffe98f ffc455'), middle = SUN / 2 - 0.5
  disc(art, middle, middle, 15, 15, rim); disc(art, middle, middle, 13.4, 13.4, light); disc(art, middle - 0.5, middle - 1, 10.4, 10.4, heart)
  return art
}

/** One of the clouds that drift by, flat below and in heaps above. */
export function cloudOf(seed: number): Sprite {
  const [width, height] = [46 + Math.floor(hash2(seed, 1, 7) * 34), 17], art = sprite(width, height), white = RAMPS.white
  const heaps = Array.from(
    { length: 6 },
    (_, nth) => ({ x: width * (0.14 + nth * 0.145), r: 3.6 + hash2(nth, seed, 8) * 5 * Math.sin((nth + 0.8) / 6.4 * Math.PI) })
  )
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
    const over = Math.max(...heaps.map(({ x: at, r }) => 1 - Math.hypot((x - at) / (r * 1.5), (y - 12) / r)))
    if (over <= 0 || y > 13) continue
    put(art, x, y, y > 11 ? white[3] : over < 0.3 && y < 9 ? white[5] : y > 8 ? white[4] : white[5])
  }
  return art
}
