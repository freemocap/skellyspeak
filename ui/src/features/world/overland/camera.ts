import { EARTH, KM, RAD, turned, type At } from '../../../domain/world/land'
import { quatFromAt, setEyeQuat, type LookEye } from '../../../domain/world/quat'
import { atSpot, seenAt } from './globe-painter'
import { clamp, coming, soft } from './motion'
import { LT, T, offPage, onPage, pageNear, type PageAt } from './page'

/** One camera for both the globe and the overland map: one place `(lat, lon)`,
 * north-up orientation quaternion `q` for singularity-free globe rendering, and one scale `s`
 * (device pixels per 15 km tile). */

export const ROUND = EARTH / KM
/** Maximum globe latitude so north-up orientation stays well-defined while still showing both poles clearly. */
export const MAX_GLOBE_LAT = 85

export interface Camera extends LookEye {
  /** Device pixels per 15 km overland tile. */
  s: number
}

export interface Viewport {
  width: number
  height: number
  ratio: number
  /** The middle of what is not covered by a panel, in device pixels. */
  cx: number
  cy: number
  /** Scale at which the whole globe fits nicely in the viewport. */
  fit: number
  /** Minimum whole-number art pixel scale for the tiled overland map. */
  kmin: number
  /** The largest whole-number scale of it. From closer by there are its leaves. */
  kmax: number
}

/** As many tiles of the overland map as fit across and down at the farthest. With more of them, nobody could
 * tell a house from a bramble. */
const MOST_TILES = { across: 62, down: 48 }
/** How much closer one press of the button brings the globe, about. */
const STEP = 2.1
/** How small the globe can get, compared with all of it filling the window: a marble, with the sky around it. */
const FARTHEST = 0.26
/** From where to where, by how much of the globe there is, a marble gets the lights of its cities, and the towns of
 * SkellyNet their plates. */
export const LIGHTS_COME = [0.3, 0.6] as const
/** From where to where, by how close it is to the first whole scale of the map one walks on, one gets from the globe to
 * that map. The pictures of the places become those that they have on the map, and stay where they are, while the
 * ground of the map comes in under them, the places on it, and at last trees and brambles. */
export const PICTURES_GROW = [0.46, 0.68] as const
export const GROUND_COMES = [0.66, 0.88] as const
export const PLACES_COME = [0.7, 0.86] as const
export const THINGS_COME = [0.78, 1] as const
/** From where to where its leaves come in over that map, which show the same land from closer by. Their pixels are the
 * smaller ones, so they take over as soon as those are hardly smaller on the screen than the map's have been. */
const LEAVES_COME = [1.7, 2.6] as const

/** How much of the window panels lie over, from each side and in CSS pixels. */
export interface Covered { left: number; right: number; top: number; bottom: number }
export const NOTHING: Covered = { left: 0, right: 0, top: 0, bottom: 0 }

/** A panel lies over the map: which part is covered if the globe goes where it has the most room, beside it or above. */
export function roomBeside(all: DOMRect, over: DOMRect): Covered {
  const ways: [number, Covered][] = [
    [Math.min(all.right - over.right, all.height), { ...NOTHING, left: over.right - all.left }],
    [Math.min(over.left - all.left, all.height), { ...NOTHING, right: all.right - over.left }],
    [Math.min(over.top - all.top, all.width), { ...NOTHING, bottom: all.bottom - over.top }],
    [Math.min(all.bottom - over.bottom, all.width), { ...NOTHING, top: over.bottom - all.top }],
  ]
  return ways.reduce((best, way) => way[0] > best[0] ? way : best)[1]
}

/** How large a pixel of the globe is, in pixels of the screen. There are about half a million of them at most. */
export const globeGrain = (width: number, height: number, ratio: number): number => Math.max(Math.ceil(ratio * 0.75), Math.ceil(Math.sqrt(width * height / 520000)))
/** How large a pixel of the light of a place is on the globe: a small window has smaller ones. */
export const lightGrain = ({ width, height, ratio }: Viewport): number => Math.max(2, Math.round(ratio * (Math.min(width, height) / ratio < 560 ? 1.4 : 2)))
/** How many pixels of its own the map needs for each CSS pixel to look the same. */
const ENOUGH = 1.75
/** How many it has. A pixel of the globe is three of the screen's on a phone, and the map draws it as two that are larger:
 * nobody can see that, and it takes less than half of the memory. */
export function sharpness(cssWidth: number, cssHeight: number, devicePixelRatio = 1): number {
  const ratio = devicePixelRatio || 1, grain = globeGrain(cssWidth * ratio, cssHeight * ratio, ratio)
  return ratio * Math.min(grain, Math.ceil(grain * ENOUGH / ratio)) / grain
}

export function measureViewport(cssWidth: number, cssHeight: number, devicePixelRatio = 1, covered: Covered = NOTHING): Viewport {
  const ratio = devicePixelRatio || 1
  const width = Math.max(1, Math.round(cssWidth * ratio))
  const height = Math.max(1, Math.round(cssHeight * ratio))
  const [left, right, top, bottom] = [covered.left * ratio, covered.right * ratio, covered.top * ratio, covered.bottom * ratio]
  const fit = 0.43 * Math.min(width - left - right, height - top - bottom) / ROUND
  let kmin = 1
  while (
    width / (T * kmin) > MOST_TILES.across
    || height / (T * kmin) > MOST_TILES.down
    || (width * height) / (kmin * kmin) > 1.75e6
    || kmin < Math.floor(ratio * 0.8)
  ) {
    kmin += 1
  }
  const kmax = Math.max(kmin + 1, Math.floor(kmin * LEAVES_COME[0]))
  return { width, height, ratio, cx: (left + width - right) / 2, cy: (top + height - bottom) / 2, fit, kmin, kmax }
}

/** Scale where the tiled overland map begins (1x at kmin). */
export const baseScale = (vp: Viewport): number => T * vp.kmin

/** From how far away, and from how close, one can look. */
export const farthest = (vp: Viewport): number => vp.fit * FARTHEST
export const closest = (vp: Viewport): number => LT * Math.max(2, Math.round(1.5 * vp.ratio), Math.ceil(vp.kmin * 0.75))
/** From which scale on the leaves of the map come in, and from which on there is nothing else. */
export const leavesFrom = (vp: Viewport): number => T * Math.max(vp.kmin + 1, LEAVES_COME[0] * vp.kmin)
export const leavesTo = (vp: Viewport): number => leavesFrom(vp) * LEAVES_COME[1] / LEAVES_COME[0]

/** Where the buttons stop: two steps away from the globe, even steps down to the overland map, whole-number pixel
 * multiples on it, then where its leaves have come, and as close as one can get. The wheel, and two fingers, stop
 * wherever somebody wants. */
export function zoomStops(vp: Viewport): number[] {
  const list: number[] = [farthest(vp), farthest(vp) / Math.sqrt(FARTHEST)]
  const base = baseScale(vp)
  const steps = Math.max(1, Math.round(Math.log(base / vp.fit) / Math.log(STEP)))
  for (let nth = 0; nth < steps; nth += 1) list.push(vp.fit * (base / vp.fit) ** (nth / steps))
  for (let k = vp.kmin; k <= vp.kmax; k += k < 3 * vp.ratio ? 1 : Math.max(1, Math.round(vp.ratio))) {
    list.push(T * k)
  }
  list.push(wholeNear(leavesTo(vp), LT) ?? leavesTo(vp), closest(vp))
  return list
}

export function nextZoomStop(vp: Viewport, current: number, way: 1 | -1): number {
  const list = zoomStops(vp)
  if (way > 0) return list.find(s => s > current * 1.02) ?? list[list.length - 1]
  return [...list].reverse().find(s => s < current * 0.98) ?? list[0]
}

/** The whole-number multiple of `unit` next to a scale, if it is so near that nobody sees the difference. */
const wholeNear = (s: number, unit: number): number | null => { const whole = unit * Math.max(1, Math.round(s / unit)); return Math.abs(Math.log(whole / s)) < 0.07 ? whole : null }

/** Where the zoom comes to rest by itself once nobody moves it, if that is anywhere else than where it is. Halfway
 * between the globe and the map, or between the map and its leaves, one would go on seeing both. And where the pixels of
 * the map are nearly whole ones, they become whole, so little that nobody sees it move. */
export function restingZoom(vp: Viewport, current: number): number | null {
  const base = baseScale(vp), close = current / base
  if (close > GROUND_COMES[0] && close < 1) return base * (close > 0.8 ? 1 : GROUND_COMES[0])
  if (close < 1) return null
  const [from, to] = [leavesFrom(vp), leavesTo(vp)]
  if (current > from * 1.02 && current < to * 0.98) return current < Math.sqrt(from * to) ? from : to
  return wholeNear(current, current < to * 0.98 ? T : LT)
}

/** How large a pixel of Skelly, and of the picture of a place, is on the map one walks on. They grow with the land, but not
 * once its leaves are there: from close by a house is a house, and not a district. */
export function grainOn(vp: Viewport, s: number, end: number): number {
  const from = leavesFrom(vp), to = closest(vp)
  return s <= from ? s / T : from / T + (end - from / T) * soft(clamp(Math.log(s / from) / Math.log(to / from), 0, 1))
}
export const placeGrain = (vp: Viewport, s: number): number => grainOn(vp, s, Math.ceil(leavesFrom(vp) / T)) * Math.max(1, s / closest(vp))
export const heroGrain = (vp: Viewport, s: number): number => grainOn(vp, s, Math.max(2, Math.round(1.35 * vp.kmin)))

/** Whether all of the globe is to be seen, and about as large as it can be.
 * Pass `was = true` for hysteresis so scales near the boundary never chatter between modes. */
export const isWhole = (vp: Viewport, s: number, was = false): boolean => Math.abs(Math.log(s / vp.fit)) < (was ? 0.30 : 0.22)

/** Maps a scale from `before` to `after` when panels open/close or the window resizes.
 * Keeps `s / vp.fit` invariant across the whole-globe and marble range so layout changes
 * (such as mounting or dismissing the title overlay) can never flip `isWhole` back and forth. */
export function scaleForRefit(s: number, before: Viewport, after: Viewport): number {
  const rFit = after.fit / before.fit
  const rBase = baseScale(after) / baseScale(before)
  const u = s / before.fit
  if (u <= 1.4) return s * rFit
  if (u >= 3.0) return s * rBase
  const t = coming(u, 1.4, 3.0)
  return s * Math.exp(Math.log(rFit) * (1 - t) + Math.log(rBase) * t)
}

/** Whether the camera is currently using flat overland projection rather than the sphere. */
export function isFlat(vp: Viewport, s: number, hasSheet: boolean): boolean {
  return hasSheet && s > baseScale(vp) * 0.84
}

/** Screen pixel `(px, py)` (in device pixels) to geographic coordinates, or null in space. */
export function geoAt(vp: Viewport, cam: Camera, sheetAt: PageAt | null, px: number, py: number): At | null {
  const dx = (px - vp.cx) / cam.s
  const dy = (py - vp.cy) / cam.s
  if (!isFlat(vp, cam.s, sheetAt !== null)) {
    return atSpot(cam, dx / ROUND, dy / ROUND)
  }
  const p = sheetAt ?? pageNear(cam.lat, cam.lon)
  const c = onPage(p, cam.lat, cam.lon)
  return offPage(p, c.x + dx, c.y + dy)
}

/** Geographic point to device pixel coordinates; `front < 0` lies behind the horizon on the globe. */
export function projectPoint(
  vp: Viewport,
  cam: Camera,
  sheetAt: PageAt | null,
  at: At,
): { x: number; y: number; front: number } {
  if (!isFlat(vp, cam.s, sheetAt !== null)) {
    const p = seenAt(cam, at)
    return { x: vp.cx + p.x * ROUND * cam.s, y: vp.cy + p.y * ROUND * cam.s, front: p.front }
  }
  const p = sheetAt ?? pageNear(cam.lat, cam.lon)
  const c = onPage(p, cam.lat, cam.lon)
  const q = onPage(p, at.lat, at.lon)
  return { x: vp.cx + (q.x - c.x) * cam.s, y: vp.cy + (q.y - c.y) * cam.s, front: 1 }
}

/** Exact closed-form north-up spherical solve placing geographic `at` at unit-disc point `(sx, sy)`.
 * Never iterates in Euler `(lat, lon)` space, avoids wrong-sign polar jumps on the far side of a pole,
 * and reports `clamped = true` if the requested screen point exceeds the polar cap or latitude circle of `at`. */
function solveNorthUpPin(
  cam: At,
  at: At,
  sx: number,
  sy: number,
): { lat: number; lon: number; clamped: boolean } | null {
  const r2 = sx * sx + sy * sy
  if (r2 >= 1) return null
  const sz = Math.sqrt(1 - r2)
  const sinP = Math.sin(at.lat * RAD)
  const cosP = Math.cos(at.lat * RAD)
  const viewAngle = Math.atan2(sy, sz)
  if (cosP <= 1e-6) {
    const rawLat = (Math.atan2(sinP, 0) - viewAngle) / RAD
    return {
      lat: clamp(rawLat, -MAX_GLOBE_LAT, MAX_GLOBE_LAT),
      lon: turned(cam.lon),
      clamped: Math.abs(rawLat) > MAX_GLOBE_LAT,
    }
  }
  const ratio = sx / cosP
  const lonClamped = Math.abs(ratio) > 0.96
  const d1 = Math.asin(clamp(ratio, -1, 1))
  const candidates = [d1, Math.PI - d1]
  let best: { lat: number; lon: number; clamped: boolean; lonStep: number; err: number } | null = null
  for (const d of candidates) {
    const lon = turned(at.lon - d / RAD)
    const B = cosP * Math.cos(d)
    const rawLat = (((Math.atan2(sinP, B) - viewAngle) / RAD + 540) % 360) - 180
    const lat = clamp(rawLat, -MAX_GLOBE_LAT, MAX_GLOBE_LAT)
    const seen = seenAt({ lat, lon }, at)
    const err = Math.hypot(seen.x - sx, -seen.y - sy, seen.front - sz)
    const lonStep = Math.abs(turned(lon - cam.lon))
    const clamped = lonClamped || Math.abs(rawLat) > MAX_GLOBE_LAT
    // Prefer the hemisphere that does not flip longitude by ~180° across a pole, breaking ties by screen accuracy.
    if (
      !best
      || (lonStep < 90 && best.lonStep >= 90)
      || ((lonStep < 90) === (best.lonStep < 90) && (err < best.err - 1e-4 || (Math.abs(err - best.err) <= 1e-4 && lonStep < best.lonStep)))
    ) {
      best = { lat, lon, clamped, lonStep, err }
    }
  }
  return best ? { lat: best.lat, lon: best.lon, clamped: best.clamped } : null
}

/** Adjusts `cam` so geographic point `at` stays directly under device pixel `(px, py)` while keeping north up. */
export function pinPoint(vp: Viewport, cam: Camera, sheetAt: PageAt | null, at: At, px: number, py: number): void {
  if (isFlat(vp, cam.s, sheetAt !== null)) {
    const p = sheetAt ?? pageNear(cam.lat, cam.lon)
    const q = onPage(p, at.lat, at.lon)
    const next = offPage(p, q.x - (px - vp.cx) / cam.s, q.y - (py - vp.cy) / cam.s)
    cam.lat = clamp(next.lat, -84, 84)
    cam.lon = turned(next.lon)
    cam.q = undefined
    return
  }
  const R = ROUND * cam.s
  const solved = solveNorthUpPin(cam, at, (px - vp.cx) / R, -(py - vp.cy) / R)
  if (!solved) return
  setEyeQuat(cam, quatFromAt(solved.lat, solved.lon))
}

/** Drags the globe while keeping north strictly up, without polar sticking, gimbal lock, or freezing in space:
 * pins `anchor` cleanly inside the disc when feasible, and transitions seamlessly to bounded-speed north-up
 * spherical panning near/outside the limb or pole circle (re-anchoring immediately on clamp so reversing
 * direction off a pole responds on the very first pixel). */
export function dragGlobe(
  vp: Viewport,
  cam: Camera,
  anchor: At | null,
  px: number,
  py: number,
  lastPx: number,
  lastPy: number,
): At | null {
  const R = ROUND * cam.s
  const nx = (px - vp.cx) / R
  const ny = -(py - vp.cy) / R
  const r2 = nx * nx + ny * ny
  if (anchor && r2 < 0.92 && Math.abs(nx) < Math.cos(anchor.lat * RAD) * 0.94) {
    const solved = solveNorthUpPin(cam, anchor, nx, ny)
    if (solved && !solved.clamped) {
      setEyeQuat(cam, quatFromAt(solved.lat, solved.lon))
      return anchor
    }
  }
  // Outside the limb, near a polar circle boundary, or pushed against ±MAX_GLOBE_LAT: pan smoothly with bounded speed.
  const dLat = (py - lastPy) / R / RAD
  const nextLat = clamp(cam.lat + dLat, -MAX_GLOBE_LAT, MAX_GLOBE_LAT)
  const cosScale = Math.max(0.25, Math.cos(nextLat * RAD))
  const dLon = -(px - lastPx) / R / cosScale / RAD
  setEyeQuat(cam, quatFromAt(nextLat, turned(cam.lon + dLon)))
  // Re-anchor immediately once inside the disc so reversing off a pole or returning from space never has a dead zone.
  return r2 < 0.88 ? geoAt(vp, cam, null, px, py) : null
}

/** So much room there is for somebody at the edges of the picture, in CSS pixels. They are taller than wide. */
const ROOM = { side: 34, top: 76, bottom: 26 }
/** How close to the edge of the globe they may come, as a part of its radius. */
const LIMB = 0.995

/** Where somebody on the globe is on the screen, and how far across and down from where all of them would be in it. */
function strays(vp: Viewport, cam: Camera, at: At, under: Covered): { x: number; y: number; dx: number; dy: number; front: number } {
  const { x, y, front } = projectPoint(vp, cam, null, at)
  const [left, right] = [(under.left + ROOM.side) * vp.ratio, vp.width - (under.right + ROOM.side) * vp.ratio]
  const [top, bottom] = [(under.top + ROOM.top) * vp.ratio, vp.height - (under.bottom + ROOM.bottom) * vp.ratio]
  const [across, down] = [clamp(x, left, Math.max(left, right)) - vp.cx, clamp(y, top, Math.max(top, bottom)) - vp.cy]
  const within = Math.min(1, LIMB * ROUND * cam.s / Math.max(1, Math.hypot(across, down)))
  return { x, y, dx: x - vp.cx - across * within, dy: y - vp.cy - down * within, front }
}
/** How far somebody on the globe is out of the picture, in pixels: 0 where all of them is in it. */
export function outOfPicture(vp: Viewport, cam: Camera, at: At, under: Covered): number {
  const { dx, dy, front } = strays(vp, cam, at, under)
  return front > 0 ? Math.hypot(dx, dy) : Infinity
}
/** Turns the globe along with somebody who leaves the picture or goes behind the globe, no further than it takes to have
 * them in it again. Says whether there is still something left to do. */
export function turnAlong(vp: Viewport, cam: Camera, at: At, under: Covered, dt: number): boolean {
  const { x, y, dx, dy, front } = strays(vp, cam, at, under), share = Math.exp(-dt * 6) - 1
  if (front <= 0 || Math.hypot(dx, dy) < vp.ratio) return false
  pinPoint(vp, cam, null, at, x + dx * share, y + dy * share)
  return true
}

/** How near one is: 0 where all of the globe is in sight, and 1 on the map that one walks on. */
export const nearness = (vp: Viewport, s: number): number => clamp(Math.log(s / vp.fit) / Math.log(baseScale(vp) / vp.fit), 0, 1)

/** Normalized 0..1 zoom gauge position (log scale from as far as one can get to the closest overland). */
export function zoomMeter(vp: Viewport, s: number): number {
  return clamp(Math.log(s / farthest(vp)) / Math.log(closest(vp) / farthest(vp)), 0, 1)
}

/** Standard landing zoom scale when arriving at an overland region. */
export function landingScale(vp: Viewport): number {
  return T * clamp(Math.max(vp.kmin + 1, Math.round(Math.min(vp.width / 620, vp.height / 400))), vp.kmin, vp.kmax)
}

