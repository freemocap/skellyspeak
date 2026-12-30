// @vitest-environment jsdom
import { renderHook } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { useLookedUp } from './useLookedUp'

it('counts different words, units, all-words toggle, and translation of the last line, until there is another one to answer', () => {
  const { result, rerender } = renderHook(({ said }) => useLookedUp(said), { initialProps: { said: '¿Quieres pan?' as string | null } })
  const { lookingUp } = result.current
  expect(result.current.found()).toEqual({})
  lookingUp.units('¿Quieres pan?', 10)
  lookingUp.word('¿Quieres pan?', 1); lookingUp.word('¿Quieres pan?', 1); lookingUp.word('¿Quieres pan?', 9)
  // Reading up on something older says nothing about this one.
  lookingUp.word('¡Hola!', 1); lookingUp.translation('¡Hola!'); lookingUp.allWords('¡Hola!')
  expect(result.current.found()).toEqual({ looked_up: { words: 2, translation: false, units: 10 } })
  lookingUp.allWords('¿Quieres pan?')
  expect(result.current.found()).toEqual({ looked_up: { words: 2, translation: false, units: 10, allWords: true } })
  lookingUp.translation('¿Quieres pan?')
  expect(result.current.found()).toEqual({ looked_up: { words: 2, translation: true, units: 10, allWords: true } })
  rerender({ said: '¿Con café?' })
  expect(result.current.lookingUp).toBe(lookingUp)
  expect(result.current.found()).toEqual({})
})

it('tells of every word that is looked up, also in something older', () => {
  const onWord = vi.fn(), { result } = renderHook(() => useLookedUp('¿Quieres pan?', onWord))
  result.current.lookingUp.word('¿Quieres pan?', 9); result.current.lookingUp.word('¡Hola!', 1)
  expect(onWord.mock.calls).toEqual([['¿Quieres pan?', 9], ['¡Hola!', 1]])
})
