import type { View } from '../art/skeleton'

/** How Skelly stands in a picture of the gym. While one plays the picture is low: there he is large, and its lower edge cuts him off at
 * the knees. Where it is high one steps back until all of him is there, but never so far that he gets small. Between the two he keeps
 * his size, and the panel goes over his legs, so that nothing jumps while somebody drags it. */

/** Up to so high a picture is low, in CSS pixels, and up to such a share of its width. */
const [LOW, FLAT] = [300, 0.55]
/** How large he is at least, as a share of the largest that he can be. */
const LEAST = 0.75
/** So much floor there is before his feet, in pixels of the picture, where there is room for them. */
const BEFORE = 5

export interface Needs {
  /** The largest that he can be, in pixels to the meter, for each pixel of the height and of the width that there is. */
  tall: number
  wide: number
  /** How much of that he is while the picture is low. */
  near: number
  /** What has to be seen over the middle of his chest: so many pixels, which belong to something else, and under them so many meters. */
  over: readonly (readonly [pixels: number, meters: number])[]
  /** How far under the middle of his chest the floor is that he stands on. */
  floor: number
}
/** The size of a picture in pixels of its own, and how many CSS pixels there are to one of them. */
export interface Size { width: number; height: number; unit: number }

/** How large he is, in pixels to the meter, and in which row the middle of his chest is. */
export function standsIn({ width, height, unit }: Size, { tall, wide, near, over, floor }: Needs): { scale: number; y: number } {
  const largestAt = (high: number) => Math.min(high * tall, width * wide), largest = largestAt(height), close = largest * near
  const whole = Math.min(...over.map(([pixels, meters]) => (height - pixels - BEFORE) / (meters + floor)))
  const far = Math.max(largest * LEAST, Math.min(close, whole))
  const scale = Math.min(close, Math.max(far, largestAt(Math.min(LOW / unit, width * FLAT)) * near))
  // Where there is more room than he needs, it is over his head.
  return { scale, y: Math.round(Math.max(...over.map(([pixels, meters]) => pixels + meters * scale), height - BEFORE - floor * scale)) }
}
/** What flies in a picture goes on from where it was beside him when the picture gets another size. */
export const carried = <Thing extends { x: number; y: number }>(things: readonly Thing[], from: View, to: View): Thing[] =>
  things.map(one => ({ ...one, x: to.x + (one.x - from.x) * to.scale / from.scale, y: to.y + (one.y - from.y) * to.scale / from.scale }))
