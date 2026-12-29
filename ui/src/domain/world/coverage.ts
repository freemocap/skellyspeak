import type { HeldLand } from '../../generated/contracts'
import { GH, GW } from './globe-grid'
import { DEG, RAD, sidesAt } from './land'
import { babel, secondIn } from './tongues'

/** How much land there is where a language is spoken, how much of it is clear of brambles, and how that was and will be on
 * the days around today. It is counted on the grid of the globe, by the same map of languages that is drawn there. */

/** So many days back, and as many ahead. */
export const DAYS = 30
const DAY_MS = 86_400_000

/** All of the land there, and what of it is clear on each day, both in square kilometers. Today is at `DAYS`. */
export interface Cover { land: number; clear: Float64Array }
export interface Coverage { world: Cover; of: (code: string) => Cover }

/** How large the cells of a row are. */
const AREAS = Float64Array.from({ length: GH }, (_, row) => (DEG * 180 / GH) * (DEG * 360 / GW) * Math.cos((90 - (row + 0.5) / GH * 180) * RAD))

/** Which languages are spoken in a cell of the globe, by their numbers. */
function spokenIn(cell: number): readonly [number, number] {
  const all = babel(), row = Math.floor(cell / GW), column = cell % GW
  const n = Math.floor(row / GH * all.height) * all.width + Math.floor(column / GW * all.width)
  return [all.first[n], secondIn(all, n)]
}

interface Land { all: number; by: Float64Array }
const measured = new WeakMap<Uint8Array, Land>()
/** How much land there is altogether, and with each language. It is the same for as long as the globe is. */
function landOf(ground: Uint8Array): Land {
  const known = measured.get(ground)
  if (known) return known
  const land: Land = { all: 0, by: new Float64Array(babel().codes.length + 1) }
  for (let cell = 0; cell < ground.length; cell += 1) {
    if (!ground[cell]) continue
    const area = AREAS[Math.floor(cell / GW)], [first, second] = spokenIn(cell)
    land.all += area
    if (first) land.by[first] += area
    if (second) land.by[second] += area
  }
  measured.set(ground, land)
  return land
}

/** The cells of land around a place, up to so many kilometers. */
function around(ground: Uint8Array, { reachKm, ...at }: HeldLand): number[] {
  const cells: number[] = [], up = reachKm / DEG
  for (let row = Math.max(0, Math.floor((90 - at.lat - up) / 180 * GH)); row <= Math.min(GH - 1, Math.ceil((90 - at.lat + up) / 180 * GH)); row += 1) {
    const sides = sidesAt(at, reachKm, 90 - (row + 0.5) / GH * 180)
    if (sides < 0) continue
    // From the first middle of a cell inside of it to the last one, and never more than once around.
    const from = Math.ceil((at.lon - sides + 180) / 360 * GW - 0.5), to = Math.min(from + GW - 1, Math.floor((at.lon + sides + 180) / 360 * GW - 0.5))
    for (let column = from; column <= to; column += 1) {
      const cell = row * GW + (column % GW + GW) % GW
      if (ground[cell]) cells.push(cell)
    }
  }
  return cells
}

/** `now` is today. What lies in several circles of cleared land counts once. */
export function coverage(ground: Uint8Array, held: readonly HeldLand[], now: number): Coverage {
  const land = landOf(ground), days = DAYS * 2 + 1
  const world: Cover = { land: land.all, clear: new Float64Array(days) }
  const by = new Map<number, Float64Array>()
  const clearOf = (one: number) => { let clear = by.get(one); if (!clear) by.set(one, clear = new Float64Array(days)); return clear }
  const known = new Map<number, number>(), cells: { area: number; clear: Float64Array[] }[] = []
  const circles = held.map(one => ({ from: Date.parse(one.from), until: one.until === null ? Infinity : Date.parse(one.until), one }))
    .filter(({ from, until }) => until > now - DAYS * DAY_MS && from <= now + DAYS * DAY_MS)
    .map(({ from, until, one }) => ({
      from, until,
      cells: around(ground, one).map(cell => {
        let nth = known.get(cell)
        if (nth === undefined) {
          known.set(cell, nth = cells.length)
          cells.push({ area: AREAS[Math.floor(cell / GW)], clear: [world.clear, ...spokenIn(cell).filter(Boolean).map(clearOf)] })
        }
        return nth
      }),
    }))
  const counted = new Int16Array(cells.length).fill(-1)
  for (let day = 0; day < days; day += 1) {
    const at = now + (day - DAYS) * DAY_MS
    for (const { from, until, cells: inside } of circles) {
      if (from > at || until <= at) continue
      for (const nth of inside) {
        if (counted[nth] === day) continue
        counted[nth] = day
        const { area, clear } = cells[nth]
        for (const one of clear) one[day] += area
      }
    }
  }
  const numbers = new Map(babel().codes.map((code, nth) => [code, nth + 1])), none = new Float64Array(days)
  return { world, of: code => { const nth = numbers.get(code) ?? 0; return { land: land.by[nth], clear: by.get(nth) ?? none } } }
}

/** How much of it is clear on a day counted from today, from 0 to 1. */
export const shareOn = ({ land, clear }: Cover, day: number): number => land > 0 ? clear[day + DAYS] / land : 0

/** What is clear on a day, of all that there ever was. */
export const heldOn = (held: readonly HeldLand[], now: number, day: number): HeldLand[] => {
  const at = now + day * DAY_MS
  return held.filter(({ from, until }) => Date.parse(from) <= at && (until === null || Date.parse(until) > at))
}
