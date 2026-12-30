import { useState } from 'react'

/** So many lines are looked at after a round, and no list has to be gone through for that. */
const FEW = 3
/** From here on, in CSS pixels, the list stands beside the picture and not under it. */
const BESIDE_PX = 900

/** The first few of many lines, and what brings the rest of them. For a single one that is left nobody has to press. `beside` is how many
 * there can be where the list has the whole height, for lines of a word or two. */
export function useFew<L>(lines: readonly L[], beside = FEW): { lines: readonly L[]; onMore?: () => void } {
  const [all, setAll] = useState(false), many = innerWidth >= BESIDE_PX ? beside : FEW
  return all || lines.length <= many + 1 ? { lines } : { lines: lines.slice(0, many), onMore: () => setAll(true) }
}
