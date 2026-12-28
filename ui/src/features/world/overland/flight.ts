import { KM, RAD, kmTo, turned, v3, type At } from '../../../domain/world/land'
import { baseScale, type Camera, type Viewport } from './camera'
import { clamp, soft } from './motion'

/** Smooth parabolic flight across the globe: rises up so the destination comes into
 * sight, arcs along a great circle, and descends once the target page is painted. */

export interface Flight {
  a: At
  b: At
  s0: number
  s1: number
  dip: number
  sums: number[]
  t: number
  long: number
  /** What happens once it is over, or a part of the way before, from 0 to 1. */
  then?: () => void
  due: number
}

export function slerp(a: At, b: At, t: number): At {
  const p = v3(a.lat, a.lon)
  const q = v3(b.lat, b.lon)
  const w = Math.acos(clamp(p[0] * q[0] + p[1] * q[1] + p[2] * q[2], -1, 1))
  if (w < 1e-5) return b
  const x = Math.sin((1 - t) * w) / Math.sin(w)
  const y = Math.sin(t * w) / Math.sin(w)
  const rx = p[0] * x + q[0] * y
  const ry = p[1] * x + q[1] * y
  const rz = p[2] * x + q[2] * y
  return { lat: Math.asin(clamp(ry, -1, 1)) / RAD, lon: Math.atan2(rz, rx) / RAD }
}

/** How long the way down to a place takes whoever goes in there, in seconds. */
const DIVE = 1.1

/** `dive`: straight down and quickly, for whoever wants to go in. What happens at the end happens halfway already, so
 * that it gets dark while the ground still comes closer. */
export function planFlight(
  vp: Viewport,
  from: Camera,
  to: At,
  s1: number,
  then?: () => void,
  dive = false,
): Flight {
  const a = { lat: from.lat, lon: from.lon }
  const far = kmTo(a, to) / KM
  const s0 = from.s
  const least = Math.min(vp.fit, s0, s1)
  const low = clamp(Math.min(vp.width, vp.height) * 0.6 / Math.max(1, far), least, Math.min(s0, s1))
  const dip = dive ? 0 : Math.max(0, (Math.log(s0) + Math.log(s1)) / 2 - Math.log(low))
  let sum = 0
  const sums = [0]
  for (let i = 1; i <= 80; i += 1) {
    const u = i / 80
    sum += 1 / Math.exp(Math.log(s0) + (Math.log(s1) - Math.log(s0)) * u - dip * 4 * u * (1 - u))
    sums.push(sum)
  }
  for (let i = 0; i < sums.length; i += 1) sums[i] /= sum || 1
  const long = far < 0.5 && Math.abs(Math.log(s1 / s0)) < 0.05
    ? 0.01
    : clamp(0.75 + dip * 0.42 + Math.abs(Math.log(s1 / s0)) * 0.16 + Math.min(0.5, far / 200), 0.6, 3.6)
  return { a, b: to, s0, s1, dip, sums, t: 0, long: dive ? Math.min(long, DIVE) : long, then, due: dive ? 0.5 : 1 }
}

/** Advances a flight by `dt` seconds. Holds at 72% when descending into an unpainted page.
 * Applies the updated camera state to `eye` and says whether it has arrived. */
export function stepFlight(
  flight: Flight,
  dt: number,
  vp: Viewport,
  eye: Camera,
  hasTargetPage: boolean,
): boolean {
  const base = baseScale(vp)
  if (flight.t > 0.3 * flight.long || !flight.dip || eye.s < base * 0.7 || hasTargetPage) {
    flight.t += dt
  } else {
    flight.t += dt * 0.6
  }
  if (flight.s1 > base * 0.9 && flight.t / flight.long > 0.72 && !hasTargetPage) {
    flight.t = 0.72 * flight.long
  }
  const u = soft(clamp(flight.t / flight.long, 0, 1))
  const idx = Math.min(79, Math.floor(u * 80))
  const p = flight.sums[idx] + (flight.sums[idx + 1] - flight.sums[idx]) * (u * 80 - idx)
  const at = slerp(flight.a, flight.b, p)
  eye.lat = clamp(at.lat, -84, 84)
  eye.lon = turned(at.lon)
  eye.s = Math.max(
    Math.min(vp.fit * 0.9, flight.s0, flight.s1),
    Math.exp(Math.log(flight.s0) + (Math.log(flight.s1) - Math.log(flight.s0)) * u - flight.dip * 4 * u * (1 - u)),
  )
  const done = flight.t >= flight.long
  if (done) eye.s = flight.s1
  return done
}
