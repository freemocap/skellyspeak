// @vitest-environment jsdom
import { fireEvent, render, screen, within } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { createWordCards, wordCard } from '../../../tests/fixtures/word-cards'
import { I18nProvider } from '../localization/i18n'
import { WordPairs } from './WordPairs'

vi.mock('../../platform/ipc/tauri', () => ({ languageFor: () => ({ languageTag: 'es', direction: 'ltr', romanization: null }) }))

it('has the words of both as they are written, and each opens as a word of its sentence', async () => {
  const { Around, asked } = createWordCards(), target = '¿Cómo estás tú?', transcript = 'Cómo está, ay'
  // What was compared has neither marks nor capitals nor punctuation.
  render(<I18nProvider locale="english"><Around><WordPairs rtl={false} comparison={{ target, transcript, words: [
    { kind: 'same', target: 'como', transcript: 'como', similarity: null }, { kind: 'substituted', target: 'estas', transcript: 'esta', similarity: 0.8 },
    { kind: 'missing', target: 'tu', transcript: null, similarity: null }, { kind: 'extra', target: null, transcript: 'ay', similarity: null },
  ] }} /></Around></I18nProvider>)
  const pairs = [...document.querySelectorAll<HTMLElement>('.drill-word-pair')]
  expect(pairs.map(pair => [...pair.querySelectorAll(':is(.drill-word-reference, .drill-word-attempt)')].map(side => side.textContent))).toEqual([
    ['Reference: Cómo', 'Attempt: Cómo'], ['Reference: estás', 'Attempt: está'], ['Reference: tú', 'Attempt: —'], ['Reference: —', 'Attempt: ay'],
  ])
  fireEvent.click(within(pairs[1]).getByRole('button', { name: 'estás' }))
  expect(await screen.findByText('sense of estás')).toBeVisible()
  fireEvent.click(within(pairs[1]).getByRole('button', { name: 'está' }))
  expect(await screen.findByText('sense of está')).toBeVisible()
  expect(asked).toEqual([`word_gloss ${target}`, `word_gloss ${transcript}`])
  expect(wordCard()).toBeVisible()
})
