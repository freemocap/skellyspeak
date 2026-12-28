import { taughtBy } from './languages'
import { heardAt, type Tongue } from './tongues'

/** At the South Pole people of all countries work side by side, and somebody speaks what the visitor does. */
export const everybodyAt = (lat: number): boolean => lat < -89.5

/** What of the languages of a place the app can talk in, strongest first. */
export const talkableAt = (lat: number, lon: number, open: readonly string[]): string[] =>
  everybodyAt(lat) ? [...open] : heardAt(lat, lon).flatMap(({ code }) => taughtBy(code) ?? []).filter(id => open.includes(id))

/** What people at a place speak among themselves, and whether the app can talk in it. Null where they talk with
 * the learner in a language of their own. */
export function amongThemselves(lat: number, lon: number, talked: string, open: readonly string[]): { tongues: readonly Tongue[]; supported: boolean } | null {
  const tongues = heardAt(lat, lon)
  if (everybodyAt(lat) || tongues.length === 0 || tongues.some(({ code }) => taughtBy(code) === talked)) return null
  return { tongues, supported: talkableAt(lat, lon, open).length > 0 }
}
