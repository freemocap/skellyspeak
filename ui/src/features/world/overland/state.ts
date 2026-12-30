import { KM, RAD, kmTo, turned, type At } from '../../../domain/world/land'
import type { TownRange } from '../../../generated/contracts'
import type { CityLook, CitySize } from '../art/cityscape'
import { gamesIn, type GameRole } from '../town-range'

/** What the map shows: every place there is, how far the brambles have let go of the land around it, and which
 * of those lands have grown together into one ring. How far that is, and when it shrinks, is decided by
 * `native/src/world/ring.rs`. */

/** Where a place really is, which decides about its land, its light and its languages. */
export const whereIs = (place: OverlandPlace): At => place.truly ?? place

export interface OverlandPlace extends At {
  id: string
  name: string
  /** What people there call it, where that is written differently. */
  own?: string
  village: boolean
  /** Large cities are counted from the largest on. Everything else has no number. */
  city?: number
  /** How many thousand people live there, as far as anybody has counted them. */
  people?: number | null
  /** The seat of a government. It is on the map from however far away one looks. */
  capital?: boolean
  /** How people build there. */
  look?: CityLook
  /** How large it is drawn, where there is less room than it deserves. */
  drawn?: CitySize
  /** Where it really is, if the map has moved it out of the way of a larger one. */
  truly?: At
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
  /** What it is in, for as long as anybody knows that. */
  languageId: string | null
  varietyId: string | null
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
  /** What the reach of a town is made of, if somebody has been there, and what there is to play in it. */
  range: TownRange | null
  games: readonly GameRole[]
  /** How far around it the land is free, in tiles of 15 km. */
  goal: number
  /** The same as it is seen at the moment, while it still grows or shrinks. */
  r: number
  ring: OverlandRing | null
}

export interface OverlandRing {
  heart: OverlandSpot
  members: OverlandSpot[]
  talked: number
  flare: number
}

/** The same place after something about the world has changed. */
export type Renewed = (spot: OverlandSpot) => OverlandSpot | null

/** What somebody knows about places, for when the world they are in is another one. */
export function keepFor<What>(known: Map<OverlandSpot, What>, now: Renewed): void {
  const all = [...known]
  known.clear()
  for (const [spot, what] of all) { const same = now(spot); if (same) known.set(same, what) }
}

/** Every place there is can be seen and gone into. The brambles have it, or they have let go of it. */
export type SpotVisibility = 'free' | 'caught'

const SEEN = 0.9
const tilesTo = (a: At, b: At) => kmTo(a, b) / KM

export function wayTo(from: At, to: At): string {
  const dy = to.lat - from.lat
  const dx = turned(to.lon - from.lon) * Math.cos(from.lat * RAD)
  const ns = Math.abs(dy) > Math.abs(dx) * 0.42 ? (dy > 0 ? 'north' : 'south') : ''
  const ew = Math.abs(dx) > Math.abs(dy) * 0.42 ? (dx > 0 ? 'east' : 'west') : ''
  return ns + ew
}

/** How large a place is: five from ten million people on, four from five, three from two, two for every other
 * large city, one for a town that people know around there, and nothing for a village. A capital may be any of them. */
export const citySize = ({ people, city }: OverlandPlace): CitySize => {
  const count = people ?? 0
  return count >= 10_000 ? 5 : count >= 5000 ? 4 : count >= 2000 ? 3 : city !== undefined && count >= 400 ? 2 : count >= (city === undefined ? 250 : 40) ? 1 : 0
}
/** How many pixels of its own the light of a place is across: with four times the people it is about twice as wide, and a
 * village still has one that can be seen. Where somebody can begin it is never small. */
export const acrossOf = ({ people, landing }: OverlandPlace): number => Math.round(2.6 + 1.95 * Math.sqrt(Math.max(people ?? 0, landing ? 900 : 0) / 1000))
/** Somebody works there, and nobody lives there: the stations of Antarctica. */
export const isStation = ({ icon }: Pick<OverlandPlace, 'icon'>): boolean => icon === 'station' || icon === 'pole'

export class OverlandWorld {
  day = 1
  pace = 7
  spots: OverlandSpot[] = []
  rings: OverlandRing[] = []
  private readonly byId = new Map<string, OverlandSpot>()
  private readonly buckets = new Map<string, OverlandSpot[]>()

  constructor(places: readonly OverlandPlace[]) {
    for (const place of places) this.add(place)
  }

  private add(place: OverlandPlace): void {
    const spot: OverlandSpot = {
      place,
      free: false,
      done: 0,
      order: 0,
      heart: false,
      talked: 0,
      told: null,
      lost: null,
      camp: null,
      cast: [],
      range: null,
      games: gamesIn(null),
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

  /** Whether a place is in sight based purely on distance (matching Rust `ring::sees`). */
  seen(s: OverlandSpot): boolean {
    if (s.free || s.goal > 0) return true
    return this.holding.some(h => tilesTo(h.place, s.place) < h.goal - SEEN)
  }

  /** Joins the lands that touch each other into rings. */
  settle(): void {
    const flares = new Map(this.rings.flatMap(r => r.members.map(m => [m, r.flare] as const)))
    const left: OverlandSpot[] = []
    for (const s of this.spots) {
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

  fresh(ring: OverlandRing | null): number {
    return this.pace === 0 || !ring ? 1 : Math.max(0, Math.min(1, 1 - (this.day - ring.talked) / (this.pace + 1)))
  }

  look(s: OverlandSpot): SpotVisibility {
    return s.free || (s.camp !== null && s.goal > 0) ? 'free' : 'caught'
  }

  /** How much a place stands out: the learner's own first, then cities by their size. Something to see and a
   * village that has been written about come before a town, and what has no name is only there close by. */
  weight(s: OverlandSpot): number {
    if (s.free || s.goal > 0 || s.camp !== null) return 9
    const { place } = s
    const size = citySize(place)
    if (size > 1) return size
    if (place.landing || isStation(place)) return 2.4
    if (place.icon) return place.name ? 1.5 : 0.35
    return size ? 1.2 : place.people ? 0.6 + Math.min(0.3, place.people / 1000) : place.name ? 0.45 : 0.1
  }
}
