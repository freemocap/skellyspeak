/** Where a window over the village may stand. All of it is in CSS pixels. */
export interface Box { left: number; top: number; width: number; height: number }
/** Which side or corner is being pulled: n, s, e and w, as on a map. */
export type Edge = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw'
export const EDGES: readonly Edge[] = ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw']

/** Spaces narrower than this are a phone's. The conversation takes all of it there, but for a
 * strip of the village along the side that shows who is talking. */
export const NARROW = 600
const STRIP = { share: 0.17, least: 58, most: 96 }
/** Smaller than this, nothing can be read in it. */
const LEAST = { width: 360, height: 330 }
/** Wider than this, lines get too long to follow. */
const MOST = 1240

const clamp = (value: number, least: number, most: number) => Math.min(Math.max(least, most), Math.max(least, value))
const right = (box: Box) => box.left + box.width
const bottom = (box: Box) => box.top + box.height

/** Where it stands until somebody moves it. The conversation is what they came for, so it
 * takes most of the space and leaves a slice of the village beside it. `mirrored` puts it on
 * the other side. */
export function standing(space: Box, mirrored = false): Box {
  if (space.width < NARROW) {
    const strip = clamp(Math.round(space.width * STRIP.share), STRIP.least, STRIP.most)
    return { ...space, width: space.width - strip, left: mirrored ? space.left : space.left + strip }
  }
  const width = Math.min(space.width, clamp(Math.round(space.width * 0.66), 560, MOST))
  return { top: space.top, height: space.height, width, left: mirrored ? space.left : right(space) - width }
}

/** The nearest box to this one that fits. */
export function fitted(box: Box, space: Box): Box {
  const width = Math.min(space.width, Math.max(LEAST.width, box.width))
  const height = Math.min(space.height, Math.max(LEAST.height, box.height))
  return { width, height, left: clamp(box.left, space.left, right(space) - width), top: clamp(box.top, space.top, bottom(space) - height) }
}

/** Carried by its top. */
export const moved = (box: Box, x: number, y: number, space: Box): Box => fitted({ ...box, left: box.left + x, top: box.top + y }, space)

/** Pulled at a side or a corner. The sides across from it stay where they are. */
export function pulled(box: Box, edge: Edge, x: number, y: number, space: Box): Box {
  let { left, top } = box
  let [far, low] = [right(box), bottom(box)]
  const [wide, high] = [Math.min(LEAST.width, space.width), Math.min(LEAST.height, space.height)]
  if (edge.includes('w')) left = clamp(left + x, space.left, far - wide)
  if (edge.includes('e')) far = clamp(far + x, left + wide, right(space))
  if (edge.includes('n')) top = clamp(top + y, space.top, low - high)
  if (edge.includes('s')) low = clamp(low + y, top + high, bottom(space))
  return { left, top, width: far - left, height: low - top }
}

/** A box in shares of the space it is in, which is how it is remembered: it then keeps its
 * place when the app's own window has another size. */
export type Place = readonly [left: number, top: number, width: number, height: number]
export const placeOf = (box: Box, space: Box): Place =>
  [(box.left - space.left) / space.width, (box.top - space.top) / space.height, box.width / space.width, box.height / space.height]
export const boxOf = ([left, top, width, height]: Place, space: Box): Box =>
  fitted({ left: space.left + left * space.width, top: space.top + top * space.height, width: width * space.width, height: height * space.height }, space)

/** What a window leaves of a view, as how much is hidden from its left, its right and its
 * foot, so that what remains is the roomiest part beside or above it. Beside it that may be a
 * `strip`, with room for two people and nothing else. Nothing counts as hidden where not even
 * that remains to look at. */
export function hiddenBy(box: Box, view: Box): { left: number; right: number; bottom: number; strip: boolean } {
  const free = [
    { area: (box.left - view.left) * view.height, across: box.left - view.left, hides: { left: 0, right: right(view) - box.left, bottom: 0 } },
    { area: (right(view) - right(box)) * view.height, across: right(view) - right(box), hides: { left: right(box) - view.left, right: 0, bottom: 0 } },
    { area: (box.top - view.top) * view.width, across: box.top - view.top, hides: { left: 0, right: 0, bottom: bottom(view) - box.top } },
  ].filter(({ across, hides }) => across >= (hides.bottom > 0 ? 90 : 48)).sort((a, b) => b.area - a.area)[0]
  if (!free) return { left: 0, right: 0, bottom: 0, strip: false }
  return { ...free.hides, strip: free.hides.bottom === 0 && free.across < 130 }
}
