import { expect, it } from 'vitest'
import { createWorldStandIn } from '../../../tests/fixtures/world'
import { overhead, QUIET, talkIn } from './talk'

it('puts the last line said over whoever said it', () => {
  expect(overhead(QUIET)).toEqual({ theirs: null, mine: null })
  const hello = { turn: 0, text: '¡Hola!' }
  expect(overhead({ ...QUIET, theirs: hello })).toEqual({ theirs: '¡Hola!', mine: null })
  const answer = { turn: 1, text: 'Me llamo Sam' }
  expect(overhead({ theirs: hello, mine: answer, doing: 'thinking', way: 'said' })).toEqual({ theirs: null, mine: 'Me llamo Sam' })
  expect(overhead({ theirs: { turn: 1, text: 'Mucho gusto' }, mine: answer, doing: null, way: 'said' })).toEqual({ theirs: 'Mucho gusto', mine: null })
  // The learner may also speak first.
  expect(overhead({ ...QUIET, mine: { turn: 0, text: 'Hola' } })).toEqual({ theirs: null, mine: 'Hola' })
})

it('is about what goes on where the learner is', () => {
  const { npcs } = createWorldStandIn({ villages: ['oaxaca-valley'] }).snapshot.villages[0]
  const [keeper, square] = ['shopkeeper', 'greeter-neighbor'].map(villager => npcs.find(npc => npc.templateNpcId === villager)!)
  expect(talkIn(keeper, false)).toMatchObject({ inside: false, scene: '{name} needs a new awning.' })
  expect(talkIn(keeper, true)).toMatchObject({ inside: true, scene: '{name} is behind the counter.' })
  // Nobody can be inside a square.
  expect(talkIn(square, true)).toBe(square.talk)
})
