import { expect, it } from 'vitest'
import { babel, heardAt } from '../../../domain/world/tongues'
import { babelInks, inkOf } from './babel-inks'
import { inksFor } from './inks'

const { codes } = babel()

it('gives a language the same color wherever it is seen: alone, among the learner\'s own, and among all there are', () => {
  const own = ['pt', 'es', 'ar'], all = babelInks(own)
  for (const code of own) {
    expect(inkOf(code, own)).toBe(inksFor(own).get(code)!.tone)
    expect(all[codes.indexOf(code) + 1]).toBe(inkOf(code, own))
  }
  for (const code of ['ta', 'eu', 'fi']) expect(inkOf(code, own)).toBe(all[codes.indexOf(code) + 1])
  expect(babelInks([...own])).toBe(all)
})

it('gives no two languages the same color that are spoken beside each other, whatever the learner has chosen', () => {
  for (const own of [[], ['fr', 'de', 'it']]) {
    const inks = babelInks(own)
    expect(inks).toHaveLength(codes.length + 1)
    for (const [lat, lon] of [[47, 8], [43, 1], [13, 77], [50.8, 4.4]]) {
      const heard = heardAt(lat, lon).slice(0, 2).map(({ code }) => inks[codes.indexOf(code) + 1])
      expect(new Set(heard).size).toBe(heard.length)
    }
  }
})
