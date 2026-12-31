import type { Spot } from './scene'

/** Everybody in the crowd from row to row, and in each row from the left. Whoever stands higher by less than half of what can be pressed
 * of them is in the same one. */
export function inRows(spots: readonly Spot[]): Spot[] {
  const rows: Spot[][] = []
  for (const spot of [...spots].sort((one, other) => one.y - other.y)) {
    const row = rows.at(-1)
    if (row && spot.y - row[0].y < row[0].height / 2) row.push(spot); else rows.push([spot])
  }
  return rows.flatMap(row => row.sort((one, other) => one.x - other.x))
}

const WAYS: Readonly<Record<string, readonly [number, number]>> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
export const isWay = (key: string) => key in WAYS

/** Whom an arrow key leads to from somebody: along their row, or to whoever is nearest in another one. Nobody has been there yet at
 * first, and then it is the first of them. */
export function toward(spots: readonly Spot[], from: Spot | null, key: string): Spot | undefined {
  if (!from) return inRows(spots)[0]
  const [dx, dy] = WAYS[key], row = from.height / 2
  const far = ({ x, y }: Spot) => { const [across, down] = [x - from.x, y - from.y], along = across * dx + down * dy, aside = Math.abs(dy === 0 ? down : across); return dy === 0 ? along > 1 && aside < row ? along : Infinity : along >= row ? along + 2 * aside : Infinity }
  return spots.filter(spot => spot.person !== from.person && far(spot) < Infinity).sort((one, other) => far(one) - far(other))[0]
}

/** Where a bubble points to: down at the head of whoever speaks, or at their face from beside it. */
export interface Tail { x: number; y: number; beside: boolean }
/** Everybody is drawn alike: so much of their height is over the mouth, and so much of it their hair takes to each side of that. */
const [OVER, ASIDE] = [0.66, 0.34]
/** The place for what somebody says whose mouth is there. Where the crowd stands beside them it is over their head, and where all of the
 * crowd is farther up there is room beside their face. */
export function bubbleAt({ x, y }: { x: number; y: number }, crowd: readonly Spot[]): Tail {
  const tall = crowd[0]?.height ?? 0
  return crowd.every(spot => spot.y + spot.height < y) ? { x: x + tall * ASIDE, y, beside: true } : { x, y: y - tall * OVER, beside: false }
}
