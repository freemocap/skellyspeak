import { parse as parseYaml } from 'yaml'
import tonguesSource from '../../../../content/world/tongues.yaml?raw'
import { GH, GW } from './globe-grid'
import { EARTH, RAD, v3, type V3 } from './land'

/** Where languages are spoken: every language reaches out from centers with decaying
 * strength. There are no borders; where several reach, people speak all of them. */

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

interface RawTongue {
  id: string
  code: string
  name: string
  own: string
  from: { lat: number; lon: number; reach: number; strength?: number }[]
}

interface RawTonguesDoc {
  schema_version: number
  revision: string
  tongues: RawTongue[]
}

const rawDoc = parseYaml(tonguesSource) as RawTonguesDoc

export const TONGUES: readonly Tongue[] = rawDoc.tongues.map(entry => ({
  id: entry.id,
  code: entry.code,
  name: entry.name,
  own: entry.own,
  from: entry.from.map(h => ({
    lat: h.lat,
    lon: h.lon,
    at: v3(h.lat, h.lon),
    reach: h.reach,
    strength: h.strength ?? 1,
  })),
}))

const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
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
      const share = Math.acos(Math.max(-1, Math.min(1, dot(h.at, at)))) * EARTH / h.reach
      if (share < 1) most = Math.max(most, h.strength * (1 - share * share) ** 2)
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
        const share = Math.acos(Math.max(-1, Math.min(1, dot(h.at, v3(la, (x + 0.5) / GW * 360 - 180))))) * EARTH / h.reach
        if (share < 1) out[n] = Math.max(out[n], Math.round(h.strength * (1 - share * share) ** 2 * 255))
      }
    }
  }
  return out
}
