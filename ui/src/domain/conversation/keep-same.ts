/** The same value again as far as nothing in it has changed. A conversation arrives as a whole with every step that is
 * taken in it, and whatever goes by identity has nothing to do for the messages that are as they were. */
export function keepSame<T>(before: unknown, now: T): T {
  if (Object.is(before, now)) return now
  if (typeof before !== 'object' || typeof now !== 'object' || before === null || now === null) return now
  if (Array.isArray(before) !== Array.isArray(now)) return now
  if (Array.isArray(now)) {
    const old = before as unknown[]
    const kept = now.map((item, at) => keepSame(old[at], item))
    return (kept.length === old.length && kept.every((item, at) => Object.is(item, old[at])) ? before : kept) as T
  }
  if (Object.getPrototypeOf(now) !== Object.prototype || Object.getPrototypeOf(before) !== Object.prototype) return now
  const old = before as Record<string, unknown>, fresh = now as Record<string, unknown>
  const names = Object.keys(fresh)
  let same = names.length === Object.keys(old).length
  const kept: Record<string, unknown> = {}
  for (const name of names) {
    kept[name] = keepSame(old[name], fresh[name])
    same &&= Object.is(kept[name], old[name]) && Object.hasOwn(old, name)
  }
  return (same ? before : kept) as T
}

/** A list whose entries are kept already: the old one if it holds the very same. */
export const keepList = <T>(before: readonly T[] | undefined, now: T[]): T[] =>
  before && before.length === now.length && now.every((item, at) => item === before[at]) ? before as T[] : now
