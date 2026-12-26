import { describe, expect, it } from 'vitest'
import { hamlet } from '../globe/ornaments'
import { CLEAR, RAMPS } from './palette'
import type { Sprite } from './pixels'
import { SIGHTS, sight, twice } from './sights'
import { snare } from './snared'

const solid = (art: Sprite) => art.data.reduce((count, tone) => count + Number(tone !== CLEAR), 0)
const uses = (art: Sprite, tones: readonly number[]) => art.data.some(tone => tones.includes(tone))

describe('snared places', () => {
  const village = twice(hamlet('ochre', 'clay', 2, false))

  it('winds brambles deterministically around a place with consistent margins', () => {
    const a = snare(village, 17)
    const b = snare(village, 17)
    expect(a.art.width).toBe(village.width + 26)
    expect(a.art.height).toBe(village.height + 16)
    expect([a.dx, a.dy]).toEqual([13, 10])
    expect(a.art.data).toEqual(b.art.data)
    expect(solid(a.art)).toBeGreaterThan(solid(village) + 120)
    expect(uses(a.art, [RAMPS.bramble[3]])).toBe(true)
  })

  it('turns stems green and blossoms when letting go, shrinking as grown falls', () => {
    const bare = snare(village, 23)
    const fullBloom = snare(village, 23, { bloom: RAMPS.pink, grown: 1 })
    const halfBloom = snare(village, 23, { bloom: RAMPS.pink, grown: 0.55 })
    const almostGone = snare(village, 23, { bloom: RAMPS.pink, grown: 0.12 })

    expect([fullBloom.art.width, fullBloom.art.height]).toEqual([bare.art.width, bare.art.height])
    expect(uses(fullBloom.art, [RAMPS.pink[4]])).toBe(true)
    expect(uses(fullBloom.art, [RAMPS.oak[3]])).toBe(true)
    expect(uses(fullBloom.art, [RAMPS.bramble[3]])).toBe(false)

    expect(solid(fullBloom.art)).toBeGreaterThan(solid(halfBloom.art))
    expect(solid(halfBloom.art)).toBeGreaterThan(solid(almostGone.art))
    expect(solid(almostGone.art)).toBeGreaterThan(solid(village))
  })

  it('draws every sight sprite and snares it cleanly', () => {
    expect(SIGHTS).toHaveLength(16)
    for (const kind of SIGHTS) {
      const pic = sight(kind)
      expect(solid(pic), kind).toBeGreaterThan(60)
      const caught = snare(pic, kind.length + 5)
      expect(solid(caught.art), kind).toBeGreaterThan(solid(pic))
    }
  })
})
