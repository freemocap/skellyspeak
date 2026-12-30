// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { SpokenLine } from './SpokenLine'

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers(); delete document.documentElement.dataset.motion })

const spoken = vi.fn()
/** With a key beside it, as a line has that opens. */
const say = (text: string, direction: 'ltr' | 'rtl' = 'ltr') => { spoken.mockClear(); return render(<SpokenLine text={text} language={direction === 'rtl' ? 'ar' : 'en'} direction={direction} onSpoken={spoken}><button type="button">{text}</button></SpokenLine>) }
const pass = (ms: number) => { for (let left = ms; left > 0; left -= 42) act(() => { vi.advanceTimersByTime(42) }) }
/** The line as it looks: what has been said, and what is only holding its place. Once it has been said it is there itself. */
const seen = () => { const line = document.querySelector('.spoken-line [aria-hidden]') ?? document.querySelector('.spoken-line > button')!; const rest = line.querySelector('.unspoken')?.textContent ?? ''; return { said: line.textContent!.slice(0, line.textContent!.length - rest.length), rest } }

it('is said a letter at a time in room it already takes up, and read out whole', () => {
  say('Good day')
  expect(screen.getByRole('button', { name: 'Good day' }).closest('.sr-only')).not.toBeNull()
  expect(seen()).toEqual({ said: '', rest: 'Good day' })
  pass(42 * 4)
  expect(seen()).toEqual({ said: 'Good', rest: ' day' })
  expect(spoken).not.toHaveBeenCalled()
  pass(1000)
  expect(seen()).toEqual({ said: 'Good day', rest: '' })
  expect(screen.getByRole('button', { name: 'Good day' }).closest('.sr-only')).toBeNull()
  expect(spoken).toHaveBeenCalledOnce()
})

it.each([['a letter and its marks', 'नमस्ते'], ['an emoji made of several', '👩‍🌾 hi'], ['accents typed separately', 'e\u0301te\u0301']])('never splits %s', (_, text) => {
  say(text)
  const letters = Array.from(new Intl.Segmenter('en', { granularity: 'grapheme' }).segment(text), part => part.segment)
  for (let count = 1; count < letters.length; count += 1) {
    pass(42)
    expect(seen()).toEqual({ said: letters.slice(0, count).join(''), rest: letters.slice(count).join('') })
  }
})

it('finishes at once when pressed', () => {
  say('مرحبا', 'rtl')
  fireEvent.pointerDown(document.querySelector('.spoken-line')!)
  expect(seen()).toEqual({ said: 'مرحبا', rest: '' })
  expect(spoken).toHaveBeenCalledOnce()
})

it('is simply there when motion is reduced', () => {
  document.documentElement.dataset.motion = 'reduced'
  say('Good day')
  expect(seen()).toEqual({ said: 'Good day', rest: '' })
  expect(spoken).toHaveBeenCalledOnce()
})
