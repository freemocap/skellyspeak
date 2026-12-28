import { expect, it } from 'vitest'
import { coming, glide, wheelTurn } from './motion'

it('glides to where somebody wants to be: softly off, never past it, and on from there', () => {
  const [from, to] = [1, 1.5]
  let [s, pace, before] = [from, 0, from]
  const steps: number[] = []
  for (let n = 0; n < 90; n += 1) { ({ s, pace } = glide(s, to, pace, 1 / 60)); steps.push(Math.log(s / before)); before = s }
  expect(s).toBe(to)
  // The first picture hardly moves, and it is there in about half a second.
  expect(steps[0]).toBeLessThan(Math.max(...steps) * 0.5)
  expect(steps.slice(0, 30).reduce((sum, step) => sum + step, 0) / Math.log(1.5)).toBeGreaterThan(0.9)
  for (const step of steps) expect(step).toBeGreaterThanOrEqual(0)
  // However long a picture takes, it gets to the same place.
  const slow = glide(from, to, 0, 0.1), fast = Array.from({ length: 10 }).reduce<{ s: number; pace: number }>(now => glide(now.s, to, now.pace, 0.01), { s: from, pace: 0 })
  expect(slow.s).toBeCloseTo(fast.s, 9)
})

it('takes a notch of the wheel for a small step, and never jumps', () => {
  const notch = Math.exp(wheelTurn(-120, false))
  expect(notch).toBeGreaterThan(1.3)
  expect(notch).toBeLessThan(1.6)
  expect(wheelTurn(120, false)).toBeCloseTo(-Math.log(notch), 9)
  expect(wheelTurn(-5000, false)).toBeLessThan(1)
  expect(wheelTurn(-8, true)).toBeGreaterThan(wheelTurn(-8, false))
})

it('lets things come little by little', () => {
  expect([1, 2, 3, 4, 5].map(value => coming(value, 2, 4))).toEqual([0, 0, 0.5, 1, 1])
})
