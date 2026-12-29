import families from './families.json'
import { codeOf, taughtBy } from './languages'
import { heardAt, TONGUES, wayTo, type Tongue } from './tongues'

/** At the South Pole people of all countries work side by side, and somebody speaks what the visitor does. */
export const everybodyAt = (lat: number): boolean => lat < -89.5

/** What of the languages of a place the app can talk in, strongest first. */
export const talkableAt = (lat: number, lon: number, open: readonly string[]): string[] =>
  everybodyAt(lat) ? [...open] : heardAt(lat, lon).flatMap(({ code }) => taughtBy(code) ?? []).filter(id => open.includes(id))

/** What it is to a language that ends here, in kilometers: one heard here is nearer, one from beyond is farther. */
const NEXT_DOOR = 300
/** Each ancestor that two languages have in common after the oldest one brings them this much nearer. */
const KIN = 2 / 3

const ancestors = families as Record<string, readonly string[] | undefined>
function inCommon(one: string, other: string): number {
  const [a, b] = [ancestors[one] ?? [], ancestors[other] ?? []]
  const parting = a.findIndex((name, nth) => name !== b[nth])
  return parting < 0 ? a.length : parting
}

const found = new Map<string, string | null>()
/** Which of the app's languages stands in for one that it does not have: the nearest, by how far apart the two are
 * spoken and by how closely they are related. What the learner practices has no say in it. */
export function standInFor(code: string, open: readonly string[]): string | null {
  const key = [code, ...open].join()
  const known = found.get(key)
  if (known !== undefined) return known
  const homes = TONGUES.filter(tongue => tongue.code === code).flatMap(({ from }) => from)
  let [best, least]: [string | null, number] = [null, Infinity]
  for (const id of open) {
    const other = codeOf(id)
    if (!other) continue
    const way = homes.reduce((sum, { at, reach, strength }) => {
      const { much, off } = wayTo(other, at)
      return sum + reach * reach * strength * (NEXT_DOOR * (1 - much) + off)
    }, 0) * KIN ** Math.max(0, inCommon(code, other) - 1)
    if (way < least) [best, least] = [id, way]
  }
  found.set(key, best)
  return best
}

/** What people at a place talk with the learner: one of the learner's own if it is spoken there, or else what is
 * heard there most of all that the app can talk in, or else what stands in for it. */
export function talkedWith(lat: number, lon: number, open: readonly string[], own: readonly string[]): { id: string; theirs: boolean } | null {
  const spoken = talkableAt(lat, lon, open)
  const theirs = own.find(id => spoken.includes(id)) ?? spoken[0]
  if (theirs) return { id: theirs, theirs: true }
  const most = heardAt(lat, lon)[0]
  const other = most ? standInFor(most.code, open) : null
  return other ? { id: other, theirs: false } : null
}

/** What people at a place speak among themselves, and whether the app can talk in it. Null where they talk with
 * the learner in a language of their own. */
export function amongThemselves(lat: number, lon: number, talked: string, open: readonly string[]): { tongues: readonly Tongue[]; supported: boolean } | null {
  const tongues = heardAt(lat, lon)
  if (everybodyAt(lat) || tongues.length === 0 || tongues.some(({ code }) => taughtBy(code) === talked)) return null
  return { tongues, supported: talkableAt(lat, lon, open).length > 0 }
}
