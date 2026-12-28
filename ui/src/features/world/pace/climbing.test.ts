import { expect, it } from 'vitest'
import { footing, newStones, sizeOf, stairs, type StairsPlan } from '../art/stairs'
import { at } from '../art/pixels'
import { climbing, standingOn } from './climbing'

const plan = (step: number, laid = 0, now = step): StairsPlan => ({ count: 5, step, laid, enough: 3, now })
/** Every moment of a change, sixty for each second. */
function film(before: StairsPlan, after: StairsPlan) {
  const pose = climbing(before, after), shots = []
  for (let ms = 0; ms < 10_000; ms += 1000 / 60) { const shot = pose(ms); if (!shot) return shots; shots.push(shot) }
  throw new Error('It never ends.')
}

it('lets a stone fall where it will lie', () => {
  const shots = film(plan(1, 1 / 3), plan(1, 2 / 3))
  const above = shots.map(({ falling }) => falling!.above)
  expect(above).toEqual([...above].sort((one, other) => other - one))
  expect(above[0]).toBeGreaterThan(20)
  expect(above.at(-1)).toBeLessThan(4)
  // The new row lies on the first one, over the whole width of the step.
  const { left, top, width, height } = newStones(plan(1, 1 / 3), plan(1, 2 / 3))
  const art = stairs(plan(1, 2 / 3))
  expect(at(art, left + width / 2, top + 3)).not.toBe(0)
  expect(top + height).toBeLessThanOrEqual(sizeOf(5).height)
})

it('hops up onto a new step, and down from one that goes', () => {
  const up = film(plan(1, 2 / 3), plan(2)), hops = up.filter(({ falling }) => !falling)
  expect(hops.every(({ flip }) => !flip)).toBe(true)
  // The step stands before he is on it, and he is higher on his way than at both ends of it.
  expect(hops[0].plan).toMatchObject({ step: 2, now: 1 })
  expect(Math.min(...hops.map(({ y }) => y))).toBeLessThan(footing(2, 5).y)
  expect(hops.at(-1)!.x).toBeCloseTo(footing(2, 5).x, 0)
  const down = film(plan(2, 1 / 3), plan(1))
  expect(down.every(({ falling, flip }) => falling === null && flip)).toBe(true)
  // The step goes after him.
  expect(down.every(({ plan }) => plan.step === 2)).toBe(true)
})

it('goes one step after the other, and is still where nothing has changed', () => {
  const ways = [film(plan(0), plan(3)).length, film(plan(0), plan(1)).length]
  expect(ways[0]).toBeGreaterThan(2 * ways[1])
  expect(climbing(plan(2, 1 / 3), plan(2, 1 / 3))(0)).toBeNull()
  expect(standingOn(plan(2, 0, 1))).toMatchObject({ ...footing(1, 5), facing: 'down', falling: null })
})
