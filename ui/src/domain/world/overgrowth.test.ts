import { beforeAll, expect, it } from 'vitest'
import { buildAtlas, cellFor, type Atlas } from './atlas'
import { GROWN, overgrowth, overrun } from './overgrowth'

const OAXACA = { lat: 17.07, lon: -96.72 }
let atlas: Atlas
beforeAll(() => { atlas = buildAtlas(360, 180) })
const thorny = (kinds: Uint8Array) => kinds.filter(kind => kind > 0 && kind <= GROWN.lit).length

it('has all the land and none of the sea where nobody new is understood', () => {
  const kinds = overgrowth(atlas, [])
  kinds.forEach((kind, cell) => expect(kind > 0).toBe(atlas.ground[cell] > 0))
  expect(kinds).not.toContain(GROWN.flower)
})

it('lets go around a village, in flower along the edge, and the farther the more of it is open', () => {
  const asleep = overgrowth(atlas, [{ ...OAXACA, reach: 3 }])
  const open = overgrowth(atlas, [{ ...OAXACA, reach: 12 }])
  expect(open[cellFor(atlas, OAXACA.lat, OAXACA.lon)]).toBe(GROWN.free)
  expect(open).toContain(GROWN.flower)
  expect(open).toContain(GROWN.leaf)
  expect(thorny(open)).toBeLessThan(thorny(asleep))
  expect(thorny(asleep)).toBeLessThan(thorny(overgrowth(atlas, [])))
  // On the other side of the world nothing has changed.
  const kyoto = cellFor(atlas, 35, 135.8)
  expect(open[kyoto]).toBe(asleep[kyoto])
})

it('comes over all of the land from one place, and never gives any of it back', () => {
  const babel = { lat: 32.5, lon: 44.4 }
  const by = overrun(atlas, babel)
  expect(by(0).every(kind => kind === GROWN.free)).toBe(true)
  const stages = [0.03, 0.12, 0.3, 0.6, 1].map(by)
  expect(stages[0][cellFor(atlas, babel.lat, babel.lon)]).not.toBe(GROWN.free)
  expect(stages[1][cellFor(atlas, OAXACA.lat, OAXACA.lon)]).toBe(GROWN.free)
  for (const [index, now] of stages.entries()) {
    const before = index > 0 ? stages[index - 1] : by(0)
    expect(thorny(now)).toBeGreaterThan(thorny(before))
    before.forEach((kind, cell) => { if (kind !== GROWN.free) expect(now[cell]).toBe(kind) })
  }
  // In the end the world is what the learner finds on the map.
  expect(stages[4]).toEqual(overgrowth(atlas, []))
})
