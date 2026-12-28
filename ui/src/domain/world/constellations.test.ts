import { expect, it } from 'vitest'
import { UI_LOCALE_METADATA } from '../localization'
import { CONSTELLATIONS } from './constellations'
import { STARS } from './stars'

const figure = (id: string) => CONSTELLATIONS.find(one => one.id === id)!
const apart = (a: number, b: number) => Math.acos(Math.min(1, STARS[a].x * STARS[b].x + STARS[a].y * STARS[b].y + STARS[a].z * STARS[b].z)) / Math.PI * 180

it('has all 88 of them, each joined from star to star and never across half the sky', () => {
  expect(CONSTELLATIONS).toHaveLength(88)
  for (const { id, lines } of CONSTELLATIONS) for (const line of lines) {
    expect(line.length, id).toBeGreaterThan(1)
    line.forEach((star, nth) => {
      expect(STARS[star], id).toBeDefined()
      if (nth > 0) expect(apart(star, line[nth - 1]), id).toBeLessThan(30)
    })
  }
})

it('joins the stars that belong together', () => {
  const names = (id: string) => new Set(figure(id).lines.flat().map(star => STARS[star].name).filter(Boolean))
  expect(names('Ori')).toEqual(new Set(['Betelgeuse', 'Rigel', 'Bellatrix', 'Saiph', 'Alnitak', 'Alnilam', 'Mintaka']))
  for (const star of ['Dubhe', 'Merak', 'Phecda', 'Megrez', 'Alioth', 'Mizar', 'Alkaid']) expect(names('UMa')).toContain(star)
})

it('has a name for each of them in every language of the app', () => {
  for (const { id, names } of CONSTELLATIONS) expect(Object.keys(names).sort(), id).toEqual(Object.keys(UI_LOCALE_METADATA).sort())
  expect(figure('UMa').names).toMatchObject({ english: 'Ursa Major', spanish: 'Osa Mayor', arabic: 'الدب الأكبر', mandarin: '大熊座' })
})
