import { describe, expect, it } from 'vitest'
import { layouts, planAt, walkableFrom } from '../../../tests/fixtures/town'
import { leftOf, type Grand } from './grand'
import { TILE, canStand, layTown } from './town'

/** From a needle to a bridge, each in the sizes it can be drawn in. */
const SHAPES = [0.3, 0.6, 1, 1.5, 2, 2.6].map(wide => [1, 0.9, 0.8, 0.7, 0.6].map((share): Grand => { const high = Math.min(150, 176 / wide) * share; return { wide: Math.ceil(high * wide / TILE), high: Math.ceil(high / TILE), share } }))
const seeds = Array.from({ length: 24 }, (_, index) => index * 2477 + 3)

describe.each(layouts)('the building that everybody knows, in a village laid out as %s', (_, layout) => {
  it('finds room, hides nobody’s house, and can be walked up to', () => {
    for (const seed of seeds) for (const grand of SHAPES) {
      const map = layTown({ ...planAt(layout, seed, 2), grand }), at = map.grand!
      expect(at, `seed ${seed}, ${grand[0].wide} wide`).toBeDefined()
      const open = walkableFrom(map)
      expect(open(at), `seed ${seed}, ${at.wide} wide`).toBe(true)
      for (const { slotId, stop } of map.plots) expect(open(stop), `${slotId}, seed ${seed}`).toBe(true)
      const [left, right] = [leftOf(at), leftOf(at) + at.wide - 1]
      for (let x = left; x <= right; x += 1) expect(canStand(map, x, at.y - 1), `${x}, seed ${seed}`).toBe(false)
      for (const { slotId, door } of map.plots) expect(door.x >= left - 1 && door.x <= right + 1 && door.y <= at.y && door.y >= at.y - at.high, `${slotId} is behind it, seed ${seed}`).toBe(false)
    }
  })

  it('has no tree standing before it', () => {
    for (const seed of seeds) {
      const map = layTown({ ...planAt(layout, seed, 1), grand: SHAPES[1] }), at = map.grand!
      expect(map.props.filter(({ kind, x, y }) => kind === 'tree' && Math.abs(x / TILE - at.x) < at.wide / 2 && y / TILE > at.y && y / TILE < at.y + 3), `seed ${seed}`).toEqual([])
    }
  })

  it('stays where it is while the city is built', () => {
    for (const seed of seeds.slice(0, 8)) {
      const [first, ...later] = [0, 1, 2, 3].map(tier => layTown({ ...planAt(layout, seed, tier), grand: SHAPES[2] }))
      for (const map of later) {
        expect(map.grand).toEqual(first.grand)
        expect(map.props.filter(({ slotId }) => slotId === null)).toEqual(first.props.filter(({ slotId }) => slotId === null))
      }
    }
  })
})

it('is left out where nobody knows the city by any', () => {
  expect(layTown(planAt(layouts[0][1], 3, 1)).grand).toBeUndefined()
})
