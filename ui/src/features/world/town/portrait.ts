import type { At } from '../../../domain/world/land'
import { fractal2 } from '../../../domain/world/noise'
import { COUNTRY } from '../../../domain/world/outskirts'
import { TILE } from '../../../domain/world/town'
import { standAt, type Point } from '../../../domain/world/walker'
import { blank } from '../art/canvas'
import type { Rising } from './camera'
import { daylight, type Tint } from './light'
import type { Box, Scenery } from './scenery'
import { createTownView } from './view'

/** A village with all of the land around it in one still picture, as it lies on the map for whoever comes closer. Its edges
 * are soft, so that the land of the map goes over into it, and at the size at which one walks about in the village it is the
 * same picture, but for whoever and whatever moves there. */
export interface Portrait {
  /** The place that it is of, and where that is for a map which does not know it yet. */
  place: string
  at: At
  /** One of its pixels for each of the village. */
  art: HTMLCanvasElement
  /** What is under its soft edges, in strips along them, and where in it each of those lies. */
  rim: readonly (Point & { art: HTMLCanvasElement })[]
  /** Where it lies, from the corner of the village on, how large the village is, and all of it in those pixels. */
  whole: Box
  village: { width: number; height: number }
  /** Where somebody stands who has just come in, and what they look at first. */
  start: Point
  look: Point
  /** What rises there, and has to be in view then. */
  high: Rising | null
  /** The color of the daylight there. */
  tint: Tint
}

/** Where somebody stands who comes in by the road, and what they look at first: whatever the whole world knows the place
 * by, and otherwise what is before their feet. */
export const startIn = ({ map }: Scenery): Point => standAt(map.arrival)
export const lookIn = (scenery: Scenery): Point => { const { grand } = scenery, { x, y } = startIn(scenery); return grand ? { x: grand.x, y: grand.y + grand.box.top / 2 } : { x, y: y - 12 } }

/** So many tiles inside its edges it begins, up to so many more where they are ragged, and over so many all of it comes. */
const SOFT = { from: 0.5, ragged: 6, over: 5 }
/** From so many tiles inside its upper and lower edge on nothing shines through it, and from so many at its sides. */
const SOLID = SOFT.from + SOFT.ragged + SOFT.over
export const SOLID_IN = { x: SOLID * COUNTRY.width / COUNTRY.height * TILE, y: SOLID * TILE }
/** So many cells of the soft edge are a tile, across and down. */
const CELLS = 2
/** How much there is of the picture at a spot, in tiles from its corner, from 0 to 1. Its corners are round. */
export function shows(x: number, y: number): number {
  const [across, down] = [Math.abs(x / COUNTRY.width - 0.5) * 2, Math.abs(y / COUNTRY.height - 0.5) * 2], inside = (1 - (across ** 5 + down ** 5) ** 0.2) * COUNTRY.height / 2
  const much = Math.max(0, Math.min(1, (inside - SOFT.from - fractal2(x / 11, y / 9, 977, 3) * SOFT.ragged) / SOFT.over))
  return much * much * (3 - 2 * much)
}
let edges: HTMLCanvasElement | null = null
function softEdges(): HTMLCanvasElement {
  if (edges) return edges
  const [width, height] = [COUNTRY.width * CELLS, COUNTRY.height * CELLS], { art, paint } = blank(width, height), pixels = new Uint8ClampedArray(width * height * 4)
  for (let n = 0; n < width * height; n += 1) pixels[n * 4 + 3] = Math.round(shows((n % width + 0.5) / CELLS, (Math.floor(n / width) + 0.5) / CELLS) * 255)
  paint?.putImageData(new ImageData(pixels, width, height), 0, 0)
  return edges = art
}

/** So many rows of it are drawn at once. All of it would hold up a phone for longer than a frame. */
const BAND = 256
const NOBODY = new Map<string, number>()

/** Draws it. `sun` is how high the sun stands there, in degrees. */
export async function portraitOf(place: string, at: At, scenery: Scenery, sun: number, breathe: () => Promise<void>): Promise<Portrait> {
  const { whole, map } = scenery, { art, paint } = blank(whole.width, whole.height), view = createTownView(art)
  for (let top = 0; paint && top < whole.height; top += BAND) {
    const height = Math.min(BAND, whole.height - top)
    paint.save()
    paint.beginPath()
    paint.rect(0, top, whole.width, height)
    paint.clip()
    paint.translate(0, top)
    view.draw({ scenery, lens: { zoom: 1, width: whole.width, height }, eye: { x: whole.left, y: whole.top + top }, clock: 0, sunDegrees: 90, still: true, figures: [], motes: [], picked: null, hero: startIn(scenery), veils: NOBODY, xray: null, stirs: NOBODY, jolt: null, mark: null, flights: [], turn: null })
    paint.restore()
    await breathe()
  }
  const [across, down] = [Math.ceil(SOLID_IN.x), Math.ceil(SOLID_IN.y)], rim = [[0, 0, whole.width, down], [0, whole.height - down, whole.width, down], [0, down, across, whole.height - 2 * down], [whole.width - across, down, across, whole.height - 2 * down]].map(([x, y, width, height]) => {
    const strip = blank(width, height)
    if (paint) strip.paint?.drawImage(art, x, y, width, height, 0, 0, width, height)
    return { x, y, art: strip.art }
  })
  if (paint) {
    paint.globalCompositeOperation = 'destination-in'
    paint.imageSmoothingEnabled = true
    paint.drawImage(softEdges(), 0, 0, whole.width, whole.height)
  }
  return { place, at, art, rim, whole, village: { width: map.width * TILE, height: map.height * TILE }, start: startIn(scenery), look: lookIn(scenery), high: scenery.high ?? null, tint: daylight(sun) }
}
