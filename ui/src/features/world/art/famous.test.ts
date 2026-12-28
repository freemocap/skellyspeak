import { expect, it } from 'vitest'
import { worldCatalog } from '../../../../tests/fixtures/world'
import { citySize } from '../overland/state'
import { cityscape, PLAIN } from './cityscape'
import { FAMOUS, famous, shapeOf, type Famous } from './famous'
import { CLEAR } from './palette'
import type { Sprite } from './pixels'

const KINDS = [...new Set(Object.values(FAMOUS))]
const cities = new Map(worldCatalog.places.filter(({ kind }) => kind === 'city').map(place => [place.id, place]))
const rowsOf = ({ width, height, data }: Sprite) => Array.from({ length: height }, (_, y) => data.slice(y * width, (y + 1) * width).filter(tone => tone !== CLEAR).length)
/** How much of the smaller picture is drawn the same in the other one, from their lower left corners. */
const same = (a: Sprite, b: Sprite) => {
  const [wide, high] = [Math.min(a.width, b.width), Math.min(a.height, b.height)]
  let alike = 0
  for (let y = 1; y <= high; y += 1) for (let x = 0; x < wide; x += 1) if (a.data[(a.height - y) * a.width + x] === b.data[(b.height - y) * b.width + x]) alike += 1
  return alike / (wide * high)
}

it('stands only in cities that are on the map', () => {
  for (const id of Object.keys(FAMOUS)) expect(cities.get(id), id).toBeDefined()
})

it.each(KINDS)('%s stands on the ground, whole, from a mark on the map to a tower in its city', kind => {
  for (const high of [9, 16, 34, 68, 150]) {
    const art = famous(kind, high), rows = rowsOf(art)
    expect(art.width).toBeGreaterThanOrEqual(shapeOf(kind).wide * high)
    // Its outline is all that is on the last row, and it reaches up to about the height it was asked for.
    expect(rows[art.height - 2], `${high}`).toBeGreaterThan(0)
    expect(rows.slice(0, 6 + Math.round(high * 0.06)).some(count => count > 0), `${high}`).toBe(true)
    // Nothing is cut off at either side.
    const sides = Array.from({ length: art.height }, (_, y) => [art.data[y * art.width], art.data[(y + 1) * art.width - 1]]).flat()
    expect(sides.filter(tone => tone !== CLEAR).length, `${high}`).toBeLessThan(art.height * 0.34)
  }
})

it('is mistaken for no other', () => {
  // Two towers that are four pixels wide have little left to differ in.
  for (const [high, most] of [[14, 0.95], [40, 0.86]]) for (const [nth, one] of KINDS.entries()) for (const other of KINDS.slice(nth + 1)) expect(same(famous(one, high), famous(other, high)), `${one} and ${other}, ${high}`).toBeLessThan(most)
})

it('is what one sees of its city, and leaves houses around it', () => {
  for (const [id, kind] of Object.entries(FAMOUS) as [string, Famous][]) {
    const size = citySize({ people: cities.get(id)!.people, city: 0 } as Parameters<typeof citySize>[0])
    const [with_, without] = [cityscape(3, size, { ...PLAIN, famous: kind }), cityscape(3, size, PLAIN)]
    expect([with_.width, with_.height]).toEqual([without.width, without.height])
    expect([...with_.data], id).not.toEqual([...without.data])
    if (size > 1) expect(rowsOf(with_)[with_.height - 4], id).toBeGreaterThan(with_.width * 0.5)
  }
})
