import { describe, expect, it } from 'vitest'
import { RATE, above, power } from '../../../../tests/fixtures/waves'
import { GROUNDS, TAKES, footstep, type Ground } from './footsteps'

const takes = (ground: Ground) => Array.from({ length: TAKES }, (_, take) => footstep(RATE, ground, take))

describe.each(GROUNDS)('a step on %s', ground => {
  it('is dull, and never a burst of static', () => {
    for (const step of takes(ground)) {
      expect(power(above(step, 3000)) / power(step)).toBeLessThan(0.08)
      expect(power(above(step, 7000)) / power(step)).toBeLessThan(0.004)
    }
  })

  it('is over before the next one', () => {
    for (const step of takes(ground)) expect(power(step.subarray(Math.floor(0.12 * RATE))) / power(step)).toBeLessThan(0.02)
  })

  it('begins and ends in silence, and never breaks off', () => {
    for (const step of takes(ground)) {
      const most = Math.max(...step.map(Math.abs))
      expect(most).toBeLessThanOrEqual(1)
      expect(Math.abs(step[0])).toBeLessThan(most / 50)
      expect(Math.abs(step[step.length - 1])).toBeLessThan(most / 50)
    }
  })

  it('is a little different every time, and the same one whenever it is made again', () => {
    const [first, second] = takes(ground)
    expect(first).not.toEqual(second)
    expect(footstep(RATE, ground, 0)).toEqual(first)
  })
})

it('is as loud on one ground as on any other', () => {
  // Quiet as they are, hardly anything below 300 Hz is heard of them.
  const loud = GROUNDS.flatMap(ground => takes(ground).map(step => 10 * Math.log10(power(above(step, 300)))))
  expect(Math.max(...loud) - Math.min(...loud)).toBeLessThan(5)
})
