import { describe, expect, it } from 'vitest'
import { kmTo, ragAt, turned, v3 } from './land'

describe('distances on the Earth', () => {
  it('go the shorter way around it', () => {
    expect(kmTo({ lat: 0, lon: 0 }, { lat: 0, lon: 1 })).toBeCloseTo(111.2, 1)
    // From Suva to Apia one crosses the line where a day begins.
    expect(kmTo({ lat: -18.14, lon: 178.44 }, { lat: -13.83, lon: -171.77 })).toBeLessThan(1200)
    expect([turned(181), turned(-181), turned(540), turned(12)]).toEqual([-179, 179, -180, 12])
  })

  it('are the same on every map, also across that line', () => {
    expect(v3(90, 20)[1]).toBeCloseTo(1)
    expect(ragAt(47.3, 12.7)).toBe(ragAt(47.3, 12.7))
    expect(Math.abs(ragAt(10, 179.999) - ragAt(10, -179.999))).toBeLessThan(0.1)
  })
})
