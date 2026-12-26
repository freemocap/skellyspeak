import { GH, GW, type Globe } from './globe-grid'
import { KINDS, RAD, kmTo, turned, type At, type Kind } from './land'
import { hash2 } from './noise'

/** Places by chance, roughly every 140 km across the globe, avoiding written places. */
export interface ChancePlace extends At {
  id: string
  land: Kind
  icon: string | null
}

const DENSE: Record<Kind, number> = {
  ice: 0.03,
  tundra: 0.3,
  taiga: 0.55,
  temperate: 0.96,
  steppe: 0.66,
  desert: 0.4,
  savanna: 0.88,
  jungle: 0.8,
  rock: 0.5,
  snowcap: 0.1,
}

const APART = 1.26

const FINDS: Record<Kind, readonly string[]> = {
  ice: ['radio', 'cave'],
  tundra: ['spring', 'radio', 'balls'],
  taiga: ['bus', 'cave', 'spring', 'radio'],
  temperate: ['bus', 'radio', 'balls', 'pools', 'cave'],
  steppe: ['balls', 'radio', 'spring', 'salt'],
  desert: ['salt', 'spring', 'bus', 'balls'],
  savanna: ['ceiba', 'bus', 'pools', 'balls'],
  jungle: ['ceiba', 'pools', 'canoe', 'cenote', 'cave'],
  rock: ['cave', 'volcano', 'spring', 'radio'],
  snowcap: ['cave', 'volcano'],
}

export function settle(globe: Globe, taken: readonly At[]): ChancePlace[] {
  const found: ChancePlace[] = []
  const at = (lat: number, lon: number) =>
    Math.max(0, Math.min(GH - 1, Math.floor((90 - lat) / 180 * GH))) * GW
    + Math.floor((turned(lon) + 180) / 360 * GW) % GW

  const buckets = new Map<string, At[]>()
  const key = (a: number, o: number) => `${a}:${(o + 60) % 60}`
  const add = (p: At) => {
    const k = key(Math.floor((p.lat + 90) / 6), Math.floor((p.lon + 180) / 6))
    const list = buckets.get(k)
    if (list) list.push(p)
    else buckets.set(k, [p])
  }
  const crowded = (p: At, km: number) => {
    const a = Math.floor((p.lat + 90) / 6)
    const o = Math.floor((p.lon + 180) / 6)
    const wide = Math.min(29, Math.ceil(1 / Math.max(0.05, Math.cos(p.lat * RAD))))
    for (let d = -1; d <= 1; d += 1) {
      for (let e = -wide; e <= wide; e += 1) {
        for (const q of buckets.get(key(a + d, o + e)) ?? []) {
          if (kmTo(p, q) < km) return true
        }
      }
    }
    return false
  }

  for (const p of taken) add(p)

  for (let row = 0; row < 104; row += 1) {
    const lat = -56 + row * APART
    const count = Math.max(1, Math.round(360 * Math.cos(lat * RAD) / APART))
    for (let i = 0; i < count; i += 1) {
      for (let turn = 0; turn < 3; turn += 1) {
        const la = lat + (hash2(row * 7 + turn, i, 301) - 0.5) * APART * 0.9
        const lo = turned((i + 0.5 + (hash2(row * 7 + turn, i, 302) - 0.5) * 0.9) / count * 360 - 180)
        const n = at(la, lo)
        const g = globe.ground[n]
        if (!g) continue
        const kind = KINDS[g - 1]
        if (hash2(row, i, 303) > DENSE[kind]) break
        const here = { lat: Math.round(la * 100) / 100, lon: Math.round(lo * 100) / 100 }
        if (crowded(here, 88) || taken.some(p => Math.abs(p.lat - la) < 2 && kmTo(p, here) < 118)) continue
        let sea = false
        let wet = 0
        for (let d = -2; d <= 2; d += 1) {
          for (let e = -2; e <= 2; e += 1) {
            const m = n + d * GW + e
            if (Math.hypot(d, e) < 1.6 && !globe.ground[m]) sea = true
            wet = Math.max(wet, globe.river[m] ?? 0)
          }
        }
        const roll = hash2(row, i, 304)
        const pool = [
          ...FINDS[kind],
          ...(sea ? ['lighthouse', 'lighthouse', ...(Math.abs(la) < 32 ? ['turtle', 'turtle'] : [])] : []),
          ...(wet ? ['canoe', 'canoe'] : []),
        ]
        found.push({
          id: `w${row}-${i}`,
          ...here,
          land: kind,
          icon: roll < 0.36 ? pool[Math.floor(roll / 0.36 * pool.length)] : null,
        })
        add(here)
        break
      }
    }
  }
  return found
}
