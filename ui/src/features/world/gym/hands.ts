/** Which lines are on the punches at the bag. After every few combinations there are six others, out of everything that was picked
 * for the bout. What did not land comes back, but not at once: a line is learned better when something else was said in between
 * [@karpicke_roediger2007_expanding]. */

/** So many combinations are called with the same lines: by the third one a number alone is enough. */
export const COMBOS_PER_HAND = 3

export interface Hands {
  /** What is on the punches now, by its place among everything there is. */
  readonly hand: readonly number[]
  /** What comes after that, as far as one can tell now. */
  readonly ahead: readonly number[]
  /** So many words there are on these punches together. */
  words: (punches: readonly number[]) => number
  /** Puts six others there. */
  deal: () => void
  /** It did not land, so it is to come once more. */
  missed: (item: number) => void
  /** Has something back on the punches that it was on before. */
  put: (places: readonly number[], items: readonly number[]) => void
}

/** So many lines a bout can have use for. */
export const linesFor = (punches: number, combos: number): number => punches * Math.ceil(combos / COMBOS_PER_HAND)

/** `lengths` are the words of each line, one line after the other. */
export function createHands(lengths: readonly number[], punches: number, changes: boolean): Hands {
  const coming = lengths.map((_, item) => item), gone: number[] = [], again = new Set<number>()
  let hand = coming.splice(0, punches)
  return {
    get hand() { return hand },
    get ahead() { return [...coming, ...gone].slice(0, punches) },
    words: call => call.reduce((sum, punch) => sum + (lengths[hand[punch]] ?? 0), 0),
    deal() {
      if (!changes) return
      const before = hand, next = new Set<number>()
      // Once everything had its turn, whatever has waited longest comes up again.
      while (next.size < before.length) { const item = coming.shift() ?? gone.shift(); if (item === undefined) break; next.add(item) }
      const fresh = [...next], stay = before.filter(item => !next.has(item))
      hand = before.map((item, place) => fresh[place] ?? (stay.includes(item) ? stay.splice(stay.indexOf(item), 1)[0] : stay.pop()!))
      gone.push(...before.filter(item => !hand.includes(item) && !coming.includes(item)))
    },
    missed(item) {
      if (!changes || again.has(item)) return
      again.add(item)
      for (const where of [coming, gone]) { const at = where.indexOf(item); if (at >= 0) where.splice(at, 1) }
      // One hand passes before it is back. By now that may be the one that is there.
      coming.splice(Math.min(coming.length, hand.includes(item) ? punches : 0), 0, item)
    },
    put(places, back) { hand = hand.map((item, place) => { const at = places.lastIndexOf(place); return at < 0 ? item : back[at] }) },
  }
}
