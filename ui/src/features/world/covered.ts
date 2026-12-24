/** How much of a scene something laid over it hides, measured in from each side and
 * up from its foot. The camera keeps its subject in what is left. */
export interface Covered {
  left: number
  right: number
  bottom: number
  /** What is left is a strip beside a window that takes nearly everything. It has room for two
   * people standing next to each other, and for nothing else. */
  strip?: boolean
}
export const NOTHING_COVERED: Covered = { left: 0, right: 0, bottom: 0 }
