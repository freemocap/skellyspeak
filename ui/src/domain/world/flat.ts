import { RAD, turned, type At } from './land'

/** The whole world on one flat sheet, with all land as large as it is beside the rest: the Equal Earth projection of
 * Šavrič, Patterson and Jenny [@proj_eqearth2026]. Its middle is at 11 degrees east, so that its edge runs through
 * the Bering Strait, where there is hardly any land to cut. */
const [A1, A2, A3, A4] = [1.340264, -0.081106, 0.000893, 0.003796]
/** The longitude in the middle of it. */
export const MIDDLE = 11
/** What a parallel is counted by, instead of its latitude. At a pole it is a third of half a turn. */
const POLE = Math.PI / 3, STRETCH = Math.sqrt(3) / 2

const rise = (t: number): number => { const s = t * t, six = s * s * s; return t * (A1 + A2 * s + six * (A3 + A4 * s)) }
const slope = (t: number): number => { const s = t * t, six = s * s * s; return A1 + 3 * A2 * s + six * (7 * A3 + 9 * A4 * s) }
const TOP = rise(POLE)
/** How much of the width of the sheet a parallel has to each side of the middle. */
const halfAt = (t: number): number => Math.cos(t) * A1 / slope(t) / 2

/** How many times as wide as high the sheet is. */
export const WIDE = Math.PI / (STRETCH * A1) / TOP

/** One line across the sheet, by how far down it is, from 0 to 1: its latitude, and how much of the width it has to each
 * side of the middle. */
export function lineAt(y: number): { lat: number; half: number } {
  const wanted = Math.max(-1, Math.min(1, 1 - 2 * y)) * TOP
  let t = wanted / A1
  for (let step = 0; step < 12; step += 1) {
    const off = (rise(t) - wanted) / slope(t)
    t -= off
    if (Math.abs(off) < 1e-12) break
  }
  return { lat: Math.asin(Math.max(-1, Math.min(1, Math.sin(t) / STRETCH))) / RAD, half: halfAt(t) }
}

/** Where somewhere is on the sheet, both ways from 0 to 1, from its upper left corner on. */
export function onSheet({ lat, lon }: At): { x: number; y: number } {
  const t = Math.asin(STRETCH * Math.sin(lat * RAD))
  return { x: 0.5 + turned(lon - MIDDLE) / 180 * halfAt(t), y: (1 - rise(t) / TOP) / 2 }
}

/** What is at a point of the sheet, or nothing beside its round sides. */
export function fromSheet(x: number, y: number): At | null {
  if (y < 0 || y > 1) return null
  const { lat, half } = lineAt(y)
  return Math.abs(x - 0.5) > half ? null : { lat, lon: turned((x - 0.5) / half * 180 + MIDDLE) }
}
