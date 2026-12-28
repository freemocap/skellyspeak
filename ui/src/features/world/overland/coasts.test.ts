import { describe, expect, it } from 'vitest'
import { lasting, stretchesOf, type Stretch } from './coasts'

/** What lies along a way, written down as so many kilometers of land and of water, one after the other. */
const over = (list: readonly Stretch[]) => list.map(({ from, to, wet }) => `${wet ? 'water' : 'land'} ${Math.round(to - from)}`).join(', ')
const along = (...parts: readonly (readonly [number, boolean])[]): Stretch[] => {
  let from = 0
  return parts.map(([long, wet]) => { const to = from + long, one = { from, to, wet }; from = to; return one })
}

describe('land and water along a way', () => {
  it('is found where it changes, to a fraction of a step', () => {
    const found = stretchesOf(1000, 30, km => km > 412 && km < 777)
    expect(found.map(({ wet }) => wet)).toEqual([false, true, false])
    expect(found[1].from).toBeGreaterThan(410)
    expect(found[1].from).toBeLessThan(414)
    expect(found[1].to).toBeGreaterThan(775)
    expect(found[1].to).toBeLessThan(779)
    // One follows the other without a gap, from the beginning to the end.
    expect(found[0].from).toBe(0)
    expect(found[0].to).toBe(found[1].from)
    expect(found[2].to).toBe(1000)
  })

  it('is one stretch where it does not change, and where there is no way at all', () => {
    expect(over(stretchesOf(500, 30, () => true))).toBe('water 500')
    expect(over(stretchesOf(0, 30, () => false))).toBe('land 0')
  })
})

describe('what he changes for', () => {
  it('is a sea and a continent, but no bay, no river and no island of a few pixels', () => {
    expect(over(lasting(along([900, false], [40, true], [600, false], [3000, true], [60, false], [2000, true], [500, false]), 200))).toBe('land 1540, water 5060, land 500')
  })

  it('is nothing at all among many small islands: he stays in the boat', () => {
    const islands = Array.from({ length: 14 }, (_, nth) => [nth % 2 ? 60 : 110, nth % 2 === 0] as const)
    expect(over(lasting(along([800, true], ...islands.slice(1), [800, true]), 200))).toMatch(/^water \d+$/)
  })

  it('leaves out a short beginning and a short end as well', () => {
    expect(over(lasting(along([30, false], [4000, true], [50, false]), 200))).toBe('water 4080')
  })

  it('is what most of a short way goes over', () => {
    expect(over(lasting(along([20, false], [90, true]), 200))).toBe('water 110')
    expect(over(lasting(along([90, false], [20, true]), 200))).toBe('land 110')
  })

  it('is only the longest of many: he does not hop in and out all the way', () => {
    const list = lasting(along(...Array.from({ length: 21 }, (_, nth) => [300 + (nth * 37) % 100, nth % 2 === 1] as const)), 200)
    expect(list.length).toBeLessThanOrEqual(7)
    expect(list.length).toBeGreaterThan(3)
    for (let nth = 1; nth < list.length; nth += 1) { expect(list[nth].wet).not.toBe(list[nth - 1].wet); expect(list[nth].from).toBe(list[nth - 1].to) }
  })

  it('changes nothing where every stretch is long enough', () => {
    const list = along([300, false], [250, true], [900, false])
    expect(lasting(list, 200)).toEqual(list)
  })
})
