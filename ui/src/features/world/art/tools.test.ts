import { describe, expect, it } from 'vitest'
import { long, minus, type Spot } from './solid'
import { BONES, planted } from './tools'

/** Where his right foot stands, 0.8 meters under the middle of his chest, and which way it points. */
const FOOT: Spot = [-0.165, BONES.ankle - 0.8, 0.05]
const [TOE, AHEAD]: Spot[] = [[-0.42, 0, 0.9], [-0.62, 0.05, 1]]
const lengths = ({ hip, knee, ankle }: ReturnType<typeof planted>) => [long(minus(hip, knee)), long(minus(knee, ankle))]
const bend = ({ hip, knee, ankle }: ReturnType<typeof planted>) => {
  const [a, b] = [minus(hip, knee), minus(ankle, knee)]
  return 180 - Math.acos((a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / long(a) / long(b)) * 180 / Math.PI
}

describe('a leg that stands on the floor', () => {
  it('stays where it is while the rest of him goes down, with bones as long as before', () => {
    let last = 0
    for (let down = 0; down < 0.12; down += 0.01) {
      const leg = planted([-0.058, -0.32 - down, 0], FOOT, AHEAD, TOE)
      expect(long(minus(leg.ankle, FOOT))).toBeLessThan(1e-9)
      expect(leg.heel).toBe(0)
      expect(lengths(leg)[0]).toBeCloseTo(BONES.thigh, 3); expect(lengths(leg)[1]).toBeCloseTo(BONES.shin, 3)
      // The farther down he is, the more it is bent, and his knee goes ahead.
      expect(bend(leg)).toBeGreaterThan(last)
      expect(leg.knee[2]).toBeGreaterThan(Math.max(leg.hip[2], leg.ankle[2]))
      last = bend(leg)
    }
  })

  it('comes up on the tip of its boot when his hip is too far away for all of the sole', () => {
    const leg = planted([0.09, -0.27, -0.05], FOOT, AHEAD, TOE)
    expect(leg.heel).toBeGreaterThan(0)
    expect(leg.ankle[1]).toBeGreaterThan(FOOT[1])
    expect(lengths(leg)[0]).toBeCloseTo(BONES.thigh, 3); expect(lengths(leg)[1]).toBeCloseTo(BONES.shin, 3)
  })
})
