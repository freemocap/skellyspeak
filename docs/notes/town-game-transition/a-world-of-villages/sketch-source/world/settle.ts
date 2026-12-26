import { hash2 } from '@domain/noise'
import { DEG, GH, GW, KINDS, RAD, kmTo, turned, type At, type Globe } from './earth'

/** Throwaway: a place about every 140 km, all over the globe. Where one is comes from the seed; what it is, from the land it is on. */
export interface Found extends At { id: string; icon: string | null }
const DENSE: Record<string, number> = { ice: .03, tundra: .3, taiga: .55, temperate: .96, steppe: .66, desert: .4, savanna: .88, jungle: .8, rock: .5, snowcap: .1 }
const APART = 1.26
/** What there is to find besides villages, by what grows there. */
const FINDS: Record<string, string[]> = {
  ice: ['radio', 'cave'], tundra: ['spring', 'radio', 'balls'], taiga: ['bus', 'cave', 'spring', 'radio'], temperate: ['bus', 'radio', 'balls', 'pools', 'cave'], steppe: ['balls', 'radio', 'spring', 'salt'],
  desert: ['salt', 'spring', 'bus', 'balls'], savanna: ['ceiba', 'bus', 'pools', 'balls'], jungle: ['ceiba', 'pools', 'canoe', 'cenote', 'cave'], rock: ['cave', 'volcano', 'spring', 'radio'], snowcap: ['cave', 'volcano'],
}
export function settle(globe: Globe, taken: readonly At[]): Found[] {
  const found: Found[] = [], at = (lat: number, lon: number) => Math.max(0, Math.min(GH - 1, Math.floor((90 - lat) / 180 * GH))) * GW + Math.floor((turned(lon) + 180) / 360 * GW) % GW
  const buckets = new Map<string, At[]>(), key = (a: number, o: number) => `${a}:${(o + 60) % 60}`, add = (p: At) => { const k = key(Math.floor((p.lat + 90) / 6), Math.floor((p.lon + 180) / 6)); buckets.set(k, [...buckets.get(k) ?? [], p]) }
  const crowded = (p: At, km: number) => { const a = Math.floor((p.lat + 90) / 6), o = Math.floor((p.lon + 180) / 6), wide = Math.min(29, Math.ceil(1 / Math.max(.05, Math.cos(p.lat * RAD)))); for (let d = -1; d <= 1; d++) for (let e = -wide; e <= wide; e++) for (const q of buckets.get(key(a + d, o + e)) ?? []) if (kmTo(p, q) < km) return true; return false }
  for (const p of taken) add(p)
  for (let row = 0; row < 104; row++) {
    const lat = -56 + row * APART, count = Math.max(1, Math.round(360 * Math.cos(lat * RAD) / APART))
    for (let i = 0; i < count; i++) for (let turn = 0; turn < 3; turn++) {
      const la = lat + (hash2(row * 7 + turn, i, 301) - .5) * APART * .9, lo = turned((i + .5 + (hash2(row * 7 + turn, i, 302) - .5) * .9) / count * 360 - 180), n = at(la, lo), g = globe.ground[n]
      if (!g) continue; const kind = KINDS[g - 1]; if (hash2(row, i, 303) > DENSE[kind]) break
      const here = { lat: Math.round(la * 100) / 100, lon: Math.round(lo * 100) / 100 }; if (crowded(here, 88) || taken.some(p => Math.abs(p.lat - la) < 2 && kmTo(p, here) < 118)) continue
      // A beach is next to the sea, a light stands on it, and a canoe needs a river.
      let sea = false, wet = 0; for (let d = -2; d <= 2; d++) for (let e = -2; e <= 2; e++) { const m = n + d * GW + e; if (Math.hypot(d, e) < 1.6 && !globe.ground[m]) sea = true; wet = Math.max(wet, globe.river[m] ?? 0) }
      const roll = hash2(row, i, 304), pool = [...FINDS[kind], ...sea ? ['lighthouse', 'lighthouse', ...Math.abs(la) < 32 ? ['turtle', 'turtle'] : []] : [], ...wet ? ['canoe', 'canoe'] : []]
      found.push({ id: `w${row}-${i}`, ...here, icon: roll < .36 ? pool[Math.floor(roll / .36 * pool.length)] : null }); add(here); break
    }
  }
  void DEG; return found
}
