/** How the land lies in each cell of the globe: what grows there and how mountainous it is, from land cover seen by
 * satellites and from measured heights. */
import { GH, GW } from '../../src/domain/world/globe-grid'
import { KINDS, v3 } from '../../src/domain/world/land'
import { noise3 } from '../../src/domain/world/noise'
import { W, cover, heights } from './raw'

/** Samples across a cell. */
const EACH = W / GW
const [ICE, TUNDRA, TAIGA, TEMPERATE, STEPPE, DESERT, SAVANNA, JUNGLE, ROCK, SNOWCAP] = KINDS.map((_, nth) => nth)

/** Above this there is snow all year, in meters. */
const snowline = (far: number): number => far < 30 ? 5200 : Math.max(0, 5200 - (far - 30) * 118)

/** Climates do not change along a line, so how far from the equator it is wavers by a few degrees from place to place. */
function wavering(lat: number, lon: number): number {
  const [x, y, z] = v3(lat, lon)
  return Math.abs(lat) + (noise3(x * 9 + 40, y * 9 + 40, z * 9 + 40, 31) - 0.5) * 11 + (noise3(x * 60 + 40, y * 60 + 40, z * 60 + 40, 32) - 0.5) * 5
}

/** What a class of the IGBP is in the app, so far from the equator and so high up. */
function kindOf(seen: number, far: number, polar: boolean, high: number, rugged: number): number {
  const tropics = far < 23.5
  switch (seen) {
    case 1: return far > 48 || high > 1200 ? TAIGA : TEMPERATE
    case 2: return far < 27 ? JUNGLE : TEMPERATE
    case 3: return TAIGA
    case 4: return tropics ? SAVANNA : TEMPERATE
    case 5: return far > 54 ? TAIGA : TEMPERATE
    case 6: return far > 58 ? TUNDRA : far > 30 ? STEPPE : SAVANNA
    case 7: return far > 57 ? TUNDRA : high > 3600 ? ROCK : far > 36 ? STEPPE : DESERT
    case 8: return far > 52 ? TAIGA : tropics ? SAVANNA : TEMPERATE
    case 9: return far > 68 ? TUNDRA : far > 55 ? TAIGA : far < 32 ? SAVANNA : TEMPERATE
    case 10: return far > 62 || high > 4300 ? TUNDRA : far < 24 && high < 2600 ? SAVANNA : STEPPE
    case 11: return far > 52 ? TAIGA : tropics ? JUNGLE : TEMPERATE
    case 12: case 14: return tropics ? SAVANNA : TEMPERATE
    case 15: return rugged > 700 && !polar ? SNOWCAP : ICE
    case 16: return rugged > 900 && high > snowline(far) ? SNOWCAP : far > 58 ? rugged > 500 ? ROCK : TUNDRA : rugged > 950 || high > 4200 ? ROCK : DESERT
    default: return -1
  }
}

/** From how much a cell goes up and down, in meters, to a number from 0 to 1: from 0.46 on there are mountains, and from
 * 0.7 on high ones. */
const steep = (meters: number): number => {
  const marks = [[0, 0], [150, 0.18], [700, 0.46], [1900, 0.7], [4500, 1]] as const
  const next = marks.findIndex(([at]) => meters < at)
  if (next < 0) return 1
  const [[a, from], [b, to]] = [marks[next - 1], marks[next]]
  return from + (meters - a) / (b - a) * (to - from)
}

/** `land` is how much of each cell is land. */
export function lieOfTheLand(land: Uint8Array): { kind: Uint8Array; relief: Uint8Array } {
  const [seen, high] = [cover(), heights()]
  const kind = new Uint8Array(GW * GH), relief = new Uint8Array(GW * GH)
  const known = new Int8Array(GW * GH).fill(-1)
  for (let y = 0; y < GH; y += 1) {
    const lat = 90 - (y + 0.5) / GH * 180
    for (let x = 0; x < GW; x += 1) {
      const cell = y * GW + x
      if (!land[cell]) continue
      const votes = new Map<number, number>()
      let [sum, dry, top, low] = [0, 0, -1e4, 1e4]
      // A little of the cells around it counts as well, or a mountain between two of them would be none.
      for (let b = -1; b <= EACH; b += 1) for (let a = -1; a <= EACH; a += 1) {
        const from = Math.max(0, Math.min(GH * EACH - 1, y * EACH + b)) * W + (x * EACH + a + W) % W
        const inside = a >= 0 && b >= 0 && a < EACH && b < EACH
        const meters = high[from]
        if (seen[from] !== 17 || meters > 0) { top = Math.max(top, meters); low = Math.min(low, Math.max(meters, -450)) }
        if (!inside) continue
        if (seen[from] > 0 && seen[from] !== 17 && seen[from] !== 13) votes.set(seen[from], (votes.get(seen[from]) ?? 0) + 1)
        if (meters > -450) { sum += meters; dry += 1 }
      }
      const rugged = Math.max(0, top - low), mean = dry > 0 ? sum / dry : 0
      const far = wavering(lat, (x + 0.5) / GW * 360 - 180)
      relief[cell] = Math.round(steep(rugged) * 63)
      const counts = new Map<number, number>()
      for (const [one, count] of votes) { const as = kindOf(one, far, lat < -60, mean, rugged); if (as >= 0) counts.set(as, (counts.get(as) ?? 0) + count) }
      const best = [...counts].sort((one, other) => other[1] - one[1])[0]
      if (best) known[cell] = best[0]
      else if (lat < -60) known[cell] = ICE
    }
  }
  // Towns, and islands too small for the satellite, are like what lies around them.
  for (let left = true, round = 0; left && round < 60; round += 1) {
    left = false
    const found: [number, number][] = []
    for (let cell = 0; cell < known.length; cell += 1) {
      if (!land[cell] || known[cell] >= 0) continue
      const near = around(cell).map(other => known[other]).filter(one => one >= 0)
      if (near.length > 0) found.push([cell, near.sort((one, other) => near.filter(is => is === other).length - near.filter(is => is === one).length)[0]])
      else left = true
    }
    if (found.length === 0) break
    for (const [cell, is] of found) known[cell] = is
  }
  // A single cell unlike all others around it is a speck and no landscape.
  for (let round = 0; round < 2; round += 1) {
    const before = known.slice()
    for (let cell = GW; cell < known.length - GW; cell += 1) {
      if (before[cell] < 0) continue
      const near = around(cell).map(other => before[other]).filter(one => one >= 0)
      const same = near.filter(one => one === before[cell]).length
      if (near.length < 5 || same > 1) continue
      const most = near.reduce((best, one) => near.filter(is => is === one).length > near.filter(is => is === best).length ? one : best)
      known[cell] = most
    }
  }
  for (let cell = 0; cell < known.length; cell += 1) if (land[cell]) {
    const lat = 90 - (Math.floor(cell / GW) + 0.5) / GH * 180
    kind[cell] = 1 + (known[cell] >= 0 ? known[cell] : byLatitude(Math.abs(lat)))
  }
  return { kind, relief }
}

/** For an island alone in the sea. */
const byLatitude = (far: number): number => far > 72 ? ICE : far > 58 ? TUNDRA : far > 26 ? TEMPERATE : JUNGLE

function around(cell: number): number[] {
  const x = cell % GW, l = x ? cell - 1 : cell + GW - 1, r = x < GW - 1 ? cell + 1 : cell + 1 - GW
  return [l, r, cell - GW, cell + GW, l - GW, r - GW, l + GW, r + GW].filter(other => other >= 0 && other < GW * GH)
}
