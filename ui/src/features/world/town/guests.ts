import type { LocalPhrases, Phrase } from '../../../domain/world/phrasebook'
import type { PersonLook, VillageView } from '../../../generated/contracts'

/** The people at the café's tables. They are from other places: with the brambles gone, the road is open
 * again, and people learn each other's languages. Who is there today is up to native/src/world/guests.rs, and they
 * are among the people of the village as long as they are. */

/** Somebody at a table, by the chair they have. The first two sit together. */
export interface Sitting { id: string; seat: number; look: PersonLook }

/** Whoever sits at the tables of a place, first the ones by the counter. */
export const guestsIn = (village: VillageView, slotId: string): Sitting[] => village.npcs
  .flatMap(({ id, slotId: home, look, guest }) => guest && home === slotId ? [{ id, seat: guest.seat, look }] : [])
  .sort((one, other) => one.seat - other.seat)

/** Guests change at night: so many hours after midnight, by the learner's clock (see `DAY` in the core). */
const NIGHT_MS = 4 * 3_600_000
/** The day that somebody is a guest for. */
export const guestDay = (now: Date): string => new Date(now.getTime() - NIGHT_MS).toDateString()

/** What guests say to each other: a line and what comes back, in phrases of the phrasebook, so that
 * whoever listens hears the words they are learning. */
const EXCHANGES = [
  ['how-are-you', 'im-fine'], ['i-like-it', 'very-good'], ['here-you-are', 'thank-you'], ['what-is-this', 'chocolate'], ['how-much', 'four'],
  ['with-milk', 'with-sugar'], ['nice-to-meet-you', 'thank-you'], ['see-you-tomorrow', 'goodbye'],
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
