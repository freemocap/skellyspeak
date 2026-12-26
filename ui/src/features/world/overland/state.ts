import { KM, RAD, kmTo, ragAt, turned, type At } from '../../../domain/world/land'

/** Pure overland world state (rings, holds, question marks, day-based decay) for the
 * preview and overland view. Numbers and rules mirror `native/src/world/ring.rs` and
 * `sketch-source/world/model.ts`. */

export interface OverlandPlace extends At {
  id: string
  name: string
  village: boolean
  icon: string | null
  known: string
  who: string
  gives: string
  tale?: string
  landing: boolean
}

export interface ToldMark {
  by: string
  where: string
  said: string
  day: number
  lat: number
  lon: number
}

export interface OverlandSpot {
  place: OverlandPlace
  free: boolean
  seen?: boolean
  done: number
  order: number
  heart: boolean
  talked: number
  told: ToldMark | null
  lost: number | null
  camp: number | null
  cast: string[]
  /** Target reach in tiles of 15 km. */
  goal: number
  /** Authoritative reach in tiles supplied by Rust (preserves partial-reply progress across `settle`). */
  overrideGoal?: number
  /** Current animated reach in tiles. */
  r: number
  ring: OverlandRing | null
}

export interface OverlandRing {
  heart: OverlandSpot
  members: OverlandSpot[]
  talked: number
  flare: number
}

export type SpotVisibility = 'free' | 'caught' | 'told' | 'landing'

export const REACH = { village: 12, sight: 9, landing: 5, flag: [0, 7, 9, 11] } as const
const SEEN = 0.9
const tilesTo = (a: At, b: At) => kmTo(a, b) / KM

export function wayTo(from: At, to: At): string {
  const dy = to.lat - from.lat
  const dx = turned(to.lon - from.lon) * Math.cos(from.lat * RAD)
  const ns = Math.abs(dy) > Math.abs(dx) * 0.42 ? (dy > 0 ? 'north' : 'south') : ''
  const ew = Math.abs(dx) > Math.abs(dy) * 0.42 ? (dx > 0 ? 'east' : 'west') : ''
  return ns + ew
}

export function toward(from: At, to: At, km: number): At {
  const all = kmTo(from, to) || 1
  const t = km / all
  return {
    lat: from.lat + (to.lat - from.lat) * t,
    lon: turned(from.lon + turned(to.lon - from.lon) * t),
  }
}

export function namelessLabel(spot: OverlandSpot): string {
  if (spot.place.name) return spot.place.name
  if (spot.camp !== null) return ''
  return spot.place.village ? 'A village' : 'A sight'
}

export class OverlandWorld {
  day = 1
  pace = 7
  spots: OverlandSpot[] = []
  rings: OverlandRing[] = []
  private order = 0
  private readonly byId = new Map<string, OverlandSpot>()
  private readonly buckets = new Map<string, OverlandSpot[]>()

  constructor(places: readonly OverlandPlace[]) {
    for (const place of places) this.add(place, null)
  }

  private add(place: OverlandPlace, camp: number | null): OverlandSpot {
    const spot: OverlandSpot = {
      place,
      free: false,
      done: 0,
      order: 0,
      heart: false,
      talked: 0,
      told: null,
      lost: null,
      camp,
      cast: [],
      goal: 0,
      r: 0,
      ring: null,
    }
    this.spots.push(spot)
    this.byId.set(place.id, spot)
    const k = `${Math.floor((place.lat + 90) / 5)}:${Math.floor((turned(place.lon) + 180) / 5)}`
    const list = this.buckets.get(k)
    if (list) list.push(spot)
    else this.buckets.set(k, [spot])
    return spot
  }

  get(id: string): OverlandSpot | undefined {
    return this.byId.get(id)
  }

  near(at: At, km: number): OverlandSpot[] {
    const up = km / 111
    const a0 = Math.floor((at.lat - up + 90) / 5)
    const a1 = Math.floor((at.lat + up + 90) / 5)
    const wide = Math.min(36, Math.ceil(up / Math.max(0.05, Math.cos(Math.min(89, Math.abs(at.lat) + up) * RAD)) / 5))
    const o = Math.floor((turned(at.lon) + 180) / 5)
    const list: { s: OverlandSpot; d: number }[] = []
    for (let a = a0; a <= a1; a += 1) {
      for (let e = -wide; e <= Math.min(wide, 71 - wide); e += 1) {
        for (const s of this.buckets.get(`${a}:${(o + e + 72) % 72}`) ?? []) {
          const d = kmTo(at, s.place)
          if (d <= km) list.push({ s, d })
        }
      }
    }
    return list.sort((a, b) => a.d - b.d).map(v => v.s)
  }

  get holding(): OverlandSpot[] {
    return this.spots.filter(s => s.goal > 0)
  }

  inside(at: At, grown = true): { much: number; by: OverlandSpot | null } {
    let much = -99
    let by: OverlandSpot | null = null
    for (const ring of this.rings) {
      for (const s of ring.members) {
        const r = grown ? s.goal : s.r
        const v = r - tilesTo(at, s.place)
        if (r > 0 && v > much) {
          much = v
          by = s
        }
      }
    }
    return by ? { much: much + ragAt(at.lat, at.lon), by } : { much, by }
  }

  /** Whether a place is in sight based purely on distance (matching Rust `ring::sees`). */
  seen(s: OverlandSpot): boolean {
    if (s.free || s.goal > 0) return true
    return this.holding.some(h => tilesTo(h.place, s.place) < h.goal - SEEN)
  }

  private reach(s: OverlandSpot): number {
    if (s.overrideGoal !== undefined) return s.overrideGoal
    if (s.camp !== null) return REACH.flag[Math.min(3, s.done)]
    return s.free ? (s.place.village ? REACH.village : REACH.sight) : s.heart ? REACH.landing : 0
  }

  settle(): void {
    const flares = new Map(this.rings.flatMap(r => r.members.map(m => [m, r.flare] as const)))
    const left: OverlandSpot[] = []
    for (const s of this.spots) {
      s.goal = this.reach(s)
      s.ring = null
      if (s.goal > 0) left.push(s)
    }
    this.rings = []
    while (left.length) {
      const members = [left.shift()!]
      for (let i = 0; i < members.length; i += 1) {
        for (let j = left.length - 1; j >= 0; j -= 1) {
          if (tilesTo(left[j].place, members[i].place) < (left[j].goal + members[i].goal) * 0.96) {
            members.push(...left.splice(j, 1))
          }
        }
      }
      const heart = members.filter(s => s.heart).sort((a, b) => a.order - b.order)[0]
        ?? [...members].sort((a, b) => a.order - b.order)[0]
      const ring: OverlandRing = {
        heart,
        members,
        talked: Math.max(...members.map(s => s.talked)),
        flare: Math.max(0, ...members.map(m => flares.get(m) ?? 0)),
      }
      this.rings.push(ring)
      for (const s of members) s.ring = ring
    }
  }

  land(s: OverlandSpot): void {
    if (this.seen(s) && s.goal > 0) return
    s.heart = true
    s.order ||= ++this.order
    s.talked = this.day
    this.settle()
  }

  private touches(s: OverlandSpot): boolean {
    return this.rings.some(r =>
      r.members.some(m => m !== s && tilesTo(m.place, s.place) < (m.goal + REACH.flag[1]) * 0.96),
    )
  }

  understood(s: OverlandSpot, all = 1): void {
    const alone = !this.touches(s)
    s.done = Math.min(all, s.done + 1)
    s.talked = this.day
    s.order ||= ++this.order
    s.lost = null
    if (s.done >= all) s.free = true
    if (alone && s.goal === 0) s.heart = true
    this.settle()
    if (s.ring) s.ring.flare = 1
  }

  talked(at: At): OverlandRing | null {
    const { much, by } = this.inside(at)
    if (!by || much < 0) return null
    by.talked = this.day
    this.settle()
    if (by.ring) by.ring.flare = 1
    return by.ring
  }

  plant(at: At, seed: number, name = '', known = ''): OverlandSpot {
    const id = `flag-${at.lat.toFixed(2)}-${at.lon.toFixed(2)}`
    const existing = this.byId.get(id)
    if (existing) return existing
    return this.add(
      { id, ...at, name, village: false, icon: 'flag', known, who: '', gives: '', landing: false },
      seed,
    )
  }

  fresh(ring: OverlandRing | null): number {
    return this.pace === 0 || !ring ? 1 : Math.max(0, Math.min(1, 1 - (this.day - ring.talked) / (this.pace + 1)))
  }

  pass(days: number): OverlandSpot[] {
    const lost: OverlandSpot[] = []
    for (let n = 0; n < days; n += 1) {
      this.day += 1
      for (const ring of [...this.rings]) {
        const since = this.day - ring.talked - 1
        if (this.pace === 0 || since < this.pace || since % this.pace !== 0) continue
        const many = this.rings.length
        const order = ring.members
          .filter(s => s !== ring.heart && !s.heart)
          .sort((a, b) => kmTo(b.place, ring.heart.place) - kmTo(a.place, ring.heart.place))
        for (const s of order) {
          const was = { free: s.free, done: s.done }
          s.free = false
          s.done = 0
          this.settle()
          if (this.rings.length <= many) {
            s.lost = this.day
            lost.push(s)
            break
          }
          s.free = was.free
          s.done = was.done
          this.settle()
        }
      }
    }
    return lost
  }

  tell(from: At, by: string, where: string, words: (s: OverlandSpot, way: string) => string): OverlandSpot | null {
    const next = this.near(from, 900).find(s => !s.told && s.camp === null && !this.seen(s))
    if (!next) return null
    next.told = { by, where, said: words(next, wayTo(from, next.place)), day: this.day, lat: from.lat, lon: from.lon }
    return next
  }

  short(at: At): { km: number; from: OverlandSpot } | null {
    let best: { km: number; from: OverlandSpot } | null = null
    for (const s of this.holding) {
      const km = (tilesTo(at, s.place) - s.goal + SEEN) * KM
      if (!best || km < best.km) best = { km, from: s }
    }
    return best
  }

  visibleSpots(): { s: OverlandSpot; as: SpotVisibility }[] {
    const now = new Map<OverlandSpot, SpotVisibility>()
    for (const s of this.spots) {
      if (s.free || (s.camp !== null && s.goal > 0)) now.set(s, 'free')
      else if (s.goal > 0 || s.seen) now.set(s, 'caught')
    }
    for (const h of this.holding) {
      for (const s of this.near(h.place, (h.goal + 3.4) * KM)) {
        if (!now.has(s) && s.camp === null && this.seen(s)) now.set(s, 'caught')
      }
    }
    for (const s of this.spots) {
      if (!now.has(s)) {
        if (s.told || s.lost) now.set(s, 'told')
        else if (s.place.landing) now.set(s, 'landing')
      }
    }
    return [...now].map(([s, as]) => ({ s, as }))
  }
}
