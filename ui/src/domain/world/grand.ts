import type { Tile } from './route'
import type { Ground, Plot } from './town'

/** Where the building that the whole world knows stands in its city: as large as there is room for, as near
 * to the square as that allows, and in front of nothing that anybody lives in. */

/** What it takes in tiles, from side to side and up from its foot, and how much smaller than it could be that is. */
export interface Grand { wide: number; high: number; share: number }
/** `x` and `y` are the tile before the middle of it. */
export interface Stood extends Tile, Grand {}

interface Land { width: number; height: number; ground: readonly Ground[]; /** Where houses and their yards are. */ reserved: Uint8Array; plots: readonly Plot[]; plaza: Tile }

/** What there is to see of each place, around its door. */
const SEEN: Readonly<Record<string, { half: number; above: number; below: number }>> = { plaza: { half: 7, above: 5, below: 5 }, garden: { half: 5, above: 5, below: 1 } }
const HOUSE = { half: 3, above: 5, below: 1 }
const SOLID = 2
/** How many tiles farther from the square it may be to stand there in its full size. */
const WORTH = 22

export const leftOf = ({ x, wide }: Pick<Stood, 'x' | 'wide'>): number => x - Math.floor(wide / 2)

export function placeGrand(sizes: readonly Grand[], { width, height, ground, reserved, plots, plaza }: Land): Stood | null {
  const dry = (x: number, y: number) => x >= 0 && x < width && y < height && (y < 0 || (!reserved[y * width + x] && !['water', 'cliff', 'stairs', 'dock', 'plaza'].includes(ground[y * width + x])))
  const seen = plots.map(({ archetypeId, door }) => { const { half, above, below } = SEEN[archetypeId] ?? HOUSE; return { left: door.x - half, right: door.x + half, top: door.y - above, bottom: door.y + below } })
  let best: Stood | null = null, most = -Infinity
  for (const size of sizes) for (let y = 1; y < height - 2; y += 1) for (let x = Math.ceil(size.wide / 2); x < width - size.wide / 2; x += 1) {
    const left = leftOf({ x, wide: size.wide }), right = left + size.wide - 1, score = size.share * WORTH - Math.hypot(x - plaza.x, y - plaza.y)
    if (score <= most || seen.some(area => left <= area.right && right >= area.left && y - size.high <= area.bottom && y >= area.top)) continue
    let fits = true
    for (let row = y - SOLID; fits && row <= y + 1; row += 1) for (let column = left; column <= right; column += 1) if (!dry(column, row)) { fits = false; break }
    if (fits) { most = score; best = { x, y, ...size } }
  }
  return best
}
