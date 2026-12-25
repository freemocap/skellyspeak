import { expect, it } from 'vitest'
import { CLEAR } from './palette'
import { title } from './title'

it('writes the name of the app in whole letters with an edge around each', () => {
  const art = title()
  // The style sheet of the title screen counts on it.
  expect(art.width).toBe(117)
  const filled = Array.from({ length: art.width }, (_, x) => Array.from({ length: art.height }, (_, y) => art.data[y * art.width + x]).filter(tone => tone !== CLEAR).length)
  expect(filled.every(count => count > 0)).toBe(true)
  // Eleven letters stand apart: between two of them there is nothing but their dark edges.
  const dark = art.data[art.data.findIndex(tone => tone !== CLEAR)]
  const lit = Array.from({ length: art.width }, (_, x) => Array.from({ length: art.height }, (_, y) => art.data[y * art.width + x]).some(tone => tone !== CLEAR && tone !== dark))
  expect(lit.filter((now, x) => now && !lit[x - 1])).toHaveLength(11)
})
