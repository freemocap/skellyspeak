import { expect, it } from 'vitest'
import type { HeldLand } from '../../generated/contracts'
import { DAYS, coverage, heldOn, shareOn } from './coverage'
import { GH, GW } from './globe-grid'
import { babel, secondIn } from './tongues'

const NOW = Date.parse('2026-12-28T12:00:00.000Z')
const day = (off: number) => new Date(NOW + off * 86_400_000).toISOString()
/** All of it is land, so that a circle is as large as it says. */
const ground = new Uint8Array(GW * GH).fill(4)
const circle = (lat: number, lon: number, from: number, until: number | null, reachKm = 180): HeldLand => ({ placeId: `${lat},${lon}`, lat, lon, reachKm, from: day(from), until: until === null ? null : day(until) })
const SIZE = Math.PI * 180 ** 2
const [MADRID, NEAR_MADRID, CAIRO] = [[40.4, -3.7], [40.4, -3.2], [30, 31.2]] as const

it('measures a circle of cleared land, and what lies in two of them once', () => {
  const one = coverage(ground, [circle(...MADRID, -3, null)], NOW).world.clear
  expect(one[DAYS] / SIZE).toBeCloseTo(1, 1)
  const two = coverage(ground, [circle(...MADRID, -3, null), circle(...NEAR_MADRID, -3, null)], NOW).world.clear
  expect(two[DAYS]).toBeGreaterThan(one[DAYS] * 1.05)
  expect(two[DAYS]).toBeLessThan(one[DAYS] * 1.4)
  expect(coverage(ground, [circle(-90, 0, -3, null)], NOW).world.clear[DAYS] / SIZE).toBeCloseTo(1, 1)
})

it('knows each day back and ahead: before it was cleared, while it was, and after the brambles have it again', () => {
  const { clear } = coverage(ground, [circle(...MADRID, -10, 5)], NOW).world, there = (off: number) => clear[DAYS + off] > 0
  expect([-30, -11, -10, 0, 4, 5, 30].map(there)).toEqual([false, false, true, true, true, false, false])
  // It grew, and what was there before does not count beside it.
  const grown = coverage(ground, [circle(...MADRID, -10, -4, 75), circle(...MADRID, -4, null)], NOW).world.clear
  expect(grown[DAYS - 5] / (Math.PI * 75 ** 2)).toBeCloseTo(1, 0)
  expect(grown[DAYS] / SIZE).toBeCloseTo(1, 1)
})

it('counts it for the languages that are spoken there, and for no other', () => {
  const all = coverage(ground, [circle(...MADRID, -1, null)], NOW)
  expect(all.of('es').clear[DAYS]).toBeCloseTo(all.world.clear[DAYS], 0)
  expect(shareOn(all.of('es'), 0)).toBeCloseTo(all.of('es').clear[DAYS] / all.of('es').land, 9)
  expect(shareOn(all.of('es'), 0)).toBeGreaterThan(shareOn(all.world, 0))
  expect(shareOn(all.of('es'), -2)).toBe(0)
  expect(shareOn(all.of('ar'), 0)).toBe(0)
  expect(coverage(ground, [circle(...CAIRO, -1, null)], NOW).of('ar').clear[DAYS]).toBeGreaterThan(SIZE * 0.95)
  expect(all.of('nobody speaks this')).toMatchObject({ land: 0 })
  expect(shareOn(all.of('nobody speaks this'), 0)).toBe(0)
})

it('counts a second language only where many people speak it beside the first', () => {
  const map = babel()
  const strong = map.share.findIndex((share, n) => map.second[n] > 0 && share > 200), even = map.share.findIndex((share, n) => map.second[n] > 0 && share < 150)
  expect(secondIn(map, strong)).toBe(0)
  expect(secondIn(map, even)).toBe(map.second[even])
})

it('says which land is clear on a day', () => {
  const held = [circle(...MADRID, -10, -4, 75), circle(...MADRID, -4, 9)]
  expect([-11, -5, 0, 9].map(off => heldOn(held, NOW, off).map(({ reachKm }) => reachKm))).toEqual([[], [75], [180], []])
})
