import type { useI18n } from '../../components/localization/i18n'
import type { LocationRole, TownRange } from '../../generated/contracts'
import type { GlyphName } from './art/glyphs'

/** What stands in a town that matters from outside: the places with a game in them, and how much farther the town reaches by
 * all that is cleared and built there. The core works both out; see native/src/world/range.rs. */

type Say = ReturnType<typeof useI18n>

const SIGNS = { cafe: 'cup', gym: 'barbell', garden: 'can' } as const satisfies Partial<Record<LocationRole, GlyphName>>
/** A place that somebody goes into to play. */
export type GameRole = keyof typeof SIGNS
export const GAMES = Object.keys(SIGNS) as readonly GameRole[]
/** Also of what a post on the board is about, which can be many other things. */
export const isGame = (kind: string): kind is GameRole => Object.hasOwn(SIGNS, kind)
export const gameSign = (role: GameRole): GlyphName => SIGNS[role]

const NONE: readonly GameRole[] = []
/** The games of a town that one can go into now. */
export const gamesIn = (range: TownRange | null | undefined): readonly GameRole[] =>
  range?.places.flatMap(({ role, state }) => state === 'open' && isGame(role) ? [role] : []) ?? NONE

/** What each kind of place is called. */
export const placeNames = (tr: Say): Readonly<Record<LocationRole, string>> => ({
  welcome: tr('Welcome center'), plaza: tr('Town square'), shop: tr('Shop'), home: tr('Cottage'), workshop: tr('Workshop'),
  cafe: tr('Café'), gym: tr('Gym'), garden: tr('Garden'), camp: tr('Wilderness camp'), lot: tr('Empty lot'),
})

/** So much more, in percent. */
export const more = (tr: Say, percent: number): string => tr.number(percent / 100, { style: 'percent', signDisplay: 'always' })
