import { describe, expect, it } from 'vitest'
import { findRoute } from './route'

/** A grid as text: `#` is solid, a digit is what stepping there costs, and `.` costs 1. */
function walk(rows: readonly string[], from: readonly [number, number], to: readonly [number, number], diagonal = true): string | null {
  const cost = (x: number, y: number) => rows[y][x] === '#' ? Infinity : rows[y][x] === '.' ? 1 : Number(rows[y][x])
  const route = findRoute(rows[0].length, rows.length, { x: from[0], y: from[1] }, { x: to[0], y: to[1] }, cost, diagonal)
  return route && route.map(({ x, y }) => `${x},${y}`).join(' ')
}

describe('finding a way across a village', () => {
  it('goes round when that is cheaper than going through', () => {
    expect(walk(['.9.', '.9.', '...'], [0, 0], [2, 0], false)).toBe('0,0 0,1 0,2 1,2 2,2 2,1 2,0')
    expect(walk(['.3.', '.9.', '...'], [0, 0], [2, 0], false)).toBe('0,0 1,0 2,0')
  })

  it('takes diagonals, but never across the corner of something solid', () => {
    expect(walk(['..', '..'], [0, 0], [1, 1])).toBe('0,0 1,1')
    expect(walk(['.#', '..'], [0, 0], [1, 1])).toBe('0,0 0,1 1,1')
    expect(walk(['..', '..'], [0, 0], [1, 1], false)?.split(' ')).toHaveLength(3)
  })

  it('says when there is no way, instead of stopping somewhere near', () => {
    expect(walk(['.#.', '.#.'], [0, 0], [2, 0])).toBeNull()
    expect(walk(['..#'], [0, 0], [2, 0])).toBeNull()
    expect(findRoute(2, 1, { x: 0, y: 0 }, { x: 5, y: 0 }, () => 1)).toBeNull()
  })

  it('is already there when both ends are the same tile', () => {
    expect(walk(['..'], [1, 0], [1, 0])).toBe('1,0')
  })
})
