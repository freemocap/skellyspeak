/** Which combination is called next at the bag. It answers to how the ones before came off: a longer one after a clean one, and a
 * shorter one after a slip [@lomas2013challenge]. Within that it is one with punches that have not been thrown for longest. */

/** From here on it was clean, and below that it was a slip. */
const [CLEAN, SLIP] = [90, 65]

export interface Calls {
  /** One of those that `fits` lets through, and where there is none such the shortest. */
  next: (fits: (call: readonly number[]) => boolean) => readonly number[]
  /** So much of the last one that is known came across, of a hundred. */
  came: (score: number) => void
}

/** `all` are the combinations that are trained in boxing, as punches from 0 on. */
export function createCalls(all: readonly (readonly number[])[], random: () => number): Calls {
  if (all.length === 0) throw new Error('There is nothing to call out.')
  const lengths = [...new Set(all.map(({ length }) => length))].sort((one, other) => one - other), thrown = new Map<number, number>()
  let [place, last, nth]: [number, readonly number[] | null, number] = [0, null, 0]
  return {
    next(fits) {
      nth += 1
      let from: (readonly number[])[] = []
      // Nobody is told the same twice in a row, so where there is only one that is so long, a shorter one comes in between.
      for (let at = place; at >= 0 && from.length === 0; at -= 1) from = all.filter(call => call.length === lengths[at] && call !== last && fits(call))
      if (from.length === 0) from = all.filter(call => call.length === lengths[0])
      /** How long ago its punches were thrown, all together. */
      const waited = (call: readonly number[]) => call.reduce((sum, punch) => sum + nth - (thrown.get(punch) ?? 0), 0) / call.length + random() * 1.5
      const call = from.map(one => ({ one, worth: waited(one) })).reduce((best, other) => other.worth > best.worth ? other : best).one
      for (const punch of call) thrown.set(punch, nth)
      last = call
      return call
    },
    came(score) { place = Math.max(0, Math.min(lengths.length - 1, place + (score >= CLEAN ? 1 : score < SLIP ? -1 : 0))) },
  }
}
