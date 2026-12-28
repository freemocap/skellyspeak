import { readClouds } from '../ipc/weather'
import { pixelsOf } from './picture'

/** Clouds as a satellite of NASA saw them on one day, all around the world. */
export interface CloudCover {
  /** The day they were seen, in UTC. */
  day: string
  width: number
  height: number
  /** From 0 for a clear sky to 3 for the thickest clouds. */
  cover: Uint8Array
}

const [WIDTH, HEIGHT] = [720, 360]
/** From when on the satellite has a picture for every day. */
const FIRST = Date.UTC(2018, 0, 6)
const DAY_MS = 86_400_000

/** The last day of which there is a whole picture: the satellite takes all of one to see everything. */
export function dayOf(at: Date, now = new Date()): string {
  const last = Math.floor(now.getTime() / DAY_MS) * DAY_MS - DAY_MS
  return new Date(Math.max(FIRST, Math.min(last, Math.floor(at.getTime() / DAY_MS) * DAY_MS))).toISOString().slice(0, 10)
}

/** Antarctica is as white as any cloud, so that nobody can tell one from the other there. This is where it begins, from the
 * north pole at 0 to the south pole at 1. */
const ICE = 0.862
/** Nothing can be seen in the polar night either. Toward both there are fewer and fewer clouds, over this part of the way. */
const FADES = 0.07
/** How far toward the equator the polar night may reach. */
const NIGHT = 0.2

/** Clouds are what is white in it. Of land and sea, some color is always missing. */
export function coverFrom(pixels: Uint8ClampedArray, day: string, width = WIDTH, height = HEIGHT): CloudCover {
  const cover = new Uint8Array(width * height)
  const black = (row: number, column: number) => { const n = (row * width + column) * 4; return pixels[n] + pixels[n + 1] + pixels[n + 2] < 24 }
  for (let column = 0; column < width; column += 1) {
    // Where something can be seen in this column, from the first row to the last.
    let first = 0, last = Math.min(height, Math.round(height * ICE))
    while (first < height * NIGHT && black(first, column)) first += 1
    while (last > height * (1 - NIGHT) && black(last - 1, column)) last -= 1
    for (let row = first; row < last; row += 1) {
      const n = row * width + column, toNight = first > 0 ? (row - first) / height : 1, toIce = (last - row) / height
      const white = Math.min(pixels[n * 4], pixels[n * 4 + 1], pixels[n * 4 + 2]) - Math.max(0, 1 - Math.min(toNight, toIce) / FADES) * 130
      cover[n] = white > 214 ? 3 : white > 168 ? 2 : white > 126 ? 1 : 0
    }
  }
  return { day, width, height, cover }
}

const known = new Map<string, Promise<CloudCover>>()
export function loadClouds(day: string): Promise<CloudCover> {
  const before = known.get(day)
  if (before) return before
  const coming = readClouds(day).then(async picture => coverFrom(await pixelsOf(`data:image/jpeg;base64,${picture}`, WIDTH, HEIGHT), day))
  known.set(day, coming)
  // Whoever asks again later may have better luck.
  coming.catch(() => known.delete(day))
  return coming
}
