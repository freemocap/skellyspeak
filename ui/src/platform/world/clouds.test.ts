import { expect, it } from 'vitest'
import { coverFrom, dayOf } from './clouds'

it('asks for the last day that a satellite has seen as a whole', () => {
  const now = new Date('2026-12-26T09:30:00Z')
  expect(dayOf(now, now)).toBe('2026-12-25')
  expect(dayOf(new Date('2026-07-04T23:00:00Z'), now)).toBe('2026-07-04')
  // There are no pictures of tomorrow, nor from before it flew.
  expect(dayOf(new Date('2027-03-01T00:00:00Z'), now)).toBe('2026-12-25')
  expect(dayOf(new Date('1999-08-11T11:00:00Z'), now)).toBe('2018-01-06')
})

/** A picture of the sea by day, to paint on. */
function picture(width: number, height: number) {
  const pixels = new Uint8ClampedArray(width * height * 4)
  const paint = (x: number, y: number, ...color: number[]) => pixels.set([...color, 255], (y * width + x) * 4)
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) paint(x, y, 20, 50, 110)
  return { paint, cover: (row: number) => [...coverFrom(pixels, '2026-12-25', width, height).cover.slice(row * width, (row + 1) * width)] }
}

it('takes for clouds what is white, but neither land, nor sea, nor the ice at the south', () => {
  const { paint, cover } = picture(4, 10)
  paint(0, 2, 250, 250, 252); paint(1, 2, 190, 196, 200); paint(2, 2, 140, 146, 150)
  // A desert is bright, and yellow.
  paint(0, 3, 230, 200, 120)
  paint(0, 9, 250, 250, 250)
  expect(cover(2)).toEqual([3, 2, 1, 0])
  expect(cover(3)).toEqual([0, 0, 0, 0])
  expect(cover(9)).toEqual([0, 0, 0, 0])
})

it('has fewer and fewer clouds toward where nothing can be told, and no edge there', () => {
  const { paint, cover } = picture(2, 200)
  // An overcast world with ice in the south and the polar night in the north, on one side of it.
  for (let row = 0; row < 200; row += 1) for (const column of [0, 1]) paint(column, row, ...(row < 20 && column === 1 ? [4, 4, 4] : [250, 250, 250]))
  expect(cover(0)).toEqual([3, 0])
  expect(cover(100)).toEqual([3, 3])
  for (const [from, way, column] of [[20, 1, 1], [171, -1, 0]] as const) {
    const thick = Array.from({ length: 16 }, (_, nth) => cover(from + nth * way)[column])
    expect(thick[0]).toBeLessThanOrEqual(1)
    expect(thick[15]).toBe(3)
    for (let nth = 1; nth < thick.length; nth += 1) expect([0, 1]).toContain(thick[nth] - thick[nth - 1])
  }
})
