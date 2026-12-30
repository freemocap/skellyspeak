import { describe, expect, it } from 'vitest'
import { RATE, above, power } from '../../../../tests/fixtures/waves'
import { SLAPS, slap } from './effects'

const slaps = Array.from({ length: SLAPS }, (_, take) => slap(RATE, take))

describe('a fist on leather', () => {
  it('cracks, and is never a burst of static', () => {
    for (const one of slaps) {
      expect(power(above(one, 700)) / power(one)).toBeGreaterThan(0.05)
      expect(power(above(one, 3000)) / power(one)).toBeLessThan(0.08)
      expect(power(above(one, 7000)) / power(one)).toBeLessThan(0.004)
    }
  })

  it('is over before the next one lands', () => {
    for (const one of slaps) expect(power(one.subarray(Math.floor(0.09 * RATE))) / power(one)).toBeLessThan(0.02)
  })

  it('begins and ends in silence', () => {
    for (const one of slaps) {
      const most = Math.max(...one.map(Math.abs))
      expect(most).toBeLessThanOrEqual(1)
      expect(Math.abs(one[0])).toBeLessThan(most / 50)
      expect(Math.abs(one[one.length - 1])).toBeLessThan(most / 50)
    }
  })

  it('is a little different every time, and the same one whenever it is made again', () => {
    expect(slaps[0]).not.toEqual(slaps[1])
    expect(slap(RATE, 0)).toEqual(slaps[0])
  })
})
