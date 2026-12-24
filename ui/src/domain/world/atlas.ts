import { DRY, LAKES, LANDMASSES, RANGES, WET, type Patch, type Point } from './coastline'
import { fractal2, noise3 } from './noise'
import { drained } from './work'

/** The world as a grid of ground kinds, unrolled so a planet painter can look up
 * any latitude and longitude at once. */
export const LAND_KINDS = ['ice', 'tundra', 'taiga', 'temperate', 'steppe', 'desert', 'savanna', 'jungle', 'rock', 'snowcap'] as const
export type LandKind = typeof LAND_KINDS[number]

export interface Atlas {
  width: number
  height: number
  /** 0 is water; otherwise one more than the index into LAND_KINDS. */
  ground: Uint8Array
  /** Steps from the nearest shore, up to 255, measured over water. */
  offshore: Uint8Array
  /** High ground above 76, for light and shade on slopes; below that, a slow
   * drift from dark to light that keeps plains from looking painted flat. */
  relief: Uint8Array
}

export const cellFor = (atlas: Pick<Atlas, 'width' | 'height'>, lat: number, lon: number): number => {
  const x = Math.floor((((lon + 180) % 360 + 360) % 360) / 360 * atlas.width) % atlas.width
  const y = Math.max(0, Math.min(atlas.height - 1, Math.floor((90 - lat) / 180 * atlas.height)))
  return y * atlas.width + x
}

export const isLand = (atlas: Atlas, lat: number, lon: number): boolean => atlas.ground[cellFor(atlas, lat, lon)] > 0

function fill(mask: Uint8Array, width: number, height: number, ring: readonly Point[], value: number): void {
  for (let row = 0; row < height; row += 1) {
    const lat = 90 - ((row + 0.5) / height) * 180
    const crossings: number[] = []
    for (let index = 0; index < ring.length; index += 1) {
      const [x1, y1] = ring[index]
      const [x2, y2] = ring[(index + 1) % ring.length]
      if ((y1 > lat) !== (y2 > lat)) crossings.push(x1 + ((lat - y1) / (y2 - y1)) * (x2 - x1))
    }
    crossings.sort((a, b) => a - b)
    for (let index = 0; index + 1 < crossings.length; index += 2) {
      const from = Math.ceil(((crossings[index] + 180) / 360) * width - 0.5)
      const to = Math.floor(((crossings[index + 1] + 180) / 360) * width - 0.5)
      for (let x = from; x <= to; x += 1) mask[row * width + ((x % width) + width) % width] = value
    }
  }
}

function toSpine(lon: number, lat: number, spine: readonly Point[]): number {
  const squeeze = Math.cos((lat * Math.PI) / 180)
  let best = Infinity
  for (let index = 0; index + 1 < spine.length; index += 1) {
    const [x1, y1] = spine[index]
    const [x2, y2] = spine[index + 1]
    const dx = (x2 - x1) * squeeze
    const dy = y2 - y1
    const px = (lon - x1) * squeeze
    const py = lat - y1
    const t = Math.max(0, Math.min(1, (px * dx + py * dy) / (dx * dx + dy * dy || 1)))
    best = Math.min(best, Math.hypot(px - dx * t, py - dy * t))
  }
  return best
}

const felt = (patches: readonly Patch[], lon: number, lat: number) =>
  patches.reduce((most, patch) => Math.max(most, 1 - Math.hypot((lon - patch.lon) / patch.rx, (lat - patch.lat) / patch.ry)), -1)

function climate(lat: number, lon: number, high: number, ragged: number): LandKind {
  const cold = Math.abs(lat) + ragged * 7
  if (lat < -62 || (lat > 59 && lon > -57 && lon < -18 && lat < 84 && (lon < -26 || lat > 67.5)) || lat > 81) return 'ice'
  if (high > 0.72) return 'snowcap'
  if (high > 0.42) return cold > 58 ? 'snowcap' : 'rock'
  if (cold > 68) return 'tundra'
  if (cold > 53) return 'taiga'
  const dry = felt(DRY, lon, lat) + ragged * 0.6
  const wet = felt(WET, lon, lat) + ragged * 0.6
  if (dry > 0.06 && dry > wet) return 'desert'
  if (dry > -0.16 && wet < 0) return Math.abs(lat) > 30 ? 'steppe' : 'savanna'
  if (wet > 0.02) return 'jungle'
  if (Math.abs(lat) < 23 + ragged * 6) return 'savanna'
  if (cold > 44 && lon > 30 + ragged * 34 && lon < 116 + ragged * 34 && lat < 54) return 'steppe'
  return 'temperate'
}

/** Rows surveyed between pauses: a few milliseconds' work. */
const ROWS = 6

/** Draws up the atlas a few rows at a time, so a caller can spread the work out. */
export function* surveying(width: number, height: number): Generator<void, Atlas, void> {
  const outline = new Uint8Array(width * height)
  for (const ring of Object.values(LANDMASSES)) fill(outline, width, height, ring, 1)
  for (const ring of Object.values(LAKES)) fill(outline, width, height, ring, 0)

  const ground = new Uint8Array(width * height)
  const relief = new Uint8Array(width * height)
  const nearRange = RANGES.map(range => {
    const lons = range.spine.map(point => point[0])
    const lats = range.spine.map(point => point[1])
    const margin = range.reach * 2.4
    return { ...range, west: Math.min(...lons) - margin * 1.6, east: Math.max(...lons) + margin * 1.6, south: Math.min(...lats) - margin, north: Math.max(...lats) + margin }
  })
  for (let y = 0; y < height; y += 1) {
    if (y % ROWS === 0) yield
    const lat = 90 - ((y + 0.5) / height) * 180
    const level = Math.cos((lat * Math.PI) / 180)
    const up = Math.sin((lat * Math.PI) / 180)
    for (let x = 0; x < width; x += 1) {
      const lon = ((x + 0.5) / width) * 360 - 180
      const turn = (lon * Math.PI) / 180
      const [sx, sy, sz] = [Math.cos(turn) * level * 38 + 60, up * 38 + 60, Math.sin(turn) * level * 38 + 60]
      // Look the outline up slightly off, so straight edges turn into coves and capes.
      const wobble = 1.5 * (width / 900)
      const shiftX = (noise3(sx, sy, sz, 11) - 0.5) * wobble * 2.4 / Math.max(0.3, level)
      const shiftY = (noise3(sx, sy, sz, 12) - 0.5) * wobble * 2.4
      const at = Math.max(0, Math.min(height - 1, Math.round(y + shiftY))) * width + (((Math.round(x + shiftX)) % width) + width) % width
      if (!outline[at]) continue
      let high = 0
      for (const range of nearRange) {
        if (lon < range.west || lon > range.east || lat < range.south || lat > range.north) continue
        const away = toSpine(lon, lat, range.spine) / range.reach
        if (away < 1.6) high = Math.max(high, range.height * (1 - away * 0.62) - 0.06)
      }
      const ragged = noise3(sx * 0.42, sy * 0.42, sz * 0.42, 13) * 0.6 + noise3(sx * 1.5, sy * 1.5, sz * 1.5, 15) * 0.4 - 0.5
      const rough = fractal2(sx * 2.2 + sz * 1.3, sy * 2.2, 14, 2) - 0.5
      const peak = high > 0 ? high + rough * 0.52 : 0
      const index = y * width + x
      ground[index] = LAND_KINDS.indexOf(climate(lat, lon, peak, ragged)) + 1
      relief[index] = Math.max(0, Math.min(255, Math.round((peak > 0 ? 0.3 + peak * 0.7 : (ragged + 0.5) * 0.3) * 255)))
    }
  }
  yield
  return { width, height, ground, relief, offshore: measureShore(ground, width, height) }
}

export const ATLAS_SIZE = { width: 900, height: 450 } as const
export const buildAtlas = (width: number = ATLAS_SIZE.width, height: number = ATLAS_SIZE.height): Atlas => drained(surveying(width, height))

/** How far each stretch of water lies from land, in grid steps (two-pass chamfer). */
function measureShore(ground: Uint8Array, width: number, height: number): Uint8Array {
  const far = new Float32Array(width * height).fill(255)
  for (let index = 0; index < far.length; index += 1) if (ground[index]) far[index] = 0
  const relax = (index: number, other: number, step: number) => { if (far[other] + step < far[index]) far[index] = far[other] + step }
  for (let pass = 0; pass < 2; pass += 1) {
    for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
      const index = y * width + x
      relax(index, y * width + ((x - 1 + width) % width), 1)
      if (y > 0) { relax(index, index - width, 1); relax(index, (y - 1) * width + ((x - 1 + width) % width), 1.4); relax(index, (y - 1) * width + ((x + 1) % width), 1.4) }
    }
    for (let y = height - 1; y >= 0; y -= 1) for (let x = width - 1; x >= 0; x -= 1) {
      const index = y * width + x
      relax(index, y * width + ((x + 1) % width), 1)
      if (y < height - 1) { relax(index, index + width, 1); relax(index, (y + 1) * width + ((x + 1) % width), 1.4); relax(index, (y + 1) * width + ((x - 1 + width) % width), 1.4) }
    }
  }
  return Uint8Array.from(far, value => Math.min(255, Math.round(value)))
}
