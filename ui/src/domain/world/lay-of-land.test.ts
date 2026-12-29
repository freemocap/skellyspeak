import { describe, expect, it } from 'vitest'
import { layouts, planAt, walkableFrom } from '../../../tests/fixtures/town'
import { rearranged } from './lay-of-land'
import { TOWN_SETTINGS, layTown } from './town'

const SEEDS = Array.from({ length: 12 }, (_, nth) => nth * 3301 + 7)
const VARIANTS = [0, 1, 2, 3, 4, 5, 6, 7]

describe.each(TOWN_SETTINGS)('the land of a village that is a %s', setting => {
  it('lies around the houses, whichever way they stand: nobody builds in a river or on a slope', () => {
    for (const seed of SEEDS) for (const variant of VARIANTS) {
      const map = layTown({ ...planAt(layouts[seed % layouts.length][1], seed, 3), setting, variant })
      for (const { slotId, door } of map.plots) expect(['water', 'cliff'], `${slotId}, seed ${seed}, variant ${variant}`).not.toContain(map.ground[(door.y - 1) * map.width + door.x])
      const open = walkableFrom(map)
      for (const { slotId, stop } of map.plots) expect(open(stop), `${slotId}, seed ${seed}, variant ${variant}`).toBe(true)
    }
  })
})

describe('another village on the same land', () => {
  const [, harbor] = layouts.find(([, { setting }]) => setting === 'harbor')!
  const slots = planAt(harbor, 5, 1).slots

  it('has other people in the same houses, and as many of each', () => {
    const whose = (variant: number) => rearranged(slots, variant).map(({ slotId, x, y }) => `${slotId} ${x},${y}`).join(' ')
    expect(new Set([0, 2, 4, 6].map(whose)).size).toBeGreaterThan(1)
    for (const variant of VARIANTS) {
      const there = rearranged(slots, variant)
      expect(there.map(({ slotId }) => slotId)).toEqual(slots.map(({ slotId }) => slotId))
      expect(there.map(({ x, y }) => `${x},${y}`).sort()).toEqual(slots.map(({ x, y }) => `${x},${y}`).sort())
    }
  })

  it('has its square where that was', () => {
    const square = slots.find(({ archetypeId }) => archetypeId === 'plaza')!
    for (const variant of VARIANTS) expect(rearranged(slots, variant).find(({ archetypeId }) => archetypeId === 'plaza')).toMatchObject({ x: square.x, y: square.y })
  })

  it('looks different from the first', () => {
    const [first, other] = [0, 1].map(variant => layTown({ ...planAt(harbor, 5, 1), variant }))
    expect(other.ground).not.toEqual(first.ground)
  })
})
