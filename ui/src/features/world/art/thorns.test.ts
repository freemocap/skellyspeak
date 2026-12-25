import { describe, expect, it } from 'vitest'
import { CLEAR, RAMPS, color } from './palette'
import { HUSHED, climbers, creeper, hush, hushed, muddle, thicket } from './thorns'
import { sprite, rect, type Sprite } from './pixels'

const solid = (art: Sprite) => art.data.reduce((count, tone) => count + Number(tone !== CLEAR), 0)
const uses = (art: Sprite, tones: readonly number[]) => art.data.some(tone => tones.includes(tone))

describe('brambles', () => {
  it('keep their shape and their foot when they come into flower', () => {
    for (const kind of ['low', 'high'] as const) for (let variant = 0; variant < 9; variant += 1) {
      const [bare, open] = [thicket(kind, variant), thicket(kind, variant, RAMPS.pink)]
      expect([open.art.width, open.art.height, open.anchor]).toEqual([bare.art.width, bare.art.height, bare.anchor])
      expect(uses(open.art, [RAMPS.pink[4]])).toBe(true)
      expect(uses(open.art, [RAMPS.bramble[2]])).toBe(false)
      expect(uses(bare.art, [RAMPS.bramble[2]])).toBe(true)
    }
  })

  it('stay low where something has to be seen over them', () => {
    const tallest = (kind: 'low' | 'high') => Math.max(...Array.from({ length: 9 }, (_, variant) => thicket(kind, variant).art.height))
    expect(tallest('low')).toBeLessThan(50)
    expect(tallest('high')).toBeGreaterThan(70)
  })

  it('are drawn the same every time, and fill what they are drawn on', () => {
    expect(thicket('high', 4).art.data).toEqual(thicket('high', 4).art.data)
    for (const { art } of [thicket('high', 4), thicket('low', 4), creeper(2)]) expect(solid(art)).toBeGreaterThan(art.width * 2)
  })

  it('climb a house without growing past its picture', () => {
    const house = sprite(60, 50)
    rect(house, 10, 10, 40, 38, RAMPS.ochre[3])
    const grown = climbers(house, 3)
    expect([grown.width, grown.height]).toEqual([60, 50])
    expect(solid(grown)).toBeGreaterThan(60)
  })
})

describe('what is under them', () => {
  it('loses its color but keeps its light and dark', () => {
    const [red, pale] = [color('d95a50'), color('fffbf0')]
    expect(hush(red, 0)).toBe(red)
    const spread = (tone: number) => { const parts = [tone & 255, (tone >>> 8) & 255, (tone >>> 16) & 255]; return Math.max(...parts) - Math.min(...parts) }
    expect(spread(hush(red, HUSHED))).toBeLessThan(spread(red) / 2)
    expect(hush(pale, HUSHED) & 255).toBeGreaterThan(hush(red, HUSHED) & 255)
    expect(hush(CLEAR, 1)).toBe(CLEAR)
  })

  it('is left as it was by drawing it pale', () => {
    const art = sprite(4, 4)
    rect(art, 0, 0, 4, 4, RAMPS.red[3])
    const before = art.data.slice()
    expect(hushed(art).data).not.toEqual(before)
    expect(art.data).toEqual(before)
  })

  it('speaks in letters that differ from one person to the next', () => {
    expect(solid(muddle(1))).toBeGreaterThan(20)
    expect(new Set([1, 2, 3, 4].map(seed => muddle(seed).data.join())).size).toBeGreaterThan(2)
  })
})
