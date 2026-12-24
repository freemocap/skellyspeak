import { describe, expect, it } from 'vitest'
import { CLEAR } from '../art/palette'
import { cloudShade, daylight, lampPool } from './light'

describe('village light', () => {
  it('leaves the scene untouched at noon and cools it at night', () => {
    expect(daylight(60)).toEqual([255, 255, 255])
    const [r, g, b] = daylight(-40)
    expect(b).toBeGreaterThan(r)
    expect(Math.min(r, g, b)).toBeGreaterThan(80)
  })

  it('warms towards sunset and never jumps', () => {
    const [r, , b] = daylight(2)
    expect(r).toBeGreaterThan(b)
    for (let height = -20; height < 20; height += 0.25) {
      const here = daylight(height)
      const next = daylight(height + 0.25)
      here.forEach((channel, index) => expect(Math.abs(channel - next[index]), `at ${height}`).toBeLessThan(12))
    }
  })

  it('throws lamplight that is brightest in the middle and gone at the edge', () => {
    const pool = lampPool(40)
    const strength = (x: number, y: number) => pool.data[y * pool.width + x] >>> 24
    const middle = pool.height >> 1
    expect(strength(0, 0)).toBe(0)
    expect(strength(6, middle)).toBeLessThan(strength(24, middle))
    expect(strength(24, middle)).toBeLessThan(strength(40, middle))
  })

  it('shades part of the ground, not all of it', () => {
    const tile = cloudShade(64, (x, y) => 0.5 + Math.sin(x / 9) * Math.cos(y / 9) * 0.3)
    const shaded = tile.data.filter(tone => tone !== CLEAR).length / tile.data.length
    expect(shaded).toBeGreaterThan(0.05)
    expect(shaded).toBeLessThan(0.7)
  })
})
