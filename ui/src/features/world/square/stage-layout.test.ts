import { describe, expect, it } from 'vitest'
import { BODY, layOut } from './stage-layout'

const SIZES = {
  desk: { wide: 1280, high: 640, ratio: 1 }, 'desk at 150 %': { wide: 1280, high: 640, ratio: 1.5 }, wide: { wide: 1920, high: 950, ratio: 1 }, small: { wide: 700, high: 480, ratio: 1 },
  'phone upright': { wide: 412, high: 600, ratio: 2.625 }, 'narrow phone': { wide: 360, high: 520, ratio: 3 }, 'phone on its side': { wide: 850, high: 250, ratio: 2.625 },
} as const
const CROWDS = [4, 5, 6, 7, 8, 9, 10, 11, 12]
/** What a finger needs, in pixels of the page. */
const FINGER = 44
/** So much of a shoulder may be behind the one beside it. */
const SHOULDER = 6

describe.each(Object.entries(SIZES))('the square, %s', (_, size) => {
  it.each(CROWDS)('has a place for each of %i people, all of them in the picture and none behind another', many => {
    const { width, height, unit, places, edges, riser, front, ground } = layOut(size, many, true)
    expect(places).toHaveLength(many)
    const people = [...places.map(({ x, row }) => ({ x, foot: edges[row] })), { x: front.x, foot: front.foot }]
    for (const { x, foot } of people) {
      expect(x - BODY / 2, 'at the left').toBeGreaterThanOrEqual(-2); expect(x + BODY / 2, 'at the right').toBeLessThanOrEqual(width + 2)
      expect(foot - BODY, 'above').toBeGreaterThanOrEqual(0); expect(foot, 'below').toBeLessThanOrEqual(height)
    }
    people.forEach((one, nth) => {
      for (const other of people.slice(nth + 1)) {
        const [across, down] = [BODY - Math.abs(one.x - other.x), BODY - Math.abs(one.foot - other.foot)]
        // Whoever is in front stands a little lower than the first row, so they are beside it and not under it.
        if (down > 0) expect(across, JSON.stringify([one, other])).toBeLessThanOrEqual(SHOULDER)
      }
    })
    for (const [row, edge] of edges.entries()) expect((edges[row + 1] ?? height) - edge).toBeGreaterThanOrEqual(riser)
    expect(ground).toBeLessThan(edges[0])
    // Everybody is large enough for a finger, and what can be pressed of them does not lie over anybody else.
    const wide = Math.min(BODY, ...places.flatMap(({ x, row }) => places.filter(other => other.row === row && other.x > x).map(other => other.x - x)))
    expect(wide * unit.x).toBeGreaterThanOrEqual(FINGER); expect(BODY * unit.y).toBeGreaterThanOrEqual(FINGER)
  })

  it('has everybody as large as they can be, in whole pixels of the screen, and larger the fewer there are', () => {
    const scales = CROWDS.map(many => size.wide * size.ratio / layOut(size, many, true).width)
    for (const scale of scales) expect(Math.abs(scale - Math.round(scale)), `${scale}`).toBeLessThan(0.06)
    expect(scales).toEqual([...scales].sort((one, other) => other - one))
    expect(scales[0]).toBeGreaterThanOrEqual(scales[scales.length - 1])
  })
})

describe('whoever is looking for somebody', () => {
  it('stands at the left where it is wide, and below the crowd where it is high', () => {
    const [desk, phone] = [layOut(SIZES.desk, 12, true), layOut(SIZES['phone upright'], 12, true)]
    expect(desk.edges).toHaveLength(2); expect(phone.edges.length).toBeGreaterThanOrEqual(3)
    expect(Math.min(...desk.places.map(({ x }) => x)) - desk.front.x).toBeGreaterThan(BODY / 2)
    expect(phone.front.foot - phone.edges[phone.edges.length - 1]).toBeGreaterThanOrEqual(BODY)
  })

  it('takes no room while nobody is looked for', () => {
    const [with_, without] = [true, false].map(front => layOut(SIZES.desk, 6, front))
    expect(without.apart).toBeGreaterThan(with_.apart)
  })
})

describe('somebody who stands there already', () => {
  const rows = ({ places }: ReturnType<typeof layOut>) => places.map(({ row }) => row)
  it('stays in their row where there is a little more or less room, as when a line can be read under the picture', () => {
    for (const many of CROWDS) for (const high of [480, 520, 560, 600]) {
      let now = layOut({ wide: 412, high, ratio: 2 }, many, true)
      const before = rows(now)
      for (const more of [12, 25, 40, 25, 0, -15, -30, 0]) {
        now = layOut({ wide: 412, high: high + more, ratio: 2 }, many, true, now)
        expect(rows(now), `${many} at ${high} and ${more}`).toEqual(before)
      }
    }
  })
  it('goes elsewhere where they would be far too small, as when somebody turns their phone', () => {
    const upright = layOut(SIZES['phone upright'], 9, true), turned = layOut(SIZES['phone on its side'], 9, true, upright)
    expect(turned).toEqual(layOut(SIZES['phone on its side'], 9, true))
  })
})

it('still knows where everybody is in a picture that is far too small', () => {
  const { places, width } = layOut({ wide: 90, high: 40, ratio: 1 }, 12, true)
  expect(places).toHaveLength(12)
  expect(width).toBeGreaterThan(0)
})
