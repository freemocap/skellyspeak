import { describe, expect, it } from 'vitest'
import { LETTERS } from './letters'
import { CLEAR } from './palette'
import type { Sprite } from './pixels'
import { litter, thicket } from './thorns'

describe('the letters in Babel brambles', () => {
  it('are from many scripts, and none of them is Hebrew', () => {
    expect(new Set(LETTERS.map(({ script }) => script)).size).toBeGreaterThanOrEqual(12)
    for (const { sign, script } of LETTERS) {
      expect(sign, script).toMatch(/\p{L}/u)
      expect(sign, script).not.toMatch(/\p{Script=Hebrew}/u)
    }
  })

  it('are drawn in whole rows, small and large', () => {
    for (const { sign, small, large } of LETTERS) for (const rows of [small, large]) {
      expect(new Set(rows.map(row => row.length)).size, sign).toBe(1)
      expect(rows.join(''), sign).toMatch(/^[.#]+$/)
      expect(rows.join(''), sign).toContain('#')
    }
    for (const { sign, small, large } of LETTERS) expect(large.length, sign).toBeGreaterThan(small.length)
  })

  it('lie about in every bramble, several of them, in several colors, and never only one', () => {
    const colors = (art: Sprite) => new Set(art.data.filter(tone => tone !== CLEAR)).size
    for (const kind of ['low', 'high'] as const) for (let variant = 0; variant < 9; variant += 1) {
      const { glow } = thicket(kind, variant)
      // What glows at night are the letters alone. Parts of them that do not touch are parts of different letters.
      expect(colors(glow!), `${kind} ${variant}`).toBeGreaterThan(2)
      expect(spread(glow!), `${kind} ${variant}`).toBeGreaterThan(0.35)
    }
  })

  it('fall any way up', () => {
    const shapes = new Set(Array.from({ length: 60 }, (_, seed) => { const { width, data } = litter(seed); return `${width}:${data.map(tone => Number(tone !== CLEAR)).join('')}` }))
    expect(shapes.size).toBeGreaterThan(40)
  })
})

/** How much of its picture lies between the first and the last thing on it, from side to side. */
function spread(art: Sprite): number {
  const columns = [...art.data.keys()].filter(n => art.data[n] !== CLEAR).map(n => n % art.width)
  return (Math.max(...columns) - Math.min(...columns)) / art.width
}
