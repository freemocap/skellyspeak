/** Where everybody is on the square, worked out from how large its picture is and how many people it has to have room for. They stand on
 * broad steps, each row behind the edge of its own, and whoever is looking for somebody stands in front of them: at the left where there
 * is more room across, and below where there is more of it up and down. Everything is measured in pixels of the picture, each of which is
 * as many whole pixels of the screen as there can be. */

/** Somebody is so wide and so high, from the hair to the chest. */
export const BODY = 64

export interface Place { x: number; row: number }
export interface Layout {
  width: number
  height: number
  /** How large a pixel of the picture is on the page. */
  unit: { x: number; y: number }
  /** The upper edge of each step, beginning with the one farthest back. Whoever stands on it can be seen from there up. */
  edges: readonly number[]
  /** How high the face of a step is. */
  riser: number
  /** From row to row, beginning at the back, and from left to right. */
  places: readonly Place[]
  /** Whoever is looking for somebody stands below all of them. */
  below: boolean
  /** How far neighbors are apart. */
  apart: number
  /** Where whoever is looking for somebody stands, and how far down one sees of them. */
  front: { x: number; foot: number }
  /** Where the houses stand on the ground. */
  ground: number
}

/** How far neighbors are apart: at least, best, and at most. Then the same for the rows, which are only farther apart than is best where
 * there is more height than anybody can use. */
const APART = { least: 58, best: 72, most: 98 }
const ROWS = { least: 70, best: 80, most: 112 }
/** The face of a step, where the rows are close and where they are not. */
const RISER = { least: 6, best: 11 }
/** So much room somebody in front takes at the left, and so much there is under the crowd where they stand below it: at least, and best. */
const ASIDE = 66
const BELOW = { least: BODY + 2, best: BODY + 20, most: BODY + 84 }
/** What there is over the heads at the back, at least and best. */
const AIR = { least: 5, best: 62 }
/** So much more height than it needs is comfortable. What is over that would only be more sky. */
const COMFORT = 120
/** A pixel of the picture is never larger than so many of the page. */
const LARGEST = 4.5
const MOST_ROWS = 4

/** Nobody changes places only because there is a little more or less room: everybody stays where they are as long as they are drawn at
 * least so large, compared with the best there could be. */
const STAYS = 0.7

interface Way { rows: number; across: number; below: boolean }

/** How much room a way of standing takes at least. */
const needs = ({ rows, across, below }: Way, front: boolean) => ({
  width: across * APART.least + (front && !below ? ASIDE : 0) + 4,
  height: AIR.least + BODY + (rows - 1) * ROWS.least + RISER.least + (front && below ? BELOW.least : 0),
})

/** The room is shared out: first the rows get what they like best, then the ground before them, and the town behind has the rest. */
function lay(way: Way, width: number, height: number, front: boolean): Omit<Layout, 'width' | 'height' | 'unit' | 'places' | 'below'> & { left: number; air: number } {
  const { rows, across, below } = way, free = height - needs(way, front).height, spare = Math.max(0, free - COMFORT), under = front && below
  const share = (room: number, much: number) => Math.max(0, Math.min(room, Math.round(much))), between = (least: number, best: number, much: number) => least + share(best - least, much)
  const riser = between(RISER.least, RISER.best, free * 0.12)
  const before = under ? between(BELOW.least, BELOW.best, free * 0.3) + share(BELOW.most - BELOW.best, spare * 0.25) : 0
  const rise = rows > 1 ? between(ROWS.least + riser - RISER.least, ROWS.best, (free - 60) * 0.1 / (rows - 1)) + share(ROWS.most - ROWS.best, spare * 0.28 / (rows - 1)) : 0
  const last = height - before - riser, first = last - (rows - 1) * rise, air = first - BODY
  const left = front && !below ? ASIDE + share(22, (width - needs(way, front).width) * 0.2) : 0
  return {
    edges: Array.from({ length: rows }, (_, nth) => first + nth * rise), riser, apart: Math.min(APART.most, (width - left - 4) / across), left, air,
    front: { x: under ? Math.round(Math.max(BODY / 2 + 4, width * 0.27)) : Math.round(left / 2) - 1, foot: height },
    ground: first - 30 - share(26, (air - AIR.best + 10) * 0.35),
  }
}

/** How well everybody stands that way: with room at their sides, and with something to see of the town. */
function pleases({ apart, air }: { apart: number; air: number }): number {
  const { least, best } = APART
  return Math.min(1, (apart - least + 8) / (best - least + 8)) + Math.min(1, air / AIR.best) * 0.8 - Math.max(0, apart - best * 1.3) / best
}

/** `front` is whether somebody will stand there who is looking for one of them, and `now` how the same people stand already. */
export function layOut({ wide, high, ratio }: { wide: number; high: number; ratio: number }, many: number, front: boolean, now?: Pick<Layout, 'edges' | 'below'>): Layout {
  const ways = Array.from({ length: Math.min(MOST_ROWS, Math.max(1, many)) }, (_, nth) => nth + 1).flatMap(rows => [false, true].map(below => ({ rows, across: Math.ceil(many / rows), below })))
    // In front is below where the picture is high, and at the left where it is wide.
    .filter(({ below }) => front ? below ? high > wide * 0.8 : wide > high : !below)
  const sizeAt = (scale: number) => ({ width: Math.max(1, Math.ceil(wide * ratio / scale)), height: Math.max(1, Math.ceil(high * ratio / scale)) })
  /** The largest scale at which one of them has room, and which of them have it then. */
  const largest = (among: readonly Way[]): { scale: number; fits: readonly Way[] } => {
    for (let scale = Math.max(1, Math.floor(LARGEST * ratio)); scale >= 1; scale -= 1) {
      const { width, height } = sizeAt(scale), fits = among.filter(way => { const least = needs(way, front); return least.width <= width && least.height <= height })
      if (fits.length > 0) return { scale, fits }
    }
    return { scale: 1, fits: [] }
  }
  const free = largest(ways), same = largest(now ? ways.filter(({ rows, below }) => rows === now.edges.length && below === now.below) : [])
  const { scale, fits } = same.fits.length > 0 && same.scale >= free.scale * STAYS ? same : free, { width, height } = sizeAt(scale)
  const laid = (fits.length > 0 ? fits : ways).map(way => ({ way, ...lay(way, width, height, front) }))
  const { way, left, air: _, ...best } = laid.reduce((one, other) => pleases(other) > pleases(one) ? other : one)
  return { width, height, unit: { x: wide / width, y: high / height }, ...best, below: way.below, places: placesIn(way, many, left, width, best.apart) }
}

/** The rows at the back have one more where it does not come out even, and all of them stand in the middle of their step. */
function placesIn({ rows }: Way, many: number, left: number, width: number, apart: number): Place[] {
  const middle = left + (width - left) / 2, places: Place[] = []
  for (let row = 0; row < rows; row += 1) {
    const here = Math.floor(many / rows) + (row < many % rows ? 1 : 0), loose = Math.min(5, Math.max(0, (width - left - 4 - here * apart) / 2), Math.max(0, (apart - APART.best) / 2))
    // Two rows are not quite in line, like people who stand where they like.
    for (let nth = 0; nth < here; nth += 1) places.push({ x: Math.round(middle + (nth - (here - 1) / 2) * apart + (rows > 1 ? (row % 2 ? loose : -loose) : 0)), row })
  }
  return places
}
