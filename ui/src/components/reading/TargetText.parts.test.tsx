// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createWordCards, wordCard } from '../../../tests/fixtures/word-cards'
import { SavedReadingContext } from './SavedReadingProvider'
import { TargetText } from './TargetText'

vi.mock('../../platform/ipc/tauri', () => ({ languageFor: () => ({ languageTag: 'es', direction: 'ltr', romanization: null }) }))
beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers() })
const text = '¿Cómo estás, amigo?', estás = { start: 6, end: 11 }
const later = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
const rest = (word: HTMLElement) => fireEvent.pointerEnter(word, { pointerType: 'mouse' })

it('draws a part of a text, and its words open as the words of all of it', async () => {
  const { Around, asked } = createWordCards()
  const { container } = render(<Around><TargetText text={text} part={estás} /></Around>)
  expect(container.textContent).toBe('estás')
  fireEvent.click(screen.getByRole('button', { name: 'estás' })); await later(0)
  expect(asked).toEqual([`word_gloss ${text}`])
  expect(wordCard()).toHaveTextContent('sense of estás')
})

/** With what is known about them already, and without. */
const known = ({ children }: { children: ReactNode }) => <SavedReadingContext value={() => [{ ...estás, kind: 'gloss', gloss: 'you are' }]}>{children}</SavedReadingContext>
it.each([['that nobody knows yet', ({ children }: { children: ReactNode }) => children, 'sense of estás'], ['that are known', known, 'you are']])('leaves a press to the key that words %s stand on, and a pointer that rests on one gets its card', async (_, Known, sense) => {
  const { Around } = createWordCards(), press = vi.fn()
  render(<Around><Known><button type="button" onClick={press}><TargetText text={text} onKey more={() => <i>heard: estas</i>} /></button></Known></Around>)
  const key = screen.getByRole('button'), word = screen.getByText('estás')
  rest(word); await later(200)
  expect(wordCard()).toBeNull()
  await later(200)
  expect(wordCard()).toHaveTextContent(sense)
  expect(wordCard()).toHaveTextContent('heard: estas')
  // There is no key within a key.
  expect(key.contains(wordCard())).toBe(false)
  expect(key.querySelector('[role=button], button')).toBeNull()
  // The pointer can go over to the card and press something there. That is no press on the key.
  fireEvent.pointerLeave(word); await later(100); fireEvent.pointerEnter(wordCard()!); await later(400)
  fireEvent.click(wordCard()!)
  expect(press).not.toHaveBeenCalled()
  fireEvent.pointerLeave(wordCard()!); await later(400)
  expect(wordCard()).toBeNull()
  // Whoever presses the word means the key, and wants no card in the way.
  rest(word); await later(400); fireEvent.pointerDown(word); fireEvent.click(word); await later(0)
  expect(press).toHaveBeenCalledOnce()
  expect(wordCard()).toBeNull()
})
