/** How much of a scene something laid over it hides, measured in from each side and
 * up from its foot. The camera keeps its subject in what is left. */
export interface Covered {
  left: number
  right: number
  bottom: number
  /** Nothing of the scene can be seen. */
  whole?: boolean
}
export const NOTHING_COVERED: Covered = { left: 0, right: 0, bottom: 0 }
