import { GH, GW } from './globe-grid'
import { EARTH, RAD, v3, type V3 } from './land'
import packed from './tongues.json'

/** Where languages are spoken: every language reaches out from centers with decaying
 * strength. There are no borders; where several reach, people speak all of them.
 * `ui/tools/survey-tongues.ts` writes the file from `content/world/tongues.yaml`. */

export interface TongueCenter {
  lat: number
  lon: number
  at: V3
  reach: number
  strength: number
}

export interface Tongue {
  id: string
  code: string
  name: string
  own: string
  from: readonly TongueCenter[]
}

export const TONGUES: readonly Tongue[] = packed.map(({ from, ...tongue }) => ({
  ...tongue,
  from: from.map(([lat, lon, reach, strength]) => ({ lat, lon, at: v3(lat, lon), reach, strength })),
}))

const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const kilometers = (a: V3, b: V3): number => Math.acos(Math.max(-1, Math.min(1, dot(a, b)))) * EARTH
const heard = (strength: number, share: number): number => share < 1 ? strength * (1 - share * share) ** 2 : 0
const BESIDE = 0.38
const cache = new Map<string, readonly Tongue[]>()

/** Languages spoken at `(lat, lon)`, strongest first, at most four.
 * Where nothing reaches, falls back to the nearest language. */
export function heardAt(lat: number, lon: number): readonly Tongue[] {
  const key = `${lat.toFixed(2)},${lon.toFixed(2)}`
  const known = cache.get(key)
  if (known) return known
  const at = v3(lat, lon)
  const all: { tongue: Tongue; much: number }[] = []
  let far: { tongue: Tongue; much: number } | null = null

  for (const tongue of TONGUES) {
    let most = 0
    let least = Infinity
    for (const h of tongue.from) {
      const share = kilometers(h.at, at) / h.reach
      most = Math.max(most, heard(h.strength, share))
      least = Math.min(least, share / h.strength)
    }
    if (most > 0) all.push({ tongue, much: most })
    if (!far || 1 / least > far.much) far = { tongue, much: 1 / least }
  }

  all.sort((a, b) => b.much - a.much)
  const seen = new Set<string>()
  const one = all.filter(({ tongue }) => !seen.has(tongue.code) && Boolean(seen.add(tongue.code)))
  const list = one.length
    ? one.filter(h => h.much >= one[0].much * BESIDE).slice(0, 4).map(h => h.tongue)
    : far ? [far.tongue] : []

  if (cache.size > 4000) cache.clear()
  cache.set(key, list)
  return list
}

/** How much of a language is heard at a point, and how many kilometers off it is where nothing of it is. */
export function wayTo(code: string, at: V3): { much: number; off: number } {
  let [much, off] = [0, Infinity]
  for (const { at: center, reach, strength } of TONGUES.filter(tongue => tongue.code === code).flatMap(({ from }) => from)) {
    const far = kilometers(center, at)
    much = Math.max(much, heard(strength, far / reach))
    off = Math.min(off, Math.max(0, far - reach))
  }
  return { much, off }
}

/** The middle of where a language is spoken by most of its land, to turn the globe to. */
export function homeOf(code: string): { lat: number; lon: number } | null {
  const centers = TONGUES.filter(tongue => tongue.code === code).flatMap(({ from }) => from)
  if (centers.length === 0) return null
  // The one with the most of the language around it: Spanish turns to the Americas and not to the ocean between.
  const weight = (one: TongueCenter) => centers.reduce((sum, { at, reach, strength }) => { const near = Math.max(0, dot(one.at, at) - 0.7); return sum + near * reach * reach * strength }, 0)
  const best = centers.reduce((most, one) => { const heavy = weight(one); return heavy > most.heavy ? { one, heavy } : most }, { one: centers[0], heavy: -1 }).one
  return { lat: best.lat, lon: best.lon }
}

/** Everywhere one language code is spoken across the 2400x1200 globe, 0..255. */
export function reachOf(code: string, ground: Uint8Array): Uint8Array {
  const out = new Uint8Array(GW * GH)
  const from = TONGUES.filter(t => t.code === code).flatMap(t => t.from)
  for (const h of from) {
    const up = h.reach / 111.2
    const y0 = Math.max(0, Math.floor((90 - h.lat - up) / 180 * GH))
    const y1 = Math.min(GH - 1, Math.ceil((90 - h.lat + up) / 180 * GH))
    for (let y = y0; y <= y1; y += 1) {
      const la = 90 - (y + 0.5) / GH * 180
      const half = Math.min(
        GW / 2,
        Math.ceil(up / Math.max(0.06, Math.cos(Math.min(88, Math.abs(la)) * RAD)) / 360 * GW) + 2,
      )
      const mid = Math.floor((h.lon + 180) / 360 * GW)
      for (let e = -half; e < half; e += 1) {
        const x = ((mid + e) % GW + GW) % GW
        const n = y * GW + x
        if (!ground[n]) continue
        const share = kilometers(h.at, v3(la, (x + 0.5) / GW * 360 - 180)) / h.reach
        if (share < 1) out[n] = Math.max(out[n], Math.round(heard(h.strength, share) * 255))
      }
    }
  }
  return out
}

/** Which languages people speak where, on a grid over the whole globe: the two that are heard most in each cell,
 * by their numbers in `codes`, and how much of what is heard there is the first of them, from 0 to 255. */
export interface Babel { width: number; height: number; codes: readonly string[]; first: Uint16Array; second: Uint16Array; share: Uint8Array }

/** The first of two has more than this of what is heard, where the second one does not count (see `heardAt()`). */
const ALONE = Math.round(255 / (1 + BESIDE))
/** The other language that people speak in a cell, or 0 where next to nobody speaks another one. */
export const secondIn = ({ second, share }: Babel, n: number): number => share[n] <= ALONE ? second[n] : 0

let babelMade: Babel | null = null
export function babel(): Babel {
  if (babelMade) return babelMade
  const [width, height] = [720, 360]
  const size = width * height
  const codes = [...new Set(TONGUES.map(({ code }) => code))]
  const nth = new Map(codes.map((code, index) => [code, index + 1]))
  const [first, second] = [new Uint16Array(size), new Uint16Array(size)]
  const [most, next] = [new Float32Array(size), new Float32Array(size)]
  const rows = Array.from({ length: height }, (_, row) => { const lat = (90 - (row + 0.5) / height * 180) * RAD; return { up: Math.sin(lat), out: Math.cos(lat) } })
  const turns = Array.from({ length: width }, (_, column) => { const lon = ((column + 0.5) / width * 360 - 180) * RAD; return { cos: Math.cos(lon), sin: Math.sin(lon) } })
  for (const { code, from } of TONGUES) {
    const one = nth.get(code)!
    for (const { lat, lon, reach, strength } of from) {
      // Somewhat farther than where it is heard, so that no land is without a language.
      const far = reach * 1.35
      const up = far / 111.2
      const middle = Math.floor((lon + 180) / 360 * width)
      const [s, c, cosLon, sinLon] = [Math.sin(lat * RAD), Math.cos(lat * RAD), Math.cos(lon * RAD), Math.sin(lon * RAD)]
      for (let row = Math.max(0, Math.floor((90 - lat - up) / 180 * height)); row <= Math.min(height - 1, Math.ceil((90 - lat + up) / 180 * height)); row += 1) {
        const half = Math.min(width / 2, Math.ceil(up / Math.max(0.06, rows[row].out) / 360 * width) + 1)
        for (let off = -half; off < half; off += 1) {
          const column = ((middle + off) % width + width) % width
          const near = rows[row].up * s + rows[row].out * c * (turns[column].cos * cosLon + turns[column].sin * sinLon)
          const share = Math.acos(Math.max(-1, Math.min(1, near))) * EARTH / far
          if (share >= 1) continue
          const much = strength * (1 - share * share) ** 2
          const n = row * width + column
          if (first[n] === one) most[n] = Math.max(most[n], much)
          else if (much > most[n]) { second[n] = first[n]; next[n] = most[n]; first[n] = one; most[n] = much } else if (second[n] === one) next[n] = Math.max(next[n], much)
          else if (much > next[n]) { second[n] = one; next[n] = much }
        }
      }
    }
  }
  const share = new Uint8Array(size)
  for (let n = 0; n < size; n += 1) share[n] = first[n] ? Math.round(most[n] / (most[n] + next[n]) * 255) : 0
  return babelMade = { width, height, codes, first, second, share }
}
