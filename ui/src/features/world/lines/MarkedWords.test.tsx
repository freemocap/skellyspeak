// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeAll, expect, it, vi } from 'vitest'
import { bundledLanguages } from '../../../../tests/fixtures/languages'
import { answerNative } from '../../../../tests/fixtures/native'
import { ReadingActionsContext, ReadingScopeContext } from '../../../components/reading/ReadingContext'
import type { GymOutcome } from '../../../generated/contracts'
import { loadLanguages, type LanguageInfo } from '../../../platform/ipc/tauri'
import { LineBlock, LineRow } from './Line'

vi.hoisted(() => { Object.assign(window, { __TAURI_INTERNALS__: {} }) })
beforeAll(async () => { answerNative(async () => ({ languages: bundledLanguages })); await loadLanguages() })
afterEach(cleanup)
const language = { code: 'spanish', languageTag: 'es-MX', direction: 'ltr' } as LanguageInfo, scope = { language: 'english', variety: null, explanation: 'english', explanationVariety: null }
const line = { text: 'Quiero un café, por favor.', varietyId: 'spanish-mexico', words: [{ start: 0, end: 6 }, { start: 7, end: 9 }, { start: 10, end: 14 }, { start: 16, end: 19 }, { start: 20, end: 25 }] }
const NONE = { meanings: false, sounds: false }
const inside = (node: React.ReactNode) => render(<ReadingScopeContext value={scope}><ReadingActionsContext value={{ inspect: vi.fn(), speak: vi.fn(), stop: vi.fn(), speaking: null }}>{node}</ReadingActionsContext></ReadingScopeContext>)

it('leaves every word of a line what it is everywhere: a press opens it, and the line can be heard', () => {
  inside(<LineRow line={line} shown={NONE} language={language} outcomes={['came', 'missed', 'came', 'came', 'nearly'] satisfies GymOutcome[]} />)
  const words = screen.getAllByRole('button').filter(word => word.classList.contains('reading-word'))
  expect(words.map(word => word.textContent)).toEqual(['Quiero', 'un', 'café', 'por', 'favor'])
  expect(words.map(word => word.closest('.line-word')?.getAttribute('data-outcome'))).toEqual(['came', 'missed', 'came', 'came', 'nearly'])
  fireEvent.click(words[2])
  expect(screen.getByRole('group', { name: 'Word help' })).toHaveTextContent('café')
  expect(screen.getByRole('button', { name: 'Read aloud: Quiero un café, por favor.' })).toBeInTheDocument()
})

it('covers words, and neither its tools nor how it is read give them away', () => {
  const onUncover = vi.fn(), covered = (word: number) => word === 2
  const about = { meaning: 'A coffee, please.', romanized: 'kjero un kafe', segments: [], failed: null }
  inside(<LineBlock line={line} about={about} shown={{ meanings: true, sounds: true }} language={language} covered={covered} onUncover={onUncover} />)
  expect(screen.getByText('A coffee, please.')).toBeInTheDocument()
  expect(screen.queryByText('kjero un kafe')).toBeNull()
  expect(screen.queryByRole('button', { name: 'Explain' })).toBeNull()
  expect(screen.queryByRole('button', { name: 'café' })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Show word 3' }))
  expect(onUncover).toHaveBeenCalledExactlyOnceWith(2)
})

it('marks only the words of its own line, and none in what is told about it', () => {
  inside(<LineRow line={line} shown={NONE} language={language} covered={() => true} />)
  expect(screen.getAllByRole('button', { name: /^Show word/ })).toHaveLength(5)
  expect(document.querySelector('[data-speech-source]')).toHaveTextContent('Quiero')
})
