import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, it } from 'vitest'
import { parse } from 'yaml'
import { amongThemselves, everybodyAt, standInFor, talkableAt, talkedWith } from './spoken-there'

const OPEN = ['english', 'spanish', 'russian', 'arabic']
const [NAIROBI, TEHRAN, MOSCOW, OAXACA] = [[-1.29, 36.82], [35.69, 51.39], [55.75, 37.62], [17.06, -96.72]] as const
const regions = parse(readFileSync(resolve(import.meta.dirname, '../../../../content/world/world-regions.yaml'), 'utf8')) as { open_languages: string[] }

it('talks in whatever of a place the app can talk in', () => {
  expect(talkableAt(...TEHRAN, OPEN)).toEqual([])
  expect(talkableAt(...NAIROBI, OPEN)).toEqual(['english'])
  expect(talkableAt(...MOSCOW, OPEN)).toEqual(['russian'])
  expect(talkableAt(...MOSCOW, ['spanish'])).toEqual([])
  // Zapotec comes first there, and the app does not know it.
  expect(talkableAt(...OAXACA, OPEN)).toEqual(['spanish'])
})

it('has somebody for everybody at the South Pole, and at each station what its people brought along', () => {
  expect(talkableAt(-90, 0, OPEN)).toEqual(OPEN)
  expect(talkedWith(-90, 0, OPEN, ['arabic'])).toEqual({ id: 'arabic', theirs: true })
  expect(amongThemselves(-90, 0, 'arabic', OPEN)).toBeNull()
  expect([everybodyAt(-90), everybodyAt(-78.46)]).toEqual([true, false])
  // Vostok, and the island where nine countries are neighbors.
  expect(talkableAt(-78.46, 106.84, OPEN)).toEqual(['russian'])
  expect(talkableAt(-62.2, -58.93, OPEN)).toEqual(['spanish', 'russian'])
})

it('talks in one of the learner’s own only where that is spoken', () => {
  // Hong Kong hears Cantonese, Mandarin and English.
  const hongKong = (own: string[]) => talkedWith(22.3, 114.17, regions.open_languages, own)?.id
  expect([hongKong([]), hongKong(['spanish', 'english']), hongKong(['spanish'])]).toEqual(['cantonese', 'english', 'cantonese'])
  expect(talkedWith(...TEHRAN, regions.open_languages, ['spanish'])).toEqual(talkedWith(...TEHRAN, regions.open_languages, []))
})

it('lets the nearest language stand in for one that is missing: next door, or related, or both', () => {
  const missing: Record<string, string> = {
    fa: 'urdu', ps: 'urdu', pa: 'urdu', mr: 'hindi', gu: 'hindi', ne: 'hindi', ta: 'malayalam', as: 'bengali',
    az: 'turkish', tk: 'turkish', uz: 'russian', kk: 'russian', hy: 'russian', ka: 'russian', lt: 'russian',
    ku: 'arabic', he: 'arabic', am: 'arabic', so: 'arabic', sq: 'macedonian', sl: 'bosnian-croatian-serbian', is: 'danish',
    km: 'vietnamese', lo: 'thai', my: 'thai', jv: 'indonesian', tl: 'english', sw: 'english', ha: 'english', mg: 'french', qu: 'spanish',
  }
  expect(Object.fromEntries(Object.keys(missing).map(code => [code, standInFor(code, regions.open_languages)]))).toEqual(missing)
  // Everybody can be talked with, however few languages are ready.
  expect(standInFor('fa', ['spanish'])).toBe('spanish')
  expect(standInFor('fa', [])).toBeNull()
})

it('names what people speak among themselves only where they talk with the learner in something else', () => {
  expect(amongThemselves(...OAXACA, 'spanish', OPEN)).toBeNull()
  expect(amongThemselves(...NAIROBI, 'english', OPEN)).toBeNull()
  const tehran = amongThemselves(...TEHRAN, 'arabic', OPEN)!
  expect([tehran.tongues[0].own, tehran.supported]).toEqual(['فارسی', false])
})

it('tells a language that the app has learned since from one that it does not know', () => {
  expect(amongThemselves(...MOSCOW, 'spanish', OPEN)).toMatchObject({ supported: true })
  expect(amongThemselves(...MOSCOW, 'spanish', ['spanish'])).toMatchObject({ supported: false })
})
