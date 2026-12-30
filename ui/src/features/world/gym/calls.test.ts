import { describe, expect, it } from 'vitest'
import { sequence } from '../../../domain/world/noise'
import { createCalls } from './calls'

const ALL = ['1 2', '1 3', '2 1', '1 6 2', '1 2 3', '1 4 3', '1 6 3', '1 2 5 2', '1 4 5 2', '2 3 6 3', '1 2 5 6 3', '1 2 3 4 5 6'].map(call => call.split(' ').map(number => Number(number) - 1))
const any = () => true
const lengths = (scores: readonly number[]) => { const calls = createCalls(ALL, sequence(3)); return scores.map(score => { const { length } = calls.next(any); calls.came(score); return length }) }

describe('the combinations at the bag', () => {
  it('begin short, and get longer each time that one was clean', () => { expect(lengths([100, 100, 100, 100, 100, 100])).toEqual([2, 3, 4, 5, 6, 5]) })
  it('get shorter after a slip, and stay where they are in between', () => { expect(lengths([100, 100, 40, 75, 75, 20, 20, 20])).toEqual([2, 3, 4, 3, 3, 3, 2, 2]) })
  it('never come twice in a row, and use all punches', () => {
    const calls = createCalls(ALL, sequence(7)), had = Array.from({ length: 24 }, (_, nth) => { const call = calls.next(any); calls.came(nth % 5 === 4 ? 30 : 95); return call })
    expect(had.every((call, nth) => call !== had[nth - 1])).toBe(true)
    expect(new Set(had.flat())).toEqual(new Set([0, 1, 2, 3, 4, 5]))
  })
})
