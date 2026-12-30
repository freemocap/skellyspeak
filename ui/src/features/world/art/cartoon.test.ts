import { describe, expect, it } from 'vitest'
import { PETAL, ROSY, WELLY, bloomOf, foldOf, glintOf, knobOf, leafOf, quarter, stoneOf, wellyOf } from './cartoon'
import { crownOf } from './king'
import { CLEAR, RAMPS } from './palette'
import { at, type Sprite } from './pixels'

const inked = ({ data }: Sprite) => data.reduce((sum, tone) => sum + Number(tone !== CLEAR), 0)

describe('what the small scenes are played with', () => {
  it('has a boot with earth in it, and with a toe where somebody can bite it', () => {
    const { art, x, y } = wellyOf()
    expect(at(art, x, y - WELLY.opening)).toBe(RAMPS.dirt[2])
    expect(at(art, x + WELLY.toe.x, y - WELLY.toe.up)).not.toBe(CLEAR)
    expect(at(art, x + WELLY.toe.x, y - WELLY.opening)).toBe(CLEAR)
    expect(art.width).toBeGreaterThan(WELLY.long + WELLY.half)
  })

  it('has a flower that gets larger from a bud until it is open, held by its middle at any size', () => {
    for (const r of [9, 14, 17]) {
      const steps = [0, 0.2, 0.4, 0.6, 0.8, 1].map(opens => bloomOf(ROSY, r, opens))
      const [bud, , , , , whole] = steps.map(({ art }) => inked(art))
      expect(bud).toBeGreaterThan(20); expect(whole).toBeGreaterThan(bud * 2)
      for (const { art, x, y } of steps) expect(at(art, Math.floor(x), Math.floor(y))).not.toBe(CLEAR)
      // Whoever is open shows its heart, and a bud does not.
      expect(steps[0].art.data.includes(ROSY.heart[4])).toBe(false); expect(steps[5].art.data.includes(ROSY.heart[4])).toBe(true)
    }
    expect(inked(knobOf(3).art)).toBeGreaterThan(10); expect(inked(leafOf(9).art)).toBeGreaterThan(12)
    for (const rows of PETAL) expect(new Set(rows.map(({ length }) => length)).size).toBe(1)
  })

  it('has a king without feet, a fold for his neck, and something that shines', () => {
    const { art, y } = stoneOf()
    expect(art.height - y).toBeLessThanOrEqual(3)
    expect(inked(art)).toBeGreaterThan(1500); expect(inked(foldOf())).toBeGreaterThan(100)
    expect(inked(glintOf(5))).toBeGreaterThan(inked(glintOf(2)))
  })

  it('turns a picture by quarters without losing any of it', () => {
    const crown = crownOf()
    expect([quarter(crown, 1).width, quarter(crown, 1).height]).toEqual([crown.height, crown.width])
    for (const turns of [1, 2, 3, -1]) expect(inked(quarter(crown, turns))).toBe(inked(crown))
    expect([...quarter(quarter(crown, 1), 3).data]).toEqual([...crown.data])
    expect([...quarter(quarter(quarter(quarter(crown, 1), 1), 1), 1).data]).toEqual([...crown.data])
  })
})
