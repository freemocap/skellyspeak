import { describe, expect, it } from 'vitest'
import { KINDS, kmTo, landAt, lieOf, ragAt, turned, v3 } from './land'

describe('land model', () => {
  it('wraps longitudes cleanly into [-180, 180)', () => {
    expect(turned(0)).toBe(0)
    expect(turned(180)).toBe(-180)
    expect(turned(-180)).toBe(-180)
    expect(turned(181)).toBeCloseTo(-179, 9)
    expect(turned(-181)).toBeCloseTo(179, 9)
    expect(turned(540)).toBe(-180)
    expect(turned(-540)).toBe(-180)
  })

  it('computes great-circle distances on a 6,371 km sphere', () => {
    expect(kmTo({ lat: 0, lon: 0 }, { lat: 0, lon: 0 })).toBe(0)
    // Quarter meridian: pi/2 * 6371 ~= 10007.54 km
    expect(kmTo({ lat: 0, lon: 0 }, { lat: 90, lon: 0 })).toBeCloseTo(Math.PI / 2 * 6371, 2)
    // Across the date line: 2 degrees on the equator ~= 222.39 km
    expect(kmTo({ lat: 0, lon: 179 }, { lat: 0, lon: -179 })).toBeCloseTo(2 * Math.PI / 180 * 6371, 1)
  })

  it('produces unit vectors on the sphere', () => {
    for (const [lat, lon] of [[0, 0], [14.84, -89.14], [-45, 179.5], [89, -120]]) {
      const [x, y, z] = v3(lat, lon)
      expect(Math.hypot(x, y, z)).toBeCloseTo(1, 10)
    }
  })

  it('distinguishes representative land and sea points', () => {
    expect(landAt(14.84, -89.14)).toBe(true) // Copan
    expect(landAt(40.41, -1.44)).toBe(true) // Albarracin
    expect(landAt(0, -140)).toBe(false) // Mid-Pacific
    expect(landAt(25, -45)).toBe(false) // Mid-Atlantic
  })

  it('returns valid climates, bounded elevations, and continuous ragged offsets', () => {
    for (const [lat, lon] of [[14.84, -89.14], [25, 15], [75, -40], [36.32, 74.67]]) {
      const lie = lieOf(lat, lon)
      expect(lie.kind).toBeGreaterThanOrEqual(0)
      expect(lie.kind).toBeLessThan(KINDS.length)
      expect(lie.high).toBeGreaterThanOrEqual(0)
      expect(lie.high).toBeLessThanOrEqual(1)
    }
    // Date-line continuity for ragAt
    expect(Math.abs(ragAt(10, 179.999) - ragAt(10, -179.999))).toBeLessThan(0.1)
  })
})
