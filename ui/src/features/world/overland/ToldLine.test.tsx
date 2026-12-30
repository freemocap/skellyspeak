// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { beforeAll, expect, it } from 'vitest'
import { bundledLanguages } from '../../../../tests/fixtures/languages'
import { answerNative } from '../../../../tests/fixtures/native'
import { createWordCards } from '../../../../tests/fixtures/word-cards'
import { I18nProvider } from '../../../components/localization/i18n'
import { loadLanguages } from '../../../platform/ipc/tauri'
import type { ToldMark } from './state'
import { ToldLine } from './ToldLine'

beforeAll(async () => { answerNative(() => ({ languages: bundledLanguages })); await loadLanguages() })
const told: ToldMark = { by: 'طارق', where: 'Levant Hills', said: 'أُخْتِي سَاكْنِة هُنَاك.', languageId: 'arabic', varietyId: 'arabic-levantine', day: 1, lat: 32, lon: 35 }
function show(more: Partial<ToldMark> = {}) {
  const words = createWordCards()
  render(<I18nProvider locale="english"><words.Around><ToldLine told={{ ...told, ...more }} /></words.Around></I18nProvider>)
  return words
}

it('is a message in the language of whoever said it, whatever the learner practices', async () => {
  const { asked } = show()
  expect(document.querySelector('[data-reading-language]')).toHaveAttribute('data-reading-language', 'arabic')
  // It can be heard, and all of it translated.
  expect(screen.getByRole('button', { name: /^(Read aloud|Play)/ })).toBeVisible()
  expect(screen.getByRole('button', { name: 'Translate' })).toBeVisible()
  fireEvent.click(screen.getByRole('button', { name: 'سَاكْنِة' }))
  expect(await screen.findByText('sense of سَاكْنِة')).toBeVisible()
  expect(asked).toEqual([`word_gloss ${told.said}`])
})

it('is only there to read once nobody knows any more what it is in', () => {
  show({ languageId: null, varietyId: null })
  expect(screen.getByText(told.said)).toBeVisible()
  expect(screen.queryByRole('button')).toBeNull()
})
