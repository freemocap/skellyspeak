// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { layOut } from '../../../../tests/fixtures/canvas'
import type { Bug } from './night'
import type { Seen } from './stage-bugs'
import { createSigns, type Signs } from './stage-signs'

/** Two pixels of the page to one of the picture, on a phone whose rows are 91 apart. */
const [UNIT, WIDTH, APART] = [2, 412, 45.5]
const beetle = (
  id: number, x: number, foot: number,
  { kind = 'walker', bow = 0, words = [1], at = 0.5 }: { kind?: Bug['kind']; bow?: number; words?: number[]; at?: number } = {}
): Seen => ({
  bug: { id, kind, lane: 1, words, at, state: 'comes', since: 0, dazed: 0 }, foot, bow, bows: kind === 'king' ? 0 : 5, meets: true,
  back: { x, y: foot - 26 + bow },
  face: { left: x - 30, right: x - 14, top: foot - 21 + bow, bottom: foot - 6 + bow },
  body: { left: x - 30, right: x + 19, top: foot - 26 + bow, bottom: foot + 2 },
})
const sign = (width: number, height: number) => layOut(document.createElement('div'), { width, height })
const at = (element: HTMLElement) => {
  const [, x, y] = /translate\((-?\d+)px, (-?\d+)px\)/.exec(element.style.transform)!
  return { x: Number(x), y: Number(y) }
}
/** So many pictures of the same beetles. What they are told to bow comes back. */
function place(signs: Signs, seen: readonly Seen[], pictures = 60): Map<number, number> {
  const bows = new Map<number, number>()
  const bowed = (one: Seen): Seen => {
    const bow = bows.get(one.bug.id) ?? 0
    return { ...one, bow, back: { x: one.back.x, y: one.back.y + bow }, face: { ...one.face, top: one.face.top + bow } }
  }
  for (let nth = 0; nth < pictures; nth += 1) signs.place(seen.map(bowed), UNIT, WIDTH, APART, 1 / 60, (id, much) => { bows.set(id, much) })
  return bows
}

describe('the sign of a beetle', () => {
  it('stands over its back, and leaves its face and the row above it alone', () => {
    const signs = createSigns(false), element = sign(90, 44)
    signs.tag(1, 1, element)
    expect(place(signs, [beetle(1, 120, 150)]).get(1)).toBe(0)
    const { x, y } = at(element)
    expect(x + 45).toBe(120 * UNIT)
    expect(y + 44).toBeLessThanOrEqual((150 - 21) * UNIT)
    expect(y).toBeGreaterThan((150 - APART) * UNIT - 12)
  })

  it('does not move when it grows, and has its beetle go down on its knees', () => {
    const signs = createSigns(false), element = sign(90, 44)
    signs.tag(1, 1, element); place(signs, [beetle(1, 120, 150)])
    const before = at(element)
    // What the browser would tell of it: nobody has to ask for that.
    layOut(element, { width: 90, height: 64 }); signs.tag(1, 1, null); signs.tag(1, 1, element)
    const bows = place(signs, [beetle(1, 120, 150)])
    expect(bows.get(1)).toBeGreaterThan(0); expect(bows.get(1)).toBeLessThanOrEqual(5)
    expect(at(element).x).toBe(before.x)
    expect(Math.abs(at(element).y - before.y)).toBeLessThan(20)
  })

  it('is behind its head if it is too tall for that', () => {
    const signs = createSigns(false), element = sign(90, 84)
    signs.tag(1, 1, element)
    expect(place(signs, [beetle(1, 120, 150)]).get(1)).toBe(0)
    expect(at(element).x).toBeGreaterThan((120 - 14) * UNIT)
  })

  it.each([['a low', 44], ['a tall', 84]])('stays in the picture with %s sign while its beetle comes out of the brambles', (_, high) => {
    const signs = createSigns(false), element = sign(120, high)
    signs.tag(1, 1, element); place(signs, [beetle(1, 215, 150)])
    expect(at(element).x + 120).toBeLessThanOrEqual(WIDTH)
  })

  it('is taken in while a golden one goes by, and by whoever cannot be met any more', () => {
    const signs = createSigns(false), [mine, gold] = [sign(90, 44), sign(90, 44)]
    signs.tag(1, 1, mine); signs.tag(2, 1, gold)
    place(signs, [beetle(1, 120, 150), beetle(2, 126, 150, { kind: 'gold' })])
    expect(mine.style.transform).toContain('scale(0)'); expect(gold.style.transform).not.toContain('scale')
    place(signs, [beetle(1, 120, 150), beetle(2, 40, 150, { kind: 'gold' })])
    expect(mine.style.transform).not.toContain('scale')
    place(signs, [{ ...beetle(1, 120, 150), meets: false }])
    expect(mine.style.transform).toContain('scale(0)')
  })

  it('has room for the five of a king, over and behind his crown', () => {
    const signs = createSigns(false), all = Array.from({ length: 5 }, () => sign(96, 44))
    const king: Seen = {
      ...beetle(9, 140, 190, { kind: 'king', words: [0, 1, 2, 3, 4] }), back: { x: 140, y: 134 },
      face: { left: 78, right: 106, top: 132, bottom: 176 },
    }
    all.forEach((element, word) => signs.tag(9, word, element))
    place(signs, [king])
    const places = all.map(at)
    places.forEach((one, nth) => {
      expect(one.y).toBeGreaterThanOrEqual(0)
      for (const other of places.slice(nth + 1)) expect(Math.abs(one.x - other.x) >= 96 || Math.abs(one.y - other.y) >= 44).toBe(true)
      expect(one.x >= 106 * UNIT || one.y + 44 <= 132 * UNIT).toBe(true)
    })
  })

  it('leaves its place empty when it is taken off, and the others stay where they are', () => {
    const signs = createSigns(false), all = Array.from({ length: 5 }, () => sign(90, 44)), king = beetle(9, 120, 190, { kind: 'king', words: [0, 1, 2, 3, 4] })
    all.forEach((element, word) => signs.tag(9, word, element)); place(signs, [king])
    const before = all.map(at)
    signs.tag(9, 1, null); signs.tag(9, 3, null); place(signs, [king])
    for (const nth of [0, 2, 4]) expect(at(all[nth])).toEqual(before[nth])
  })

  it('is what somebody means who presses beside it, and the nearest one of several', () => {
    const signs = createSigns(false), seen = [beetle(1, 120, 150, { words: [1, 2], kind: 'twin' })]
    signs.tag(1, 1, sign(60, 44)); signs.tag(1, 2, sign(60, 44)); place(signs, seen)
    expect(signs.at(seen, 120 * UNIT - 50, 200)).toEqual({ bug: 1, word: 1 })
    expect(signs.at(seen, 120 * UNIT + 70, 200)).toEqual({ bug: 1, word: 2 })
    expect(signs.at(seen, 20, 20)).toBeNull()
  })
})
