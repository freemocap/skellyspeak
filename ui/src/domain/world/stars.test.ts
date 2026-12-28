import { expect, it } from 'vitest'
import { STARS } from './stars'

const named = (name: string) => STARS.find(star => star.name === name)!
/** Where a star stands as catalogues print it: hours of right ascension and degrees of declination. */
const placeOf = ({ x, y, z }: (typeof STARS)[number]) => ({ hours: ((Math.atan2(y, x) / Math.PI * 12) + 24) % 24, up: Math.asin(z) / Math.PI * 180 })

it('has every star that can be seen, the brightest first', () => {
  expect(STARS).toHaveLength(5080)
  expect(STARS[0].name).toBe('Sirius')
  expect(STARS[0].bright).toBeCloseTo(-1.5, 0)
  for (let nth = 1; nth < STARS.length; nth += 1) expect(STARS[nth].bright).toBeGreaterThanOrEqual(STARS[nth - 1].bright)
  for (const { x, y, z } of STARS) expect(Math.hypot(x, y, z)).toBeCloseTo(1, 6)
})

it('has them where they stand, in their own color', () => {
  const [sirius, betelgeuse, rigel] = ['Sirius', 'Betelgeuse', 'Rigel'].map(named)
  expect(placeOf(sirius).hours).toBeCloseTo(6.752, 1)
  expect(placeOf(sirius).up).toBeCloseTo(-16.72, 1)
  expect(placeOf(betelgeuse).hours).toBeCloseTo(5.919, 1)
  expect(placeOf(betelgeuse).up).toBeCloseTo(7.41, 1)
  // One of Orion's shoulders is red, and his foot is blue.
  expect(betelgeuse.tint).toBeGreaterThan(1.4)
  expect(rigel.tint).toBeLessThan(0.1)
  // The one that everything turns around.
  expect(placeOf(named('Polaris')).up).toBeGreaterThan(89)
})
