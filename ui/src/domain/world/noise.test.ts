import { describe, expect, it } from 'vitest'
import { fractal2, hash2, noise2, noise3, seedFrom, sequence } from './noise'

describe('repeatable randomness', () => {
  it('never changes its mind between versions, or every village would be replanted', () => {
    expect(seedFrom('village-1')).toBe(2480554785)
    expect(hash2(3, 4, 5)).toBeCloseTo(0.500246337149, 9)
    const next = sequence(42)
    expect([next(), next(), next()].map(value => Number(value.toFixed(6)))).toEqual([0.601104, 0.448291, 0.852466])
  })

  it('stays between 0 and 1 and spreads over the whole range', () => {
    const values = Array.from({ length: 4000 }, (_, index) => hash2(index % 64, index >> 6, 9))
    expect(Math.min(...values)).toBeGreaterThanOrEqual(0)
    expect(Math.max(...values)).toBeLessThan(1)
    expect(values.reduce((sum, value) => sum + value, 0) / values.length).toBeCloseTo(0.5, 1)
    for (let step = 0; step < 200; step += 1) for (const value of [noise2(step / 7, step / 3, 4), noise3(step / 7, step / 3, step / 5, 4), fractal2(step / 7, step / 3, 4)]) {
      expect(value).toBeGreaterThanOrEqual(0)
      expect(value).toBeLessThanOrEqual(1)
    }
  })

  it('is smooth, so hills have slopes rather than steps', () => {
    for (let step = 0; step < 400; step += 1) expect(Math.abs(noise2(step / 100, 0.3, 8) - noise2((step + 1) / 100, 0.3, 8))).toBeLessThan(0.02)
  })
})
