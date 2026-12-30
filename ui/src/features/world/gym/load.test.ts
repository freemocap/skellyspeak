import { describe, expect, it } from 'vitest'
import { cover, firstStep, nextStep, pauseFor, SHARES } from './load'

const words = (many: number) => Array.from({ length: many }, (_, nth) => ({ start: nth, end: nth + 1 }))

describe('how much is covered', () => {
  it('is as many words as the step says, however long the line is, and never the same twice', () => {
    for (let many = 1; many <= 14; many += 1) for (let turn = 0; turn < 7; turn += 1) SHARES.forEach((share, step) => {
      const covered = cover(many, step, turn)
      expect(covered.size).toBe(share === 0 ? 0 : Math.max(1, Math.round(many * share)))
      for (const word of covered) expect(word).toBeLessThan(many)
    })
    expect(cover(8, 2, 0)).not.toEqual(cover(8, 2, 1))
  })

  it('leaves a word to read between two covered ones, as long as there are enough', () => {
    const covered = [...cover(8, 1, 0)].sort((one, other) => one - other)
    expect(covered).toHaveLength(2)
    expect(covered[1] - covered[0]).toBeGreaterThan(2)
  })

  it('gets more when it went well, less when it did not, and stays in between', () => {
    expect(nextStep(0, 100, 'normal')).toBe(1)
    expect(nextStep(1, 65, 'normal')).toBe(1)
    expect(nextStep(2, 31, 'normal')).toBe(1)
    // Something is always left to read, unless somebody wants all of it covered.
    expect(nextStep(3, 100, 'normal')).toBe(3)
    expect(nextStep(3, 100, 'hard')).toBe(4)
    expect(nextStep(1, 100, 'easy')).toBe(1)
    // It does not get easier than it begins.
    expect(nextStep(0, 0, 'normal')).toBe(0)
    expect(nextStep(2, 0, 'hard')).toBe(2)
  })

  it('begins where the line was left, one step below, unless it should be easy', () => {
    expect(firstStep({ words: words(8), held: 0 }, 'normal')).toBe(0)
    expect(firstStep({ words: words(8), held: 4 }, 'normal')).toBe(1)
    expect(firstStep({ words: words(8), held: 8 }, 'normal')).toBe(3)
    expect(firstStep({ words: words(8), held: 8 }, 'easy')).toBe(0)
    expect(firstStep({ words: words(8), held: 0 }, 'hard')).toBe(2)
  })
})

it('gives somebody who only reads half the time to think', () => {
  expect(pauseFor(2000, 0)).toBe(1000)
  expect(pauseFor(1000, 0)).toBe(900)
  expect(pauseFor(3000, 2)).toBe(3000)
})
