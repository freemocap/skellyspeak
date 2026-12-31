import { expect, it } from 'vitest'
import type { Spot } from './scene'
import { bubbleAt, inRows, toward } from './spots'

const spot = (person: number, x: number, y: number): Spot => ({ person, x, y, width: 90, height: 100 })
/** Two rows, in which nobody stands quite in line, and the numbers are all mixed up. */
const CROWD = [spot(7, 210, 4), spot(3, 0, 0), spot(9, 95, 10), spot(1, 60, 118), spot(4, 160, 110)]
const persons = (spots: readonly Spot[]) => spots.map(({ person }) => person)

it('goes through the crowd from row to row, as one reads a picture', () => {
  expect(persons(inRows(CROWD))).toEqual([3, 9, 7, 1, 4])
  expect(inRows([])).toEqual([])
})

it('leads the arrow keys to whoever is nearest that way', () => {
  const [three, nine, seven, one, four] = inRows(CROWD), to = (from: Spot | null, key: string) => toward(CROWD, from, key)?.person
  expect(to(null, 'ArrowRight')).toBe(3)
  expect(to(three, 'ArrowRight')).toBe(9)
  expect(to(nine, 'ArrowRight')).toBe(7)
  expect(to(nine, 'ArrowDown')).toBe(1)
  expect(to(seven, 'ArrowDown')).toBe(4)
  expect(to(four, 'ArrowUp')).toBe(7)
  expect(to(one, 'ArrowLeft')).toBeUndefined()
  // Somebody who has gone from there leaves the keys where they were.
  expect(toward(CROWD.filter(({ person }) => person !== 9), nine, 'ArrowLeft')?.person).toBe(3)
})

it('has a bubble over the head of whoever stands beside the crowd, and else beside their face', () => {
  // On a wide screen they stand at the left of the rows, and on a high one below all of them.
  expect(bubbleAt({ x: 40, y: 190 }, CROWD)).toEqual({ x: 40, y: 124, beside: false })
  expect(bubbleAt({ x: 100, y: 300 }, CROWD)).toEqual({ x: 134, y: 300, beside: true })
})
