import { describe, expect, it } from 'vitest'
import { createHands, linesFor } from './hands'

/** So many lines of three words. */
const lines = (many: number) => Array.from({ length: many }, () => 3)

describe('the lines on the punches', () => {
  it('are six others every time, until everything had its turn', () => {
    const hands = createHands(lines(18), 6, true), seen: number[][] = [[...hands.hand]]
    for (let nth = 0; nth < 2; nth += 1) { hands.deal(); seen.push([...hands.hand]) }
    expect(seen).toEqual([[0, 1, 2, 3, 4, 5], [6, 7, 8, 9, 10, 11], [12, 13, 14, 15, 16, 17]])
    // After that whatever has waited longest comes again.
    hands.deal()
    expect([...hands.hand]).toEqual([0, 1, 2, 3, 4, 5])
  })

  it('bring back what did not land, after something else', () => {
    const hands = createHands(lines(24), 6, true)
    hands.missed(1)
    hands.deal()
    expect(hands.hand).not.toContain(1)
    // This is known a moment later, when others are there already.
    hands.missed(2)
    expect(hands.hand).not.toContain(2)
    hands.deal()
    expect(hands.hand).toContain(1)
    expect(hands.hand).toContain(2)
    // It does so once. Whoever cannot say it at all is not made to say it all the time.
    hands.missed(2)
    for (let nth = 0; nth < 2; nth += 1) { hands.deal(); expect(hands.hand).not.toContain(2) }
  })

  it('never have the same line on two punches', () => {
    for (const items of [6, 7, 9, 13, 24]) {
      const hands = createHands(lines(items), 6, true)
      for (let nth = 0; nth < 12; nth += 1) { if (nth % 3 === 0) hands.missed(nth % items); hands.deal(); expect(new Set(hands.hand).size, `${items} lines, hand ${nth}`).toBe(6) }
    }
  })

  it('stay for whoever wants the same six, and where there are no others', () => {
    for (const hands of [createHands(lines(18), 6, false), createHands(lines(6), 6, true)]) { hands.missed(1); hands.deal(); expect([...hands.hand].sort()).toEqual([0, 1, 2, 3, 4, 5]) }
    expect([...createHands(lines(4), 6, true).hand]).toEqual([0, 1, 2, 3])
  })

  it('are put back for a combination that comes once more', () => {
    const hands = createHands(lines(12), 6, true)
    hands.deal()
    hands.put([1, 0, 1], [1, 0, 1])
    expect([...hands.hand]).toEqual([0, 1, 8, 9, 10, 11])
  })

  it('know how much there is to say on some punches', () => {
    const hands = createHands([1, 2, 5, 9], 2, true)
    expect(hands.words([0, 1, 0])).toBe(4)
    hands.deal()
    expect(hands.words([0, 1])).toBe(14)
  })

  it('need so many lines for a bout', () => { expect([linesFor(6, 9), linesFor(6, 15), linesFor(6, 24)]).toEqual([18, 30, 48]) })
})
