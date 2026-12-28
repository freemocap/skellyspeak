// @vitest-environment jsdom
import { act, fireEvent, render as renderView, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { ReadingPreferencesContext } from './ReadingPreferences'
import { SavedGlossText } from './SavedGlossText'
import { LookingUpContext, READ_MS, useAllLookedUp } from './looking-up'

const TEXT = 'Quiero pan'
const words = [{ start: 0, end: 6, kind: 'gloss' as const, gloss: 'I want' }, { start: 7, end: 10, kind: 'gloss' as const, gloss: 'bread' }]
const looked = { word: vi.fn(), all: vi.fn() }
const render = (node: React.ReactNode) => renderView(node, { wrapper: ({ children }) => <ReadingPreferencesContext value={{ autoTranslate: false, alwaysRomanize: false, alwaysPronunciation: false }}><LookingUpContext value={looked}>{children}</LookingUpContext></ReadingPreferencesContext> })
beforeEach(() => { vi.clearAllMocks(); vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers() })
const wait = (ms: number) => act(() => { vi.advanceTimersByTime(ms) })

it('is told of a word at once when it is pressed, and otherwise once its card has been open for a moment', () => {
  render(<SavedGlossText text={TEXT} segments={words} />)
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

it('is told of all of a text once that is shown, and needs nobody to listen', () => {
  function Shown({ shown }: { shown: boolean }) { useAllLookedUp(TEXT, shown); return null }
  const view = render(<Shown shown={false} />)
  expect(looked.all).not.toHaveBeenCalled()
  view.rerender(<Shown shown />)
  expect(looked.all).toHaveBeenCalledExactlyOnceWith(TEXT)
  renderView(<Shown shown />)
  expect(looked.all).toHaveBeenCalledOnce()
})
