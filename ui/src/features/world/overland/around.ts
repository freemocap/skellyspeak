import { DEG, KM, LINE, RAD, ragAt, type At } from '../../../domain/world/land'
import { ASKED, COUNTRY, MAP_TILE, type LandAround } from '../../../domain/world/outskirts'
import { landIn, outlinesNear, shoreIn } from '../../../domain/world/outlines'
import { alongRivers, bent, crooked, swelling } from './leaf'
import { FOOTHOLD, LT, T, growsAt, offPage, pageNear } from './page'
import { footOn } from './portraits'
import type { LoadedOverlandGlobe } from './project'

/** What the map says about the land around a village, for whoever draws it from close by. */

/** Whatever lies farther from the edge of free land than this, in tiles of a village, has nothing to do with it. */
const FAR = 15

/** Where the country around a place begins on its page of the map: its upper left corner, in tiles of that page. */
function cornerOf(at: At) {
  const on = pageNear(at.lat, at.lon), middle = footOn(on, at)
  return { on, middle, x: middle.x - COUNTRY.width / 2 / MAP_TILE, y: middle.y - 0.5 - COUNTRY.height / 2 / MAP_TILE }
}

/** How far inside of free land the country around a place lies, spot by spot, in tiles of a village (see `Around`), and nothing where
 * all of it is free. `places` are the ones that hold the brambles back. The edge is where the leaves of the map have it. */
export function freeAround(at: At, places: readonly (At & { reachKm: number })[]): number[] | null {
  const { on, ...corner } = cornerOf(at)
  const holds = places.filter(({ reachKm }) => reachKm > 0).map(place => ({ ...footOn(on, place), reach: place.reachKm / KM }))
  const [columns, rows] = [COUNTRY.width / ASKED + 1, COUNTRY.height / ASKED + 1]
  const spots = Array.from({ length: columns * rows }, (_, n) => {
    const x = corner.x + (n % columns) * ASKED / MAP_TILE, y = corner.y + Math.floor(n / columns) * ASKED / MAP_TILE
    const spot = offPage(on, x, y), squeeze = Math.cos(spot.lat * RAD) / Math.cos(on.lat * RAD)
    const inside = Math.max(-FAR, ...holds.map(hold => hold.reach - Math.hypot((x - hold.x) * squeeze, y - hold.y))) + ragAt(spot.lat, spot.lon) - LINE
    return Math.round(Math.max(-FAR, Math.min(FAR, inside * MAP_TILE)))
  })
  return spots.every(spot => spot === FAR) ? null : spots
}

/** So far out nobody asks how far the shore is, in tiles of a village. */
const AT_SEA = 36
/** One tile of a village is so many pixels of a leaf, and every place has so much room around it, in those tiles. */
const PIXELS = LT / MAP_TILE, ROOM = FOOTHOLD / T * MAP_TILE

/** What grows on each tile of the country around a place, and where the sea is, just as the leaves of the map have it. */
export function* landAround(at: At, { globe, outlines }: LoadedOverlandGlobe): Generator<void, LandAround, void> {
  const { on, ...corner } = cornerOf(at), { width, height } = COUNTRY, beyond = AT_SEA / MAP_TILE
  const { lat: north, lon: west } = offPage(on, corner.x - beyond, corner.y - beyond), [wide, high] = [width + 2 * AT_SEA, height + 2 * AT_SEA]
  const window = { west, north, across: on.step / MAP_TILE, down: KM / DEG / MAP_TILE, width: wide, height: high }
  const near = yield* outlinesNear(outlines, window), land = landIn(near, window)
  for (let y = 0; y < high; y += 1) for (let x = 0; x < wide; x += 1) land[y * wide + x] = Math.max(land[y * wide + x], Math.min(1, ROOM - Math.hypot(x + 0.5 - wide / 2, (y + 0.5 - high / 2) * 1.15)))
  yield
  const far = shoreIn(land, wide, high, AT_SEA), kinds = new Uint8Array(width * height), shore = new Float32Array(width * height), swell = new Float32Array(width * height)
  const grown = new Map<number, number>()
  const grows = (x: number, y: number): number => {
    const key = y * 4096 + x, known = grown.get(key)
    if (known !== undefined) return known
    const { lat, lon } = offPage(on, x + 0.5, y + 0.5), is = growsAt(globe, lat, lon)
    grown.set(key, is)
    return is
  }
  for (let y = 0; y < height; y += 1) {
    if (y % 16 === 0) yield
    for (let x = 0; x < width; x += 1) {
      const n = y * width + x, from = far[(y + AT_SEA) * wide + x + AT_SEA], [X, Y] = [corner.x + (x + 0.5) / MAP_TILE, corner.y + (y + 0.5) / MAP_TILE]
      kinds[n] = grows(Math.floor(X + bent(on, X, Y, 0)), Math.floor(Y + bent(on, X, Y, 1)))
      shore[n] = Math.abs(from) < 12 ? from + crooked(on, X, Y) / PIXELS : from
      swell[n] = swelling(on, X, Y)
    }
  }
  const river = new Float32Array(width * height).fill(-AT_SEA)
  alongRivers(on, near, { x: corner.x, y: corner.y, wide: width * PIXELS, high: height * PIXELS }, (left, top, r) => {
    const [cx, cy, reach] = [left / PIXELS - 0.5, top / PIXELS - 0.5, r / PIXELS + 1]
    for (let y = Math.max(0, Math.ceil(cy - reach)); y <= Math.min(height - 1, cy + reach); y += 1) for (let x = Math.max(0, Math.ceil(cx - reach)); x <= Math.min(width - 1, cx + reach); x += 1) {
      const n = y * width + x
      river[n] = Math.max(river[n], reach - 1 - Math.hypot(x - cx, (y - cy) / 0.86))
    }
  })
  return { kinds, shore, swell, river }
}
