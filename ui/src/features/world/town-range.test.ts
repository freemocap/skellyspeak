import { expect, it } from 'vitest'
import type { TownRange } from '../../generated/contracts'
import { rangeOf } from '../../../tests/fixtures/town-range'
import { createWorldStandIn, worldCatalog } from '../../../tests/fixtures/world'
import { GAMES, gamesIn, gameSign, isGame } from './town-range'

const RANGE: TownRange = {
  percent: 33, cleared: { done: 3, all: 6, percent: 10, most: 20 }, improvements: { done: 0, all: 14, percent: 0, most: 28 },
  places: [
    { role: 'cafe', state: 'stuck', percent: 10, price: null }, { role: 'gym', state: 'open', percent: 10, price: null }, { role: 'garden', state: 'open', percent: 10, price: null },
    { role: 'workshop', state: 'open', percent: 3, price: null }, { role: 'home', state: 'lot', percent: 3, price: 60 },
  ],
}

it('has a sign for every place that somebody can go into to play, and for no other', () => {
  expect(gamesIn(RANGE)).toEqual(['gym', 'garden'])
  expect(gamesIn({ ...RANGE, places: [] })).toEqual([])
  // Nobody has been there yet.
  expect(gamesIn(null)).toEqual([])
  expect(new Set(GAMES.map(gameSign)).size).toBe(GAMES.length)
  // A post on the board is about many things.
  expect(['gym', 'cafe', 'rescue', 'constructor'].map(isGame)).toEqual([true, true, false, false])
})

/// The stand-in has to say what the core says: these are the numbers of native/src/world/tests/ranging.rs.
it('is worked out for the previews as it is in the app', () => {
  const [asleep, awake] = [{ asleep: true }, { asleep: true, tiers: { cafe: 1 } }].map(more => rangeOf(createWorldStandIn({ villages: ['oaxaca-valley'], ...more }).snapshot.villages[0], worldCatalog))
  expect([asleep.cleared.done, asleep.cleared.all, asleep.percent]).toEqual([0, 15, 0])
  // Every plot has a house on it here, so nobody can build a gym.
  expect(asleep.places.map(({ role, state }) => `${role}: ${state}`)).toEqual(['cafe: stuck', 'garden: stuck', 'workshop: stuck', 'home: stuck'])
  expect([awake.cleared.done, awake.percent]).toEqual([3, 14])
})
