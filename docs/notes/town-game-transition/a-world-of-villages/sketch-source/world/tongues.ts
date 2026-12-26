import list from '../../where-languages-are-spoken.txt'
import { EARTH, GH, GW, v3, type V3 } from './earth'
/** Where languages are spoken: every one has places it reaches out from. There are no lines. Where the reach of several
 * overlaps, people speak all of them. */
export interface Tongue { id: string; code: string; name: string; own: string; from: { at: V3; reach: number; strength: number }[] }
export const TONGUES: Tongue[] = list.split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('#')).map(line => { const [id, code, name, own, ...from] = line.split(';'); return { id, code, name, own, from: from.filter(Boolean).map(t => { const [lat, lon, reach, strength = 1] = t.split(',').map(Number); return { at: v3(lat, lon), reach, strength } }) } })
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], BESIDE = .38
const cache = new Map<string, Tongue[]>()
/** What is spoken at a point, the strongest first. Where nothing reaches, the nearest does. */
export function heardAt(lat: number, lon: number): Tongue[] {
  const key = `${lat.toFixed(2)},${lon.toFixed(2)}`, known = cache.get(key); if (known) return known
  const at = v3(lat, lon), all: { tongue: Tongue; much: number }[] = []; let far: { tongue: Tongue; much: number } | null = null
  for (const tongue of TONGUES) { let most = 0, least = Infinity; for (const h of tongue.from) { const share = Math.acos(Math.max(-1, Math.min(1, dot(h.at, at)))) * EARTH / h.reach; if (share < 1) most = Math.max(most, h.strength * (1 - share * share) ** 2); least = Math.min(least, share / h.strength) } if (most > 0) all.push({ tongue, much: most }); if (!far || 1 / least > far.much) far = { tongue, much: 1 / least } }
  all.sort((a, b) => b.much - a.much); const seen = new Set<string>(), one = all.filter(({ tongue }) => !seen.has(tongue.code) && seen.add(tongue.code)), list = one.length ? one.filter(h => h.much >= one[0].much * BESIDE).slice(0, 4).map(h => h.tongue) : [far!.tongue]
  if (cache.size > 4000) cache.clear(); cache.set(key, list); return list
}
/** Everywhere one language is spoken, over the whole globe, 0 to 255. */
export function reachOf(code: string, ground: Uint8Array): Uint8Array {
  const out = new Uint8Array(GW * GH), from = TONGUES.filter(t => t.code === code).flatMap(t => t.from)
  for (const h of from) {
    const lat = Math.asin(h.at[1]) * 180 / Math.PI, up = h.reach / 111.2, y0 = Math.max(0, Math.floor((90 - lat - up) / 180 * GH)), y1 = Math.min(GH - 1, Math.ceil((90 - lat + up) / 180 * GH)), lon = Math.atan2(h.at[2], h.at[0]) * 180 / Math.PI
    for (let y = y0; y <= y1; y++) { const la = 90 - (y + .5) / GH * 180, half = Math.min(GW / 2, Math.ceil(up / Math.max(.06, Math.cos(Math.min(88, Math.abs(la)) * Math.PI / 180)) / 360 * GW) + 2), mid = Math.floor((lon + 180) / 360 * GW); for (let e = -half; e < half; e++) { const x = ((mid + e) % GW + GW) % GW, n = y * GW + x; if (!ground[n]) continue; const share = Math.acos(Math.max(-1, Math.min(1, dot(h.at, v3(la, (x + .5) / GW * 360 - 180))))) * EARTH / h.reach; if (share < 1) out[n] = Math.max(out[n], Math.round(h.strength * (1 - share * share) ** 2 * 255)) } }
  }
  return out
}
