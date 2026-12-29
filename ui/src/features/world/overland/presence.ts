import { DEG, KM, RAD, kmTo, turned, type At } from '../../../domain/world/land'
import { LIGHTS_COME, type Camera, type Viewport } from './camera'
import { clamp, coming } from './motion'
import { T } from './page'
import { citySize, keepFor, type OverlandSpot, type OverlandWorld, type Renewed, type SpotVisibility } from './state'

/** Which places are on the screen, and how much of each is there. Nothing pops up. A place is a light first, which
 * grows out of nothing as one comes closer, and then a picture of its houses, which comes little by little. And there
 * is never more on the screen than one can take in: where places are close together, the one that matters most has its
 * picture, and the others stay lights until there is room for them. */

export interface Shown {
  s: OverlandSpot
  as: SpotVisibility
  /** How much it stands out. */
  weight: number
  size: number
  /** The seat of a government, which has a star from however far away. */
  star: boolean
  /** From how close on its light begins to show, and from how close on there may be a picture of it. Both count from the
   * scale at which the map begins that one walks on. */
  from: number
  pictured: number
}

/** From how close on places show, by how much they stand out: from space there are only the cities of more than five
 * million people, then those of two and of one, then sights and towns, and at last every village. */
const SHOWS: readonly (readonly [number, number])[] = [[4, 0], [3, 0.05], [2, 0.1], [1.2, 0.19], [0.6, 0.33], [0.4, 0.48], [0, 0.62]]
/** The same for their pictures. */
const PICTURED: readonly (readonly [number, number])[] = [[4, 0.24], [3, 0.27], [2, 0.31], [1.2, 0.4], [0.6, 0.52], [0, 0.62]]
/** Places that stand out as much as each other come one after the other, up to so much later. */
const SPREAD = 0.3
/** How far apart pictures are at least, across, by the width of the window and in CSS pixels, and how that compares
 * with how far apart they are up and down. */
const APART = { share: 0.3, least: 130, most: 200, down: 0.62 }
/** How long a picture takes to come, and to go, in seconds. */
const [COMES, GOES] = [0.5, 0.3]
/** About how wide and how tall the picture of a place is, by its size: whoever wants to know whether there is room for a
 * picture does not need the picture. */
const EXTENTS: readonly (readonly [number, number])[] = [[27, 26], [56, 42], [80, 56], [104, 68], [132, 86], [168, 110]]

const stepOf = (list: readonly (readonly [number, number])[], weight: number) => list.find(([least]) => weight >= least)![1]
/** A number between 0 and 1 of its own for every place. */
const lotOf = ({ lat, lon }: At): number => { const mixed = Math.sin(lat * 127.1 + lon * 311.7) * 43758.5453; return mixed - Math.floor(mixed) }

/** How wide and how tall the picture of a place is, in pixels of its art. */
export function extentOf({ place, camp }: OverlandSpot): readonly [number, number] {
  return camp !== null ? [26, 32] : place.icon ? [55, 33] : EXTENTS[place.drawn ?? citySize(place)]
}

export interface Look {
  vp: Viewport
  eye: Camera
  /** The scale at which the map begins that one walks on. */
  base: number
  /** How large a pixel of the globe is on the screen. */
  grid: number
  /** The one that was pressed, or is pointed at. */
  first: readonly (OverlandSpot | null)[]
  /** Where Skelly is, if they walk about here: there is a picture of whatever they come to. */
  hero: At | null
  /** Whether the learner has any use for its languages. */
  lit: (s: OverlandSpot) => boolean
}

export class Presence {
  /** Whatever may be on the screen. */
  seen: Shown[] = []
  private roomy: ReadonlySet<OverlandSpot> = new Set()
  private readonly pictures = new Map<OverlandSpot, number>()
  private chosenFor: { lat: number; lon: number; s: number; km: number; first: string } | null = null
  /** Something is still on its way. */
  moving = false

  constructor(private world: OverlandWorld) {}

  /** The world is another one than before. */
  again(): void { this.chosenFor = null }
  /** The same places have become something else: whatever is there of their pictures stays. */
  renew(world: OverlandWorld, now: Renewed): void {
    this.world = world
    this.roomy = new Set([...this.roomy].flatMap(s => now(s) ?? []))
    this.seen = this.seen.flatMap(one => { const s = now(one.s); return s ? [{ ...one, s }] : [] })
    keepFor(this.pictures, now)
    this.again()
  }

  /** Chooses what may be on the screen anew once the view has moved on by a part of itself. */
  choose(look: Look): void {
    const { vp, eye, base, first, hero } = look
    const km = Math.min(10000, Math.hypot(vp.width, vp.height) * 0.62 / eye.s * KM)
    const named = first.map(s => s?.place.id ?? '').join(' ') + (hero ? ` ${Math.round(hero.lat * 12)} ${Math.round(hero.lon * 12)}` : '')
    if (this.chosenFor && this.chosenFor.first === named && kmTo(this.chosenFor, eye) < km * 0.12 && Math.abs(Math.log(eye.s / this.chosenFor.s)) < 0.05) return
    this.chosenFor = { lat: eye.lat, lon: eye.lon, s: eye.s, km, first: named }
    // What comes with the next step is among them already.
    const close = eye.s / base * 1.08, around = km > 5000 ? this.world.spots : this.world.near(eye, km * 1.25 + 120)
    this.seen = around.flatMap((s): Shown[] => {
      const weight = this.world.weight(s), late = 1 + SPREAD * lotOf(s.place), star = s.place.capital === true
      const from = first.includes(s) ? 0 : stepOf(SHOWS, weight) * late, pictured = first.includes(s) ? PICTURED[0][1] : stepOf(PICTURED, weight) * late
      return star || close >= from ? [{ s, as: this.world.look(s), weight, size: s.place.icon ? 0 : citySize(s.place), star, from, pictured }] : []
    })
    this.roomy = this.withRoom(look, this.seen.filter(({ pictured }) => close >= pictured))
    const here = new Set(this.seen.map(({ s }) => s))
    for (const s of this.pictures.keys()) if (!here.has(s)) this.pictures.delete(s)
  }

  /** Of places that are too close to each other for two pictures, the one that matters most. Whatever somebody points at
   * and what is at Skelly's feet has one as well, and takes it from nobody. */
  private withRoom({ vp, eye, grid, first, hero, lit }: Look, places: readonly Shown[]): Set<OverlandSpot> {
    const across = clamp(vp.width / vp.ratio * APART.share, APART.least, APART.most) * vp.ratio, down = across * APART.down
    const added = (s: OverlandSpot) => first.includes(s) || (hero !== null && kmTo(hero, s.place) < 1.6 * KM)
    // Whatever has a picture already keeps it rather than losing it to something as good.
    const matters = ({ s, weight }: Shown) => weight + (s.told ? 2 : 0) + (this.pictures.has(s) ? 0.3 : 0) - (lit(s) ? 0 : 0.5)
    const [perDegree, squeeze] = [eye.s / KM * DEG, Math.max(0.1, Math.cos(eye.lat * RAD))]
    const kept: { x: number; y: number; wide: number; tall: number }[] = [], chosen = new Set(places.map(({ s }) => s).filter(added))
    for (const { one } of places.map(one => ({ one, much: matters(one) })).sort((a, b) => b.much - a.much || (a.one.s.place.city ?? 9999) - (b.one.s.place.city ?? 9999) || lotOf(a.one.s.place) - lotOf(b.one.s.place))) {
      const { lat, lon } = one.s.place
      const [x, y] = [turned(lon - eye.lon) * squeeze * perDegree, (eye.lat - lat) * perDegree]
      const [wide, tall] = extentOf(one.s).map(long => long * Math.max(grid, eye.s / T))
      if (kept.some(other => Math.abs(other.x - x) < Math.max(across, (other.wide + wide) * 0.54) && Math.abs(other.y - y) < Math.max(down, (other.tall + tall) * 0.52))) continue
      kept.push({ x, y, wide, tall })
      chosen.add(one.s)
    }
    return chosen
  }

  /** `draw` makes sure that there is a picture of a place, and says no while there is no time for it. `at once` is for
   * whoever does not want anything to move, and for the first look. */
  tick(dt: number, atOnce: boolean, draw: (s: OverlandSpot) => boolean): void {
    this.moving = false
    for (const { s } of this.seen) {
      const much = this.pictures.get(s) ?? 0, wanted = this.roomy.has(s)
      if (wanted && much < 1) {
        if (much === 0 && !draw(s)) { this.moving = true; continue }
        this.pictures.set(s, atOnce ? 1 : Math.min(1, much + dt / COMES))
      } else if (!wanted && much > 0) {
        const left = atOnce ? 0 : much - dt / GOES
        if (left > 0) this.pictures.set(s, left)
        else this.pictures.delete(s)
      } else continue
      this.moving = this.moving || !atOnce
    }
  }

  /** How much of its picture there is, from 0 to 1. */
  picture(s: OverlandSpot): number { return coming(this.pictures.get(s) ?? 0, 0, 1) }

  /** How much of its light there is at this distance. `whole` is how much of the globe there is to put lights on: from
   * far off it is a marble. */
  light({ from }: Shown, close: number, whole: number): number {
    return (from === 0 ? 1 : coming(close, from, from * 1.5)) * coming(whole, ...LIGHTS_COME)
  }
}
