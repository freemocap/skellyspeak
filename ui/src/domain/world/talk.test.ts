import { expect, it } from 'vitest'
import { overhead, QUIET } from './talk'

it('puts the last line said over whoever said it', () => {
  expect(overhead(QUIET)).toEqual({ theirs: null, mine: null })
  const hello = { turn: 0, text: '¡Hola!' }
  expect(overhead({ ...QUIET, theirs: hello })).toEqual({ theirs: '¡Hola!', mine: null })
  const answer = { turn: 1, text: 'Me llamo Sam' }
  expect(overhead({ theirs: hello, mine: answer, doing: 'thinking' })).toEqual({ theirs: null, mine: 'Me llamo Sam' })
  expect(overhead({ theirs: { turn: 1, text: 'Mucho gusto' }, mine: answer, doing: null })).toEqual({ theirs: 'Mucho gusto', mine: null })
  // The learner may also speak first.
  expect(overhead({ ...QUIET, mine: { turn: 0, text: 'Hola' } })).toEqual({ theirs: null, mine: 'Hola' })
})
