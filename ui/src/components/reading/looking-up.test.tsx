// @vitest-environment jsdom
import { act, fireEvent, render as renderView, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { openOverlay } from '../../domain/input/back'
import { ReadingActionsContext, ReadingScopeContext } from './ReadingContext'
import { ReadingPreferencesContext } from './ReadingPreferences'
import { SavedGlossText } from './SavedGlossText'
import { UnannotatedText } from './UnannotatedText'
import { LookingUpContext, READ_MS, useAllWordsLookedUp, useTranslationLookedUp } from './looking-up'

vi.mock('../../platform/ipc/tauri', () => ({ languageFor: () => ({ languageTag: 'es', romanization: null }) }))

const TEXT = 'Quiero pan'
const words = [{ start: 0, end: 6, kind: 'gloss' as const, gloss: 'I want' }, { start: 7, end: 10, kind: 'gloss' as const, gloss: 'bread' }]
const looked = { word: vi.fn(), translation: vi.fn(), allWords: vi.fn(), units: vi.fn() }
const render = (node: React.ReactNode) => renderView(node, { wrapper: ({ children }) => <ReadingPreferencesContext value={{ autoTranslate: false, alwaysRomanize: false, alwaysPronunciation: false }}><LookingUpContext value={looked}>{children}</LookingUpContext></ReadingPreferencesContext> })
beforeEach(() => { vi.clearAllMocks(); vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers() })
const wait = (ms: number) => act(() => { vi.advanceTimersByTime(ms) })

it('is told of a word at once when it is pressed, reports exact lexical units, and waits before counting hovers', () => {
  render(<SavedGlossText text={TEXT} segments={words} />)
  expect(looked.units).toHaveBeenCalledWith(TEXT, 2)
  const [want, bread] = ['Quiero', 'pan'].map(name => screen.getByRole('button', { name }).parentElement!)
  fireEvent.pointerEnter(want, { pointerType: 'mouse' })
  wait(READ_MS / 2)
  fireEvent.pointerLeave(want)
  // It closes a moment after the pointer has gone.
  wait(READ_MS / 4)
  wait(2 * READ_MS)
  expect(looked.word).not.toHaveBeenCalled()
  fireEvent.pointerEnter(want, { pointerType: 'mouse' })
  wait(READ_MS)
  expect(looked.word).toHaveBeenCalledExactlyOnceWith(TEXT, 0)
  fireEvent.click(bread.querySelector('.reading-word')!)
  expect(looked.word).toHaveBeenLastCalledWith(TEXT, 7)
})

it('tracks explicit per-message translation and all-words toggles separately', () => {
  function Shown({ translation, allWords }: { translation: boolean; allWords: boolean }) {
    useTranslationLookedUp(TEXT, translation)
    useAllWordsLookedUp(TEXT, allWords)
    return null
  }
  const view = render(<Shown translation={false} allWords={false} />)
  expect(looked.translation).not.toHaveBeenCalled()
  expect(looked.allWords).not.toHaveBeenCalled()
  view.rerender(<Shown translation allWords={false} />)
  expect(looked.translation).toHaveBeenCalledExactlyOnceWith(TEXT)
  expect(looked.allWords).not.toHaveBeenCalled()
  view.rerender(<Shown translation allWords />)
  expect(looked.allWords).toHaveBeenCalledExactlyOnceWith(TEXT)
  renderView(<Shown translation allWords />)
  expect(looked.translation).toHaveBeenCalledOnce()
})

it('tells whoever waits that the card of a word is open, and closes that alone on the way back', async () => {
  const reads = vi.fn(), under = vi.fn(), over = openOverlay(under)
  const scope = { language: 'spanish', variety: null, explanation: 'english', explanationVariety: null }
  render(<LookingUpContext value={{ word: vi.fn(), translation: vi.fn(), allWords: vi.fn(), units: vi.fn(), reads }}><ReadingScopeContext value={scope}><ReadingActionsContext value={{ inspect: vi.fn(), speak: vi.fn(), stop: vi.fn(), speaking: null }}><UnannotatedText text="la mesa" /></ReadingActionsContext></ReadingScopeContext></LookingUpContext>)
  fireEvent.click(screen.getByRole('button', { name: 'mesa' }))
  expect(reads.mock.calls).toEqual([[true]])
  expect(screen.getByRole('group', { name: 'Word help' })).toBeInTheDocument()
  fireEvent.keyDown(document, { key: 'Escape' })
  expect(screen.queryByRole('group', { name: 'Word help' })).toBeNull()
  expect(reads.mock.calls).toEqual([[true], [false]])
  expect(under).not.toHaveBeenCalled()
  over()
})
