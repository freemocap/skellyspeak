import { expect, it } from 'vitest'
import { keepList, keepSame } from './keep-same'

it('gives back what was there where nothing has changed, and only what is new otherwise', () => {
  const before = { id: 'turn', words: [{ text: 'hola', at: 0 }, { text: 'Ana', at: 5 }], reply: null as string | null }
  expect(keepSame(before, structuredClone(before))).toBe(before)
  const after = keepSame(before, { ...structuredClone(before), reply: 'Hola, Ana' })
  expect(after).toEqual({ ...before, reply: 'Hola, Ana' })
  expect(after.words).toBe(before.words)
  const longer = keepSame(before.words, [...structuredClone(before.words), { text: 'adiós', at: 9 }])
  expect(longer).toHaveLength(3)
  expect(longer[0]).toBe(before.words[0])
})

it('sees what is missing, added or of another kind', () => {
  expect(keepSame({ a: 1, b: undefined }, { a: 1 })).toEqual({ a: 1 })
  expect(Object.hasOwn(keepSame({ a: 1, b: undefined }, { a: 1 }), 'b')).toBe(false)
  expect(keepSame({ a: undefined }, { b: undefined })).toEqual({ b: undefined })
  expect(keepSame([1], { 0: 1 })).toEqual({ 0: 1 })
  expect(keepSame({ a: [1, 2, 3] }, { a: [1, 2] }).a).toEqual([1, 2])
  const first = new Set([1]), second = new Set([1])
  expect(keepSame(first, second)).toBe(second)
})

it('keeps a list that holds the very same', () => {
  const one = { id: 1 }, list = [one]
  expect(keepList(list, [one])).toBe(list)
  expect(keepList(list, [one, { id: 2 }])).toHaveLength(2)
  expect(keepList(undefined, [one])).toEqual([one])
})
