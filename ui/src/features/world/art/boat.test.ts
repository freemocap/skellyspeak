import { describe, expect, it } from 'vitest'
import { BOAT, STROKES, afloat, boat, boatside } from './boat'
import { CLEAR, RAMPS } from './palette'
import { type Facing } from './people'
import { at, type Sprite } from './pixels'

const FACINGS: Facing[] = ['side', 'down', 'up']
const strokes = (facing: Facing) => Array.from({ length: STROKES }, (_, stroke) => afloat(facing, stroke))
const inked = (art: Sprite) => art.data.reduce((sum, tone) => sum + Number(tone !== CLEAR), 0)
const same = (a: Sprite, b: Sprite) => a.data.every((tone, index) => tone === b.data[index])

describe.each(FACINGS)('the boat, facing %s', facing => {
  it('is whole, and lies on the water where he is', () => {
    for (const art of [boat(facing), ...strokes(facing)]) {
      expect([art.width, art.height]).toEqual([BOAT.width, BOAT.height])
      const edge = art.data.filter((tone, n) => tone !== CLEAR && (n % art.width === 0 || n % art.width === art.width - 1 || n < art.width || n >= art.width * (art.height - 1)))
      expect(edge, 'something is cut off').toHaveLength(0)
      expect(at(art, BOAT.anchorX, BOAT.anchorY - 1)).not.toBe(CLEAR)
    }
  })

  it('has him in it, rowing', () => {
    const [first, second, third, last] = strokes(facing)
    expect(inked(first)).toBeGreaterThan(inked(boat(facing)) + 100)
    expect(same(first, second) || same(second, third) || same(third, last) || same(last, first)).toBe(false)
    // His skull is there as a whole, and his legs are inside.
    for (const art of [first, second, third, last]) expect(art.data.includes(RAMPS.teal[4])).toBe(true)
  })

  it('has a side in front of him that belongs to it', () => {
    const [whole, part] = [boat(facing), boatside(facing)]
    expect(inked(part)).toBeGreaterThan(80)
    part.data.forEach((tone, n) => { if (tone !== CLEAR) expect(tone).toBe(whole.data[n]) })
  })
})
