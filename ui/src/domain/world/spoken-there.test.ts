import { expect, it } from 'vitest'
import { amongThemselves, everybodyAt, talkableAt } from './spoken-there'

const OPEN = ['english', 'spanish', 'russian', 'arabic']
const [NAIROBI, NAIVASHA, MOSCOW, OAXACA] = [[-1.29, 36.82], [-0.77, 36.35], [55.75, 37.62], [17.06, -96.72]] as const

it('talks in whatever of a place the app can talk in', () => {
  expect(talkableAt(...NAIROBI, OPEN)).toEqual([])
  expect(talkableAt(...MOSCOW, OPEN)).toEqual(['russian'])
  expect(talkableAt(...MOSCOW, ['spanish'])).toEqual([])
  // Zapotec comes first there, and the app does not know it.
  expect(talkableAt(...OAXACA, OPEN)).toEqual(['spanish'])
})

it('has somebody for everybody at the South Pole, and at each station what its people brought along', () => {
  expect(talkableAt(-90, 0, OPEN)).toEqual(OPEN)
  expect(amongThemselves(-90, 0, 'arabic', OPEN)).toBeNull()
  expect([everybodyAt(-90), everybodyAt(-78.46)]).toEqual([true, false])
  // Vostok, and the island where nine countries are neighbors.
  expect(talkableAt(-78.46, 106.84, OPEN)).toEqual(['russian'])
  expect(talkableAt(-62.2, -58.93, OPEN)).toEqual(['spanish', 'russian'])
})

it('names what people speak among themselves only where they talk with the learner in something else', () => {
  expect(amongThemselves(...OAXACA, 'spanish', OPEN)).toBeNull()
  expect(amongThemselves(...NAIVASHA, 'english', OPEN)).toBeNull()
  const nairobi = amongThemselves(...NAIROBI, 'spanish', OPEN)!
  expect([nairobi.tongues[0].own, nairobi.supported]).toEqual(['Kiswahili', false])
})

it('tells a language that the app has learned since from one that it does not know', () => {
  expect(amongThemselves(...MOSCOW, 'spanish', OPEN)).toMatchObject({ supported: true })
  expect(amongThemselves(...MOSCOW, 'spanish', ['spanish'])).toMatchObject({ supported: false })
})
