import { hash2, seedFrom } from '../../../domain/world/noise'
import { seatsIn, type RoomRole } from '../../../domain/world/interior'
import type { LocalPhrases, Phrase } from '../../../domain/world/phrasebook'
import type { Resident, VillageBuildingView, VillageView, WorldCatalog } from '../../../generated/contracts'
import { regionOf } from '../residents'

/** The people at the café's tables. They are from other villages: with the thorns gone, the road is
 * open again, and people learn each other's languages. The more there is to the café, the more of them
 * come. */

/** How many come to a café of the first tier, and how many more with each one after it. */
const [FIRST, MORE] = [4, 1]
/** How many of them come from where the language of the village is spoken. They have the first table. */
const AT_HOME_IN_IT = 2
/** How long the same people stay. */
const STAY_MS = 45 * 60_000

/** Whoever sits there now, first the ones at the table by the counter. */
export function guestsAt(role: RoomRole, building: VillageBuildingView, village: VillageView, catalog: WorldCatalog, now: Date): Resident[] {
  const places = Math.min(seatsIn(role), FIRST + MORE * (building.tier - 1))
  if (places <= 0) return []
  const here = regionOf(catalog, village).id
  const turn = seedFrom(village.id) % 1000 + Math.floor(now.getTime() / STAY_MS)
  const { regions } = catalog.regions
  const byChance = (one: { order: number }, other: { order: number }) => one.order - other.order
  const from = (speak: boolean) => regions.flatMap((region, row) => region.id === here || (region.default_language === village.languageId) !== speak ? []
    : region.residents.map((person, column) => ({ person, order: hash2(row * 31 + column, turn, 9) })).sort(byChance)
      // The first from every place come before the second from any, so that they are from all over.
      .map(({ person, order }, nth) => ({ person, order: order + nth }))).sort(byChance).map(({ person }) => person)
  const neighbors = from(true).slice(0, AT_HOME_IN_IT)
  return [...neighbors, ...from(false)].slice(0, places)
}

/** What guests say to each other: a line and what comes back, in phrases of the phrasebook, so that
 * whoever listens hears the words they are learning. */
const EXCHANGES = [
  ['how-are-you', 'im-fine'], ['i-like-it', 'very-good'], ['here-you-are', 'thank-you'], ['who-is-it', 'i-dont-know'], ['how-much', 'four'],
  ['hot', 'slowly'], ['what-is-this', 'chocolate'], ['with-milk', 'with-sugar'], ['nice-to-meet-you', 'thank-you'], ['see-you-tomorrow', 'see-you-later'],
] as const

export interface Remark { guest: number; phrase: Phrase }

/** The `nth` thing to be heard in a room with so many guests. The first two sit together and talk with
 * each other; whoever is alone has something to say to the waiter. */
export function remark(nth: number, guests: number, phrases: LocalPhrases): Remark | null {
  const [first, second] = EXCHANGES[Math.floor(nth / 2) % EXCHANGES.length]
  const answers = nth % 2 === 1
  // Two tables are taken by two people each once there are five of them.
  const pair = guests > 4 && Math.floor(nth / 2) % 2 === 1 ? 3 : 0
  const guest = guests < 2 ? 0 : pair + Number(answers)
  const phrase = phrases.phrase(answers ? second : first)
  return phrase ? { guest, phrase } : null
}

/** What a guest says when the learner walks up to them. */
const GREETINGS = ['nice-to-meet-you', 'very-good', 'how-are-you', 'i-like-it', 'welcome', 'thank-you'] as const
export const greetingOf = (guest: number, phrases: LocalPhrases): Phrase | undefined => phrases.phrase(GREETINGS[guest % GREETINGS.length])
