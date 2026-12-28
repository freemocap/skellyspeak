import { EARTH, RAD, kmTo, v3, type At, type V3 } from '../../../domain/world/land'
import { lasting, stretchesOf, type Stretch } from './coasts'
import { slerp } from './flight'
import { clamp } from './motion'

/** Skelly's own way over the ground, to wherever somebody has pressed. The camera stays where they look from, so one sees
 * him go. He is in a hurry, but he sets off and comes to rest softly, and slows down where he changes between his feet
 * and his boat. */
export interface Journey {
  to: At
  /** Points along the way, seen from the middle of the Earth, and how far it is to each of them, in kilometers. */
  points: readonly V3[]
  marks: readonly number[]
  far: number
  /** How much of the way lies behind him, in kilometers, and how fast he is, in kilometers a second. */
  gone: number
  pace: number
  /** The land and the water that he goes over, one after the other, and whether he has to change for the first of them as
   * soon as he sets off. */
  over: readonly Stretch[]
  changes: boolean
  /** What the course that he was on before still carries him along, and for how long he has been on this one, in seconds. */
  swing: V3
  since: number
  /** He has to be there in so many seconds, for somebody who cannot wait. */
  within: number
}

/** How fast he gets for whoever sees the whole globe, and on the map one walks on, in kilometers a second. */
export const [AROUND, RUNS] = [3600, 247]
/** The same for whoever looks from anywhere in between: 0 is the whole globe, and 1 the map. */
export const paceFrom = (near: number): number => AROUND * (RUNS / AROUND) ** (near ** 1.4)

/** How long it takes him to get going, and to come to rest, in seconds. */
const [SETS_OFF, RESTS] = [0.45, 0.8]
/** The farther it still is, the faster he is, so that it never takes much longer than this, in seconds. */
const PATIENCE = 2.5
/** Where nobody sees him, he is faster by so much for each kilometer. */
const UNSEEN = 4
/** How fast he still is at a coast, as a part of his pace, and how long before it he jumps, in seconds. */
const [COASTAL, LEAPS] = [0.5, 0.14]
/** So many seconds he takes at least for a sea or an island on his way: one wants to see him get into his boat, and out
 * of it again. */
const STAYS = 0.6
/** How long the course that he was on before can be felt, in seconds. */
const SWINGS = 0.16
/** At how many spots of the way somebody looks whether he can be seen there. */
const LOOKS = 60

const plus = (a: V3, b: V3, much: number): V3 => [a[0] + b[0] * much, a[1] + b[1] * much, a[2] + b[2] * much]
const unit = (a: V3): V3 => { const long = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / long, a[1] / long, a[2] / long] }
const onEarth = (point: V3): At => { const [x, y, z] = unit(point); return { lat: Math.asin(clamp(y, -1, 1)) / RAD, lon: Math.atan2(z, x) / RAD } }

/** The shortest way over the globe. */
const straight = (from: At, to: At): At[] => { const steps = Math.max(1, Math.ceil(kmTo(from, to) / 90)); return Array.from({ length: steps + 1 }, (_, nth) => slerp(from, to, nth / steps)) }

/** Sets him off: straight over the globe, or `by` a trail. If he is on his way already he goes on from there, as fast as
 * he was, and turns to the new course little by little. */
export function setOff(from: At, to: At, { by = null, now = null, within = Infinity }: { by?: readonly At[] | null; now?: Journey | null; within?: number } = {}): Journey {
  const points = (by ?? straight(from, to)).map(({ lat, lon }) => v3(lat, lon)), marks = [0]
  for (let nth = 1; nth < points.length; nth += 1) marks.push(marks[nth - 1] + 2 * EARTH * Math.asin(Math.min(1, Math.hypot(...plus(points[nth], points[nth - 1], -1)) / 2)))
  const way: Journey = { to: { lat: to.lat, lon: to.lon }, points, marks, far: marks[marks.length - 1], gone: 0, pace: 0, over: [], changes: false, swing: [0, 0, 0], since: 0, within }
  if (now) {
    const was = speedOf(now), on = headingOf(way)
    way.pace = Math.max(0, was[0] * on[0] + was[1] * on[1] + was[2] * on[2])
    way.swing = plus(was, on, -way.pace)
  }
  return way
}

function pointAt({ points, marks }: Journey, km: number): V3 {
  let [before, after] = [0, points.length - 1]
  while (after - before > 1) { const middle = (before + after) >> 1; if (marks[middle] <= km) before = middle; else after = middle }
  const long = marks[after] - marks[before]
  return plus(points[before], plus(points[after], points[before], -1), long > 0 ? clamp((km - marks[before]) / long, 0, 1) : 1)
}
/** The spot so many kilometers along the way. */
export const placeAt = (way: Journey, km: number): At => km >= way.far ? way.to : onEarth(pointAt(way, km))
/** Which way it goes on from where he is. */
const headingOf = (way: Journey): V3 => { const km = Math.min(way.gone, way.far - 0.5); return unit(plus(pointAt(way, km + 0.5), pointAt(way, Math.max(0, km)), -1)) }
/** How fast he is and which way, in kilometers a second. */
const speedOf = (way: Journey): V3 => plus(headingOf(way).map(part => part * way.pace) as unknown as V3, way.swing, Math.exp(-way.since / SWINGS) * (1 - way.since / SWINGS))

/** Where he is, or where he will be so many seconds later. */
export function whereabouts(way: Journey, later = 0): At {
  const gone = way.gone + way.pace * later, since = way.since + later
  if (gone >= way.far) return way.to
  return onEarth(plus(pointAt(way, gone), way.swing, since * Math.exp(-since / SWINGS) * (1 - gone / way.far) / EARTH))
}
/** A spot right before him, for whoever wants to know which way he looks. */
export function ahead(way: Journey): At {
  const { lat, lon } = whereabouts(way), speed = speedOf(way)
  return onEarth(plus(v3(lat, lon), Math.hypot(...speed) > 1 ? unit(speed) : headingOf(way), 0.004))
}

/** Looks at the ground along the whole way, and leaves out what is shorter than `least` kilometers. */
export function layOver(way: Journey, wet: (at: At) => boolean, least: number): void {
  const all = stretchesOf(way.far, Math.max(0.5, least / 8, way.far / 4000), km => wet(placeAt(way, km)))
  way.over = lasting(all, least)
  way.changes = way.over[0].wet !== all[0].wet
}
/** Whether he is in his boat, or about to jump into it. */
export const isAfloat = ({ over, gone, pace, far }: Journey): boolean => { const km = Math.min(gone + pace * LEAPS, far); return (over.find(({ to }) => to > km) ?? over[over.length - 1])?.wet ?? false }

/** How far it is until somebody sees him, in kilometers: nothing where they do. */
export function untilSeen(way: Journey, inSight: (at: At) => boolean): number {
  const left = way.far - way.gone
  let dark = 0
  for (let nth = 0; nth <= LOOKS; nth += 1) {
    // Closer together towards the end, because that is where somebody waits for him.
    const km = left * (1 - (1 - nth / LOOKS) ** 3)
    if (inSight(placeAt(way, way.gone + km))) return dark
    dark = km
  }
  return left
}

/** How fast he may be, so that he has slowed down to a pace of `slow` in so many kilometers. */
function slowing(left: number, slow: number, most: number): number {
  const brake = most / RESTS, soon = (most * most - slow * slow) / (2 * brake)
  return left < soon ? Math.sqrt(slow * slow + 2 * brake * left) : most + (left - soon) * UNSEEN
}

/** Lets some seconds pass, and says whether he is there. `most` is how fast he gets while somebody looks, and `unseen` how
 * far it is until somebody does. */
export function stepJourney(way: Journey, dt: number, most: number, unseen = 0): boolean {
  const left = way.far - way.gone
  way.since += dt
  if (way.within < Infinity) {
    way.pace = left * Math.min(1, 2 * dt / Math.max(dt, way.within)) / dt
    way.within -= dt
  } else {
    const nth = unseen > 0 ? -1 : way.over.findIndex(({ to }) => to > way.gone), [here, next] = nth < 0 ? [] : [way.over[nth], way.over[nth + 1]]
    // Where he sets off and where he comes to rest there is only one change to see, or none.
    const calm = ({ from, to }: Stretch) => to < way.far && (from > 0 || way.changes) ? (to - from) / STAYS : Infinity
    const fast = Math.min(Math.max(most, left / PATIENCE), here ? calm(here) : Infinity)
    const limit = Math.min(slowing(left, 0, most), here && next ? slowing(here.to - way.gone, Math.min(most * COASTAL, calm(here), calm(next)), most) : Infinity)
    const wanted = unseen > 0 ? fast + unseen * UNSEEN : way.pace > fast ? fast + (way.pace - fast) * Math.exp(-dt * 8) : Math.min(fast, way.pace + Math.max(most, fast) / SETS_OFF * dt)
    way.pace = Math.max(most * 0.03, Math.min(limit, wanted))
  }
  way.gone = Math.min(way.far, way.gone + way.pace * dt)
  return way.gone >= way.far
}
