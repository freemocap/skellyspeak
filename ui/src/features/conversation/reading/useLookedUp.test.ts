// @vitest-environment jsdom
import { renderHook } from '@testing-library/react'
import { expect, it } from 'vitest'
import { useLookedUp } from './useLookedUp'

it('counts different words of the last line, until there is another one to answer', () => {
  const { result, rerender } = renderHook(({ said }) => useLookedUp(said), { initialProps: { said: '¿Quieres pan?' as string | null } })
  const { lookingUp } = result.current
  expect(result.current.found()).toEqual({})
  lookingUp.word('¿Quieres pan?', 1); lookingUp.word('¿Quieres pan?', 1); lookingUp.word('¿Quieres pan?', 9)
  // Reading up on something older says nothing about this one.
  lookingUp.word('¡Hola!', 1); lookingUp.all('¡Hola!')
  expect(result.current.found()).toEqual({ looked_up: { words: 2, translation: false } })
  lookingUp.all('¿Quieres pan?')
  expect(result.current.found()).toEqual({ looked_up: { words: 2, translation: true } })
  rerender({ said: '¿Con café?' })
  expect(result.current.lookingUp).toBe(lookingUp)
  expect(result.current.found()).toEqual({})
})
