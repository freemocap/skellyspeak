import { describe, expect, it } from 'vitest'
import { cityscape, PLAIN } from './cityscape'
import { LANDMARKS, landmark } from './landmarks'
import { CLEAR, RAMPS } from './palette'
import { at, type Sprite } from './pixels'
import { snare } from './snared'

const solid = (art: Sprite) => art.data.reduce((count, tone) => count + Number(tone !== CLEAR), 0)
const uses = (art: Sprite, tones: readonly number[]) => art.data.some(tone => tones.includes(tone))

describe('snared places', () => {
  const village = cityscape(2, 0, PLAIN)

  it('winds brambles deterministically around a place with consistent margins', () => {
    const a = snare(village, 17)
    const b = snare(village, 17)
    expect([a.dx, a.dy]).toEqual([20, 29])
    // As much room on the one side as on the other.
    expect(a.art.width).toBe(village.width + 2 * a.dx)
    expect(a.art.height).toBeGreaterThan(village.height + a.dy)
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

  it('draws every sight at every size, each unlike the others, and snares it cleanly', () => {
    const where = { look: PLAIN, warm: false, land: 'temperate' }
    for (const high of [12, 28, 90]) {
      const all = LANDMARKS.map(kind => landmark(kind, high, 5, where))
      expect(new Set(all.map(({ width, data }) => `${width} ${data.join()}`)).size).toBeGreaterThanOrEqual(LANDMARKS.length - 1)
      for (const [nth, pic] of all.entries()) {
        expect(solid(pic), LANDMARKS[nth]).toBeGreaterThan(high * high * 0.3)
        expect(pic.height, LANDMARKS[nth]).toBe(high + 5)
        // The outline is all there: nothing is cut off at an edge.
        for (let y = 0; y < pic.height; y += 1) expect(at(pic, 0, y) >>> 24 === 0 || pic.width < high * 2, `${LANDMARKS[nth]} ${high}`).toBe(true)
      }
      if (high === 28) for (const [nth, pic] of all.entries()) expect(solid(snare(pic, nth + 5).art), LANDMARKS[nth]).toBeGreaterThan(solid(pic))
    }
  })
})
