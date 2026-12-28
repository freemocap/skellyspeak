import { readLightning } from '../ipc/weather'
import { pixelsOf } from './picture'

/** Lightning that belongs together: one thundercloud, or a few of them side by side. */
export interface Thunder {
  /** Where it is, on a sphere around the Earth: toward 0° north and east, toward 90° east, and north. */
  readonly x: number
  readonly y: number
  readonly z: number
  /** How often it strikes there, from 0 to 1. */
  readonly often: number
}

const [WIDTH, HEIGHT] = [1440, 720]
/** How many cells of the picture, each a quarter of a degree wide, make one cloud. */
const CLOUD = 6
const RAD = Math.PI / 180

/** Finds the strikes in NOAA's picture. It is clear where there are none, pale yellow where there are few, and red
 * where there are many. */
export function thunderFrom(pixels: Uint8ClampedArray, width = WIDTH, height = HEIGHT): Thunder[] {
  /** The sum of all spots that were struck lies over the middle of them. */
  const clouds = new Map<number, { often: number; sum: [number, number, number] }>()
  for (let row = 0; row < height; row += 1) for (let column = 0; column < width; column += 1) {
    const n = (row * width + column) * 4
    if (pixels[n + 3] < 128) continue
    const key = Math.floor(row / CLOUD) * width + Math.floor(column / CLOUD)
    const cloud = clouds.get(key) ?? { often: 0, sum: [0, 0, 0] }
    clouds.set(key, cloud)
    const [lat, lon] = [(90 - (row + 0.5) / height * 180) * RAD, ((column + 0.5) / width * 360 - 180) * RAD]
    cloud.often = Math.max(cloud.often, 1 - pixels[n + 1] / 255)
    cloud.sum = [cloud.sum[0] + Math.cos(lat) * Math.cos(lon), cloud.sum[1] + Math.cos(lat) * Math.sin(lon), cloud.sum[2] + Math.sin(lat)]
  }
  return [...clouds.values()].map(({ often, sum }) => {
    const long = Math.hypot(...sum)
    return { x: sum[0] / long, y: sum[1] / long, z: sum[2] / long, often }
  })
}

export const loadThunder = async (): Promise<Thunder[]> => thunderFrom(await pixelsOf(`data:image/png;base64,${await readLightning()}`, WIDTH, HEIGHT))
