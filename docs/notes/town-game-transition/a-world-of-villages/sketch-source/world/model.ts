import { KM, RAD, kmTo, ragAt, turned, type At } from './earth'

/** Throwaway: the rules of exploring. Numbers in, numbers out: nothing in here is drawn, and nothing knows what a page is.
 *
 * A free place holds the land around it, always equally far. A ring is free land that hangs together. So whatever is
 * freed can only ever add land, and nothing but time takes any away. */
export interface Place extends At { id: string; name: string; village: boolean; icon: string | null; known: string; who: string; gives: string; /** One can come down here without having been told about it. */ landing: boolean }
/** Who told about a place, where that was, and in which words. */
export interface Told { by: string; where: string; said: string; day: number; lat: number; lon: number }
export interface Spot {
  place: Place; free: boolean
  /** How many people here have been understood, and what was answered to each. */
  done: number; answers: Record<string, number>
  order: number; heart: boolean; talked: number; told: Told | null; lost: number | null
  /** For a flag: the number everything out there comes from. */
  camp: number | null
  /** Who is to be met here. Settled when somebody first goes in, and the same ever after. */
  cast: string[]
  /** How far it holds the land, in tiles, and how much of that has been reached on screen. */
  goal: number; r: number; ring: Ring | null
}
export interface Ring { heart: Spot; members: Spot[]; talked: number; flare: number }

/** In tiles of 15 km. A flag reaches farther with each person who is understood there. */
export const REACH = { village: 12, sight: 9, landing: 5, flag: [0, 5, 7, 9] } as const
/** From how far inside the edge a place comes into view. */
const SEEN = .9
const tilesTo = (a: At, b: At) => kmTo(a, b) / KM

export class World {
  day = 1; pace = 7; spots: Spot[] = []; rings: Ring[] = []
  private order = 0
  private readonly byId = new Map<string, Spot>()
  private readonly buckets = new Map<string, Spot[]>()
  constructor(places: readonly Place[]) { for (const place of places) this.add(place, null) }

  private add(place: Place, camp: number | null): Spot {
    const spot: Spot = { place, free: false, done: 0, answers: {}, order: 0, heart: false, talked: 0, told: null, lost: null, camp, cast: [], goal: 0, r: 0, ring: null }
    this.spots.push(spot); this.byId.set(place.id, spot); const k = `${Math.floor((place.lat + 90) / 5)}:${Math.floor((turned(place.lon) + 180) / 5)}`; this.buckets.set(k, [...this.buckets.get(k) ?? [], spot]); return spot
  }
  get(id: string): Spot | undefined { return this.byId.get(id) }
  /** Everything within so many kilometers, nearest first. */
  near(at: At, km: number): Spot[] {
    const up = km / 111, a0 = Math.floor((at.lat - up + 90) / 5), a1 = Math.floor((at.lat + up + 90) / 5), wide = Math.min(36, Math.ceil(up / Math.max(.05, Math.cos(Math.min(89, Math.abs(at.lat) + up) * RAD)) / 5)), o = Math.floor((turned(at.lon) + 180) / 5), list: { s: Spot; d: number }[] = []
    for (let a = a0; a <= a1; a++) for (let e = -wide; e <= Math.min(wide, 71 - wide); e++) for (const s of this.buckets.get(`${a}:${(o + e + 72) % 72}`) ?? []) { const d = kmTo(at, s.place); if (d <= km) list.push({ s, d }) }
    return list.sort((a, b) => a.d - b.d).map(v => v.s)
  }
  get holding(): Spot[] { return this.spots.filter(s => s.goal > 0) }

  /** How far inside free land a point is, in tiles. Below 0 the brambles have it. */
  inside(at: At, grown = true): { much: number; by: Spot | null } {
    let much = -99, by: Spot | null = null
    for (const ring of this.rings) for (const s of ring.members) { const r = grown ? s.goal : s.r, v = r - tilesTo(at, s.place); if (r > 0 && v > much) { much = v; by = s } }
    return by ? { much: much + ragAt(at.lat, at.lon), by } : { much, by }
  }
  seen(s: Spot): boolean { return s.free || s.goal > 0 || this.inside(s.place).much > SEEN }
  /** Whether its name is known at all, seen or not. */
  known(s: Spot): boolean { return this.seen(s) || s.place.landing }

  private reach(s: Spot): number {
    if (s.camp !== null) return REACH.flag[Math.min(3, s.done)]
    return s.free ? (s.place.village ? REACH.village : REACH.sight) : s.heart ? REACH.landing : 0
  }
  /** Which places hang together. Nobody's reach depends on anybody else's. */
  settle(): void {
    const flares = new Map(this.rings.flatMap(r => r.members.map(m => [m, r.flare] as const))), left: Spot[] = []
    for (const s of this.spots) { s.goal = this.reach(s); s.ring = null; if (s.goal > 0) left.push(s) }
    this.rings = []
    while (left.length) {
      const members = [left.shift()!]
      for (let i = 0; i < members.length; i++) for (let j = left.length - 1; j >= 0; j--) if (tilesTo(left[j].place, members[i].place) < (left[j].goal + members[i].goal) * .96) members.push(...left.splice(j, 1))
      const heart = members.filter(s => s.heart).sort((a, b) => a.order - b.order)[0] ?? members.sort((a, b) => a.order - b.order)[0]
      const ring: Ring = { heart, members, talked: Math.max(...members.map(s => s.talked)), flare: Math.max(0, ...members.map(m => flares.get(m) ?? 0)) }
      this.rings.push(ring); for (const s of members) s.ring = ring
    }
  }

  /** Come down somewhere the brambles have everything. A first bit of land is free around it, so that one can stand there. */
  land(s: Spot): void { if (this.inside(s.place).much > SEEN) return; s.heart = true; s.order ||= ++this.order; s.talked = this.day; this.settle() }
  /** Somebody here was understood, one of `all`. A place is free once everybody is. */
  understood(s: Spot, all: number, who?: string, answer?: number): void {
    const alone = !this.touches(s)
    s.done = Math.min(all, s.done + 1); if (who !== undefined && answer !== undefined) s.answers[who] = answer; s.talked = this.day; s.order ||= ++this.order; s.lost = null
    if (s.done >= all) s.free = true
    if (alone && s.goal === 0) s.heart = true
    this.settle(); if (s.ring) { s.ring.flare = 1 }
  }
  /** Talking with somebody on free land, whoever it is, keeps all of the ring. */
  talked(at: At): Ring | null { const { much, by } = this.inside(at); if (!by || much < 0) return null; by.talked = this.day; this.settle(); if (by.ring) by.ring.flare = 1; return by.ring }
  private touches(s: Spot): boolean { return this.rings.some(r => r.members.some(m => m !== s && tilesTo(m.place, s.place) < (m.goal + REACH.flag[1]) * .96)) }
  /** A flag, wherever somebody goes in. It stands from the first talk on. */
  plant(at: At, seed: number, name = ''): Spot {
    const id = `flag-${at.lat.toFixed(2)}-${at.lon.toFixed(2)}`; return this.byId.get(id) ?? this.add({ id, ...at, name, village: false, icon: 'flag', known: '', who: '', gives: '', landing: false }, seed)
  }
  /** Forget a flag nobody was met at. */
  forget(s: Spot): void { if (s.camp === null || s.done > 0) return; this.spots = this.spots.filter(o => o !== s); this.byId.delete(s.place.id); for (const [k, list] of this.buckets) if (list.includes(s)) this.buckets.set(k, list.filter(o => o !== s)) }

  /** 1 on a day somebody talked there, 0 once the brambles come back. */
  fresh(ring: Ring | null): number { return this.pace === 0 || !ring ? 1 : Math.max(0, Math.min(1, 1 - (this.day - ring.talked) / (this.pace + 1))) }
  /** Days go by. The outermost place goes first, one at a time, and never one that holds the ring together. */
  pass(days: number): Spot[] {
    const lost: Spot[] = []
    for (let n = 0; n < days; n++) {
      this.day++
      for (const ring of [...this.rings]) {
        const since = this.day - ring.talked - 1; if (this.pace === 0 || since < this.pace || since % this.pace !== 0) continue
        const many = this.rings.length, order = ring.members.filter(s => s !== ring.heart && !s.heart).sort((a, b) => kmTo(b.place, ring.heart.place) - kmTo(a.place, ring.heart.place))
        for (const s of order) { const was = { free: s.free, done: s.done }; s.free = false; s.done = 0; this.settle(); if (this.rings.length <= many) { s.lost = this.day; lost.push(s); break } Object.assign(s, was); this.settle() }
      }
    }
    return lost
  }

  /** The nearest place nobody here has seen or told of yet, and the one who tells about it. */
  tell(from: At, by: string, where: string, words: (s: Spot, way: string) => string): Spot | null {
    const next = this.near(from, 900).find(s => !s.told && s.camp === null && !this.seen(s)); if (!next) return null
    next.told = { by, where, said: words(next, wayTo(from, next.place)), day: this.day, lat: from.lat, lon: from.lon }; return next
  }
  /** How far the light still has to come before a place is in sight, in kilometers, and from where that is shortest. */
  short(at: At): { km: number; from: Spot } | null { let best: { km: number; from: Spot } | null = null; for (const s of this.holding) { const km = (tilesTo(at, s.place) - s.goal + SEEN) * KM; if (!best || km < best.km) best = { km, from: s } } return best }

  save(): string { return JSON.stringify({ v: 1, day: this.day, pace: this.pace, order: this.order, flags: this.spots.filter(s => s.camp !== null && s.done + (s.lost ?? 0) > 0).map(s => ({ lat: s.place.lat, lon: s.place.lon, name: s.place.name, known: s.place.known, who: s.place.who, seed: s.camp, cast: s.cast })), spots: Object.fromEntries(this.spots.filter(s => s.order || s.told || s.done).map(s => [s.place.id, { free: s.free, done: s.done, answers: s.answers, order: s.order, heart: s.heart, talked: s.talked, told: s.told, lost: s.lost }])) }) }
  load(text: string): void {
    const kept = JSON.parse(text); if (kept.v !== 1) throw new Error('Kept by another version.')
    this.day = kept.day; this.pace = kept.pace; this.order = kept.order; for (const f of kept.flags) { const flag = this.plant({ lat: f.lat, lon: f.lon }, f.seed, f.name); Object.assign(flag.place, { known: f.known, who: f.who }); flag.cast = f.cast }
    for (const [id, s] of Object.entries(kept.spots)) { const spot = this.byId.get(id); if (spot) Object.assign(spot, s) } this.settle(); for (const s of this.spots) s.r = s.goal
  }
}

export function wayTo(from: At, to: At): string {
  const dy = to.lat - from.lat, dx = turned(to.lon - from.lon) * Math.cos(from.lat * RAD), ns = Math.abs(dy) > Math.abs(dx) * .42 ? dy > 0 ? 'north' : 'south' : '', ew = Math.abs(dx) > Math.abs(dy) * .42 ? dx > 0 ? 'east' : 'west' : ''; return ns + ew
}
/** The point so many kilometers from one place toward another. */
export function toward(from: At, to: At, km: number): At { const all = kmTo(from, to) || 1, t = km / all; return { lat: from.lat + (to.lat - from.lat) * t, lon: turned(from.lon + turned(to.lon - from.lon) * t) } }
