import { describe, expect, it } from 'vitest'
import { carried, standsIn, type Size } from './frame'
import { needsAt } from './ring'
import { AT_THE_BAR } from './stage'

const PLACES = [['the bar', AT_THE_BAR], ['the bag', needsAt('bag')], ['the speed bag', needsAt('speed_bag')]] as const
/** Pictures as wide as a computer and a phone, at every height in CSS pixels that they get while somebody drags the panel under them. On a
 * phone each of their pixels is one of those while they are low, and then two. */
const WIDE = [
  ['a computer', { width: 1264, unit: 1, from: 130, to: 760 }], ['a phone, low', { width: 412, unit: 1, from: 130, to: 190 }],
  ['a phone', { width: 206, unit: 2, from: 256, to: 760 }],
] as const
const sizes = ({ width, unit, from, to }: { width: number; unit: number; from: number; to: number }) =>
  Array.from({ length: (to - from) / unit }, (_, nth): Size => ({ width, height: from / unit + nth, unit }))

describe.each(PLACES)('at %s', (_, needs) => {
  describe.each(WIDE)('on %s', (__, wide) => {
    it('he is large, and what he raises is in the picture', () => {
      for (const size of sizes(wide)) {
        const { scale, y } = standsIn(size, needs), share = scale / Math.min(size.height * needs.tall, size.width * needs.wide), high = size.height * size.unit
        expect(share).toBeGreaterThan(0.749)
        expect(share).toBeLessThan(needs.near + 1e-6)
        if (high < 220) expect(share).toBeCloseTo(needs.near, 6)
        for (const [pixels, meters] of needs.over) expect(y - meters * scale).toBeGreaterThan(pixels - 0.51)
      }
    })

    it('his shorts are in a low picture, and his boots in a high one', () => {
      for (const size of sizes(wide)) {
        const { scale, y } = standsIn(size, needs), high = size.height * size.unit
        expect((size.height - y) / scale).toBeGreaterThan(high < 380 ? 0.4 : needs.floor - 0.09)
      }
    })

    it('nothing jumps while the panel is dragged, and he never gets larger when it goes up', () => {
      const all = sizes(wide).map(size => standsIn(size, needs))
      for (let nth = 1; nth < all.length; nth += 1) {
        const [low, high] = [all[nth - 1], all[nth]]
        expect(high.scale).toBeGreaterThan(low.scale - 1e-6)
        expect(high.scale / low.scale).toBeLessThan(1.02)
        expect(Math.abs(high.y - low.y)).toBeLessThan(3)
      }
    })
  })
})

it('takes what flies along to where he stands now', () => {
  const [from, to] = [{ x: 100, y: 60, scale: 120 }, { x: 640, y: 135, scale: 270 }]
  expect(carried([{ x: 160, y: 0, age: 0.2 }], from, to)).toEqual([{ x: 640 + 0.5 * 270, y: 135 - 0.5 * 270, age: 0.2 }])
  expect(carried([], { x: 0, y: 0, scale: 0 }, to)).toEqual([])
})
