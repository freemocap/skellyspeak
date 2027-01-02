import { KM, kmTo, turned, type At } from '../../../domain/world/land'
import type { Camera, Viewport } from './camera'
import { slerp } from './flight'
import { clamp, soft } from './motion'

/** The way from wherever somebody is over the globe down into a village, and back up again, in one movement. It never
 * stops: while the village is still being drawn it only goes on so slowly that it is there in time. */

/** So many pixels of a village, across or down, are one tile of the map: 15 km. */
export const PER_TILE = 320

const STEPS = 120
/** So long it takes to turn to where the way really leads, once that is known, in seconds. */
const TURNS = 0.5
/** How long the way takes, in seconds: at least and at most, and what comes closer and stepping back add to it. */
const LONG = { least: 1.25, most: 3.4, start: 0.55, closer: 0.42, back: 0.9 }

/** So much of the way is done after `t` of its time: it goes on as fast as it was, and comes to rest softly. */
const eased = (t: number, slope: number): number => slope * (t ** 3 - 2 * t ** 2 + t) + 3 * t ** 2 - 2 * t ** 3
/** A part of the way between two spots. */
export function partway(a: At, b: At, share: number): At {
  if (kmTo(a, b) > 40) return slerp(a, b, share)
  return { lat: a.lat + (b.lat - a.lat) * share, lon: turned(a.lon + turned(b.lon - a.lon) * share) }
}

export class Dive {
  /** How long all of it takes, in seconds, if nothing holds it up. */
  readonly long: number
  readonly from: Camera
  private readonly dip: number
  private readonly slope: number
  /** How much of the way across the globe is done, by how much of the way down is. */
  private readonly sums: number[]
  /** How much of its time is over, and how fast that goes. */
  private t = 0
  private rate = 1
  /** It leads somewhere else than it did, or closer: by how much, and how much of the turn is done. */
  private shift: At = { lat: 0, lon: 0 }
  private nearer = 0
  private turn = 1
  private end: number

  /** `pace` is how fast one is coming closer already, in logarithms for each second. */
  constructor(vp: Viewport, eye: Camera, private to: At, s1: number, pace = 0) {
    this.end = s1
    this.from = { ...eye }
    const closer = Math.log(s1 / eye.s), low = clamp(Math.min(vp.width, vp.height) * 0.6 / Math.max(1, kmTo(eye, to) / KM), Math.min(vp.fit, eye.s, s1), Math.min(eye.s, s1))
    // Whoever goes somewhere out of sight steps back first until it is in sight.
    const back = Math.log(Math.min(eye.s, s1) / low), high = closer + 2 * Math.log(eye.s / low)
    this.dip = back > 0.05 ? (high + Math.sqrt(Math.max(0, high * high - closer * closer))) / 4 : 0
    this.long = clamp(LONG.start + LONG.closer * Math.abs(closer) + LONG.back * back, LONG.least, LONG.most)
    this.slope = Math.abs(closer) < 0.1 ? 0 : clamp(pace * this.long / closer, 0, 2.4)
    this.sums = [0]
    for (let n = 1; n <= STEPS; n += 1) this.sums.push(this.sums[n - 1] + 1 / this.scale((n - 0.5) / STEPS))
    const all = this.sums[STEPS]
    this.sums = this.sums.map(sum => sum / all)
  }

  private scale(way: number): number { return Math.exp(Math.log(this.from.s) + Math.log(this.s1 / this.from.s) * way - this.dip * 4 * way * (1 - way)) }

  /** Where it leads, and how close to that. */
  get goal(): At { return this.to }
  get s1(): number { return this.end }
  /** Whether it is over. */
  get done(): boolean { return this.t === 1 && this.turn === 1 }
  /** How long it is until it comes as close as `s` for good, in seconds. */
  until(s: number): number {
    for (let n = STEPS; n > 0; n -= 1) { const t = n / STEPS; if (this.s1 > s ? this.scale(eased(t, this.slope)) < s : this.scale(eased(t, this.slope)) > s) return Math.max(0, t - this.t) * this.long }
    return 0
  }

  /** It leads somewhere else, a little beside where it seemed to, or not quite as close. */
  head(to: At, s1 = this.s1): void {
    if (Math.abs(to.lat - this.to.lat) < 1e-9 && Math.abs(turned(to.lon - this.to.lon)) < 1e-9 && Math.abs(s1 / this.s1 - 1) < 1e-6) return
    const left = 1 - soft(this.turn)
    this.nearer = this.nearer * left + Math.log(this.s1 / s1)
    this.end = s1
    this.shift = { lat: this.to.lat + this.shift.lat * left - to.lat, lon: turned(this.to.lon + this.shift.lon * left - to.lon) }
    this.to = to
    this.turn = 0
  }

  /** Goes on for some seconds, at a part of its pace. */
  step(dt: number, eye: Camera, pace: number): void {
    this.rate += (pace - this.rate) * (1 - Math.exp(-dt * 9))
    this.t = Math.min(1, this.t + dt / this.long * this.rate)
    this.turn = Math.min(1, this.turn + dt / TURNS)
    const way = clamp(eased(this.t, this.slope), 0, 1), n = Math.min(STEPS - 1, Math.floor(way * STEPS)), share = this.sums[n] + (this.sums[n + 1] - this.sums[n]) * (way * STEPS - n)
    const left = 1 - soft(this.turn), at = partway(this.from, { lat: this.to.lat + this.shift.lat * left, lon: turned(this.to.lon + this.shift.lon * left) }, share)
    eye.lat = clamp(at.lat, -84, 84)
    eye.lon = turned(at.lon)
    eye.q = undefined
    eye.s = this.done ? this.s1 : this.scale(way) * Math.exp(this.nearer * left * way)
  }
}
