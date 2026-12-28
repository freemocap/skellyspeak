import { expect, it } from 'vitest'
import { inksFor } from './inks'

it('gives every language a color of its own, and the same one every time', () => {
  const ten = ['es', 'ar', 'en', 'fr', 'de', 'pt', 'ja', 'ko', 'zh', 'hi']
  expect(new Set([...inksFor(ten).values()].map(({ css }) => css)).size).toBe(10)
  expect(inksFor(['es']).get('es')).toEqual(inksFor(ten).get('es'))
  // More than there are colors are no reason to give up.
  expect(inksFor([...ten, 'th', 'tr', 'vi']).size).toBe(13)
})
