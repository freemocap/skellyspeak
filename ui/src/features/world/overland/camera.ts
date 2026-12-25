import { EARTH, KM, RAD, turned, type At } from '../../../domain/world/land'
import { atSpot, seenAt } from './globe-painter'
import { T, offPage, onPage, pageNear, type PageAt } from './page'

/** One camera for both the globe and the overland map: one place `(lat, lon)`
 * and one scale `s` (device pixels per 15 km tile). */

export const ROUND = EARTH / KM

export interface Camera {
  lat: number
  lon: number
  /** Device pixels per 15 km overland tile. */
  s: number
}

export interface Viewport {
  width: number
  height: number
  ratio: number
  /** Scale at which the whole globe fits nicely in the viewport. */
  fit: number
  /** Minimum whole-number art pixel scale for the tiled overland map. */
  kmin: number
  /** Maximum whole-number art pixel scale for the tiled overland map. */
  kmax: number
}

export const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v))

export function measureViewport(cssWidth: number, cssHeight: number, devicePixelRatio = 1): Viewport {
  const ratio = devicePixelRatio || 1
  const width = Math.max(1, Math.round(cssWidth * ratio))
  const height = Math.max(1, Math.round(cssHeight * ratio))
  const fit = 0.43 * Math.min(width, height) / ROUND
  let kmin = 1
  while (
    width / (T * kmin) > 124
    || height / (T * kmin) > 72
    || (width * height) / (kmin * kmin) > 1.75e6
    || kmin < Math.floor(ratio * 0.8)
  ) {
    kmin += 1
  }
  const kmax = Math.max(6, Math.round(5 * ratio))
  return { width, height, ratio, fit, kmin, kmax }
}

/** Scale where the tiled overland map begins (1x at kmin). */
export const baseScale = (vp: Viewport): number => T * vp.kmin

/** Discrete zoom stops: smooth exponential stops on the globe, then whole-number pixel
 * multiples on the overland map. */
export function zoomStops(vp: Viewport): number[] {
  const list: number[] = []
  const base = baseScale(vp)
  for (let s = vp.fit; s < base * 0.62; s *= 2.15) list.push(s)
  for (let k = vp.kmin; k <= vp.kmax; k += k < 3 * vp.ratio ? 1 : Math.max(1, Math.round(vp.ratio))) {
    list.push(T * k)
  }
  return list
}

export function nextZoomStop(vp: Viewport, current: number, way: 1 | -1): number {
  const list = zoomStops(vp)
  if (way > 0) return list.find(s => s > current * 1.02) ?? list[list.length - 1]
  return [...list].reverse().find(s => s < current * 0.98) ?? list[0]
}

export function snapZoom(vp: Viewport, current: number): number | null {
  const base = baseScale(vp)
  const list = zoomStops(vp)
  if (current >= base * 0.8) {
    return list.reduce((a, b) => (Math.abs(Math.log(b / current)) < Math.abs(Math.log(a / current)) ? b : a))
  }
  if (current > base * 0.6) return base
  return null
}

/** Whether the camera is currently using flat overland projection rather than the sphere. */
export function isFlat(vp: Viewport, s: number, hasSheet: boolean): boolean {
  return hasSheet && s > baseScale(vp) * 0.84
}

/** Screen pixel `(px, py)` (in device pixels) to geographic coordinates, or null in space. */
export function geoAt(vp: Viewport, cam: Camera, sheetAt: PageAt | null, px: number, py: number): At | null {
  const dx = (px - vp.width / 2) / cam.s
  const dy = (py - vp.height / 2) / cam.s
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
    return { x: vp.width / 2 + p.x * ROUND * cam.s, y: vp.height / 2 + p.y * ROUND * cam.s, front: p.front }
  }
  const p = sheetAt ?? pageNear(cam.lat, cam.lon)
  const c = onPage(p, cam.lat, cam.lon)
  const q = onPage(p, at.lat, at.lon)
  return { x: vp.width / 2 + (q.x - c.x) * cam.s, y: vp.height / 2 + (q.y - c.y) * cam.s, front: 1 }
}

/** Adjusts `cam` so geographic point `at` stays directly under device pixel `(px, py)`. */
export function pinPoint(vp: Viewport, cam: Camera, sheetAt: PageAt | null, at: At, px: number, py: number): void {
  for (let i = 0; i < 3; i += 1) {
    const g = geoAt(vp, cam, sheetAt, px, py)
    if (!g) return
    cam.lat = clamp(cam.lat + clamp(at.lat - g.lat, -20, 20), -84, 84)
    cam.lon = turned(cam.lon + clamp(turned(at.lon - g.lon), -40, 40))
  }
}

/** Normalized 0..1 zoom gauge position (log scale from whole globe to closest overland). */
export function zoomMeter(vp: Viewport, s: number): number {
  return clamp(Math.log(s / vp.fit) / Math.log((T * vp.kmax) / vp.fit), 0, 1)
}

/** Standard landing zoom scale when arriving at an overland region. */
export function landingScale(vp: Viewport): number {
  return T * clamp(Math.max(vp.kmin + 1, Math.round(Math.min(vp.width / 620, vp.height / 400))), vp.kmin, vp.kmax)
}

export const soft = (t: number): number => t * t * (3 - 2 * t)
export const radLonScale = (lat: number): number => Math.max(0.1, Math.cos(lat * RAD))
