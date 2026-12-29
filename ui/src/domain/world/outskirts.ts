import { hash2, noise2 } from './noise'
import type { Thicket } from './thorns'
import { TILE, groundAt, type Ground, type Placed, type Plot, type TownMap } from './town'
import type { Beyond } from './wild'

/** The land around a village, as far as anybody can look from in there. Whatever leaves the village goes on out here: its
 * roads, its river, its shore. Where it is free the country is open, with woods and fields, and only behind a place that
 * is still closed there are brambles, which get thinner with every step. Nobody walks out here. */

/** How large all of it is, village and all, in tiles. On the map it is a little more than five tiles across. */
export const COUNTRY = { width: 110, height: 80 } as const

export interface Country {
  /** How many tiles of it lie to the left of the village, and above it. */
  left: number
  top: number
  /** All of its ground, with the village in the middle. What stands on it is counted from the corner of the village. */
  map: TownMap
  /** 1 on every tile that the brambles have, inside the village as well. */
  held: Uint8Array
  thickets: Thicket[]
}

/** How far a road or a river strays on its way out, in tiles, how soon, and how long one bend is. */
const STRAYS = { most: 8, by: 0.32, bend: 17 }
/** A road out there is so many tiles wide, and leaves a village no wider than that for long. */
const ROAD = { wide: 3, narrows: 4 }
/** Behind an island the sea begins again after so many tiles, and before it the beach. */
const ISLE = { sea: 10, beach: 2.2 }
/** Above the first slope of the mountains there are more of them, one to so many rows, and below a pass as well. */
const TERRACE = 9
/** Fields lie in a pattern of so many tiles, with a strip of grass around each. Nobody has any close to the houses, or far off. */
const FIELD = { width: 15, height: 10, near: 2, far: 24 }
const CROPS = ['wheat', 'greens', 'furrows'] as const
/** How far out the brambles of a closed place reach, in tiles: when they have let go of nothing yet, and at last. */
const REACH = { most: 13, least: 4 }
/** The same grid that the ones in the village stand on (see `thorns.ts`), and how far past the village it is filled from there. */
const APART = { x: 56, y: 42 }
const LEANS = 30
/** Right below the village they are low, so that nobody at its edge is hidden behind them, and no tree stands there either: so
 * far down, in pixels and in tiles. */
const LOW = 58
const SIGHT = 3
/** The square is larger than a house, so more of the land is its own. */
const OWN: Record<string, number> = { plaza: 3 }

/** `wild` is what the land is like by itself, where there is no village but only a clearing in it. */
export function layOutskirts(village: TownMap, inside: Uint8Array, seed: number, thickets: readonly Thicket[], wild?: Beyond): Country {
  const { width: W, height: H, setting, plots } = village
  const [width, height] = [Math.max(COUNTRY.width, W), Math.max(COUNTRY.height, H)]
  const [left, top] = [Math.floor((width - W) / 2), Math.floor((height - H) / 2)]
  const cell = (x: number, y: number) => (y + top) * width + x + left
  const isIn = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H
  const isOut = (x: number, y: number) => x < -left || y < -top || x >= width - left || y >= height - top
  /** How many tiles it is from the village. */
  const away = (x: number, y: number) => Math.max(0, -x, x - W + 1, -y, y - H + 1)
  const each = (visit: (x: number, y: number) => void) => { for (let y = -top; y < height - top; y += 1) for (let x = -left; x < width - left; x += 1) if (!isIn(x, y)) visit(x, y) }

  // --- The ground ---
  const stray = (side: number, far: number) => far <= 0 ? 0 : (noise2(far / STRAYS.bend, side * 7.3, seed + 401) - 0.5) * 2 * Math.min(STRAYS.most, far * STRAYS.by)
  const [harbor, island, pass] = [setting === 'harbor', setting === 'island-ferry', setting === 'mountain-pass']
  const steep = setting === 'hillside' || pass
  /** Where there is nothing in particular. */
  const bare: Ground = setting === 'desert-oasis' ? 'sand' : 'grass'
  /** What there is out there, by what there is at the edge of the village: a pier ends, steps and yards do not go on. */
  const goesOn = (here: Ground): Ground => here === 'dock' ? harbor || island ? 'water' : 'path' : here === 'stairs' ? 'cliff' : here === 'plaza' ? 'path' : here === 'soil' || here === 'lot' ? 'grass' : here
  /** Everything along one side, tile by tile. Rivers come from above and go on below, so beside the village they end, and `far` out a
   * road is as wide as a road. */
  const side = (length: number, at: (nth: number) => Ground) => {
    const along = Array.from({ length }, (_, nth) => goesOn(at(nth)))
    const runs = along.map((here, nth) => { let [from, to] = [nth, nth]; while (from > 0 && along[from - 1] === here) from -= 1; while (to < length - 1 && along[to + 1] === here) to += 1; return { from, to } })
    return (nth: number, far: number): Ground => {
      const here = along[nth], { from, to } = runs[nth], long = to - from + 1
      if (here === 'water' && length === H && !harbor && !island) return bare
      if (here !== 'path' || long <= ROAD.wide) return here
      const half = (ROAD.wide + (long - ROAD.wide) * Math.max(0, 1 - far / ROAD.narrows)) / 2, middle = village.arrival.y === H - 1 && village.arrival.x >= from && village.arrival.x <= to && length === W ? village.arrival.x + 0.5 : (from + to) / 2
      return Math.abs(nth - middle) <= half ? here : bare
    }
  }
  const sides = {
    left: side(H, y => groundAt(village, 0, y)), right: side(H, y => groundAt(village, W - 1, y)),
    above: side(W, x => groundAt(village, x, 0)), below: side(W, x => groundAt(village, x, H - 1)),
  }
  const ground: Ground[] = Array.from({ length: width * height }, () => 'grass')
  for (let y = 0; y < H; y += 1) for (let x = 0; x < W; x += 1) ground[cell(x, y)] = village.ground[y * W + x]
  each((x, y) => {
    const [aside, over] = [Math.max(0, -x, x - W + 1), Math.max(0, -y, y - H + 1)]
    // Everything that leaves the village on one side bends together, so nothing there ever crosses.
    const [row, column] = [Math.round(y + stray(x < 0 ? 1 : 2, aside)), Math.round(x + stray(y < 0 ? 3 : 4, over))]
    const beside = aside > 0 && row >= 0 && row < H ? (x < 0 ? sides.left : sides.right)(row, aside) : bare
    const beyond = over > 0 && column >= 0 && column < W ? (y < 0 ? sides.above : sides.below)(column, over) : bare
    const has = (kind: Ground) => beside === kind || beyond === kind
    if (wild) { const own = wild.ground(x, y); ground[cell(x, y)] = !has('path') || own === 'sand' ? own : own === 'water' ? 'dock' : own === 'cliff' ? 'stairs' : 'path'; return }
    // Up in the mountains the slopes go on across all of the land, and a road takes them by its steps.
    const up = -(y + stray(x < 0 ? 1 : 2, aside)) + (noise2(x / 8, 3, seed + 403) - 0.5) * 4
    const down = -up - (H - 1)
    const slope = (steep && up >= TERRACE - 0.5 && Math.round(up) % TERRACE < 2) || (pass && down >= 7 && Math.round(down - 7) % (TERRACE + 3) < 2) || beside === 'cliff'
    let is: Ground = bare
    if (has('path')) is = slope ? 'stairs' : has('water') && !harbor ? 'dock' : 'path'
    else if (slope) is = 'cliff'
    else if (has('water')) is = 'water'
    else if (has('sand')) is = 'sand'
    if (harbor && row >= H) is = 'water'
    if (island) {
      // The island is round, and higher than the village.
      const round = (offset: number) => Math.sqrt(Math.max(0, 1 - ((x - (W - 1) / 2 + 0.3) / (W / 2 - 2.4 - offset)) ** 2)), wavy = 1 + (noise2(x / 5, y / 5, seed + 405) - 0.5) * 0.6
      is = y >= 0 || -y > ISLE.sea * round(0) * wavy ? 'water' : -y > (ISLE.sea - ISLE.beach) * round(ISLE.beach) * wavy ? 'sand' : 'grass'
    }
    ground[cell(x, y)] = is
  })

  // --- Who has the land ---
  const plaza = plots.find(({ archetypeId }) => archetypeId === 'plaza')
  const camp = !plaza
  const asleep = plaza ? plaza.thorns !== undefined : plots.length > 0 && plots.every(({ thorns }) => thorns !== undefined)
  const held = new Uint8Array(width * height)
  for (let y = 0; y < H; y += 1) for (let x = 0; x < W; x += 1) held[cell(x, y)] = inside[y * W + x]
  const nearest = (x: number, y: number): Plot | undefined => {
    let [best, least]: [Plot | undefined, number] = [undefined, Infinity]
    for (const plot of plots) { const far = Math.hypot(x - plot.door.x, y - plot.door.y + 1) - (OWN[plot.archetypeId] ?? 0); if (far < least) [best, least] = [plot, far] }
    return best
  }
  const freed = plots.filter(({ thorns }) => !thorns).length / Math.max(1, plots.length)
  /** How much of the land out there is theirs: 1 right behind a closed place, less and less farther out, and none past that.
   * Where there is no village, they stand around a clearing, and the farther off the more people are free. */
  const grip = (x: number, y: number): number => {
    const far = away(x, y), ragged = (noise2(x / 4, y / 4, seed + 407) - 0.5) * 6
    if (wild) { const { clearing } = wild, out = Math.hypot((x - clearing.x) / clearing.wide, (y - clearing.y) / clearing.deep) / (1 + freed * 1.2); return Math.max(0, Math.min(1, (out - 1) * 1.9 + ragged * 0.07)) }
    if (asleep) return camp ? Math.max(0, Math.min(1, (far + ragged - 1) / 5)) : 1
    const thorns = camp ? undefined : nearest(x, y)?.thorns
    return thorns ? 1 - (far + ragged) / (REACH.least + (REACH.most - REACH.least) * (1 - thorns.gone / Math.max(1, thorns.all))) : 0
  }
  if (plots.some(({ thorns }) => thorns)) {
    each((x, y) => { if (grip(x, y) > 0) held[cell(x, y)] = 1 })
    if (wild) for (let y = 0; y < H; y += 1) for (let x = 0; x < W; x += 1) if (grip(x, y) > 0) held[cell(x, y)] = 1
  }

  // --- What people grow ---
  const free = !asleep && !camp && setting !== 'desert-oasis'
  if (free) for (let row = Math.floor(-top / FIELD.height); row * FIELD.height < height - top; row += 1) for (let column = Math.floor(-left / FIELD.width); column * FIELD.width < width - left; column += 1) {
    const lot = hash2(column, row, seed + 411), [x0, y0] = [column * FIELD.width + 1 + Math.floor(lot * 40) % 3, row * FIELD.height + 1 + Math.floor(lot * 90) % 2]
    const [x1, y1] = [x0 + FIELD.width - 5 - Math.floor(lot * 70) % 3, y0 + FIELD.height - 4]
    if (lot > 0.44) continue
    let fits = true
    for (let y = y0 - 1; y <= y1 + 1 && fits; y += 1) for (let x = x0 - 1; x <= x1 + 1; x += 1) if (isOut(x, y) || away(x, y) < FIELD.near || ground[cell(x, y)] !== 'grass' || held[cell(x, y)]) { fits = false; break }
    if (!fits || away((x0 + x1) / 2, (y0 + y1) / 2) > FIELD.far) continue
    const crop = CROPS[Math.floor(lot * 1000) % CROPS.length]
    for (let y = y0; y <= y1; y += 1) for (let x = x0; x <= x1; x += 1) ground[cell(x, y)] = crop
  }

  // --- What stands there ---
  const props: Placed[] = []
  const taken = new Uint8Array(width * height)
  /** Whether something stands within so many tiles already. */
  const crowded = (x: number, y: number, aside: number, over: number) => { for (let dy = -over; dy <= over; dy += 1) for (let dx = -aside; dx <= aside; dx += 1) if (!isOut(x + dx, y + dy) && taken[cell(x + dx, y + dy)]) return true; return false }
  const beside = (x: number, y: number, test: (here: Ground) => boolean) => { for (let dy = -1; dy <= 1; dy += 1) for (let dx = -1; dx <= 1; dx += 1) if (!isOut(x + dx, y + dy) && test(ground[cell(x + dx, y + dy)])) return true; return false }
  for (const { x, y } of village.props) { const [tx, ty] = [Math.floor(x / TILE), Math.floor((y - 1) / TILE)]; if (isIn(tx, ty)) taken[cell(tx, ty)] = 1 }
  each((x, y) => {
    const here = ground[cell(x, y)], chance = hash2(x, y, seed + 31)
    const stand = (kind: Placed['kind'], variant: number) => { props.push({ kind, x: Math.round((x + 0.5 + (hash2(x, y, seed + 32) - 0.5) * 0.7) * TILE), y: Math.round((y + 0.6 + (hash2(x, y, seed + 33) - 0.5) * 0.6) * TILE), variant, slotId: null }); taken[cell(x, y)] = 1 }
    if (here === 'sand') {
      // In the desert palms and shrubs keep together, wherever there is some water under them.
      const damp = setting === 'desert-oasis' ? noise2(x / 8, y / 7, seed + 413) : 0
      if (damp > 0.7 && chance < 0.3) { if (!crowded(x, y, 1, 1)) stand('tree', Math.floor(hash2(x, y, seed + 34) * 1000)) }
      else if (damp > 0.6 && chance > 0.9) { if (!crowded(x, y, 1, 1)) stand(chance > 0.95 ? 'bush' : 'flowers', Math.floor(chance * 9000)) }
      else if (chance > (setting === 'desert-oasis' ? 0.985 : 0.965) && !crowded(x, y, 1, 1)) stand('rock', Math.floor(chance * 900))
      return
    }
    if (here === 'water') { if (!wild?.salt && setting !== 'harbor' && setting !== 'island-ferry' && chance > 0.86 && beside(x, y, near => near === 'grass')) stand('reeds', Math.floor(chance * 900)); return }
    if (here !== 'grass' || beside(x, y, near => near !== 'grass')) return
    if (wild) {
      const what = wild.grows(x, y)
      if (what === 'tree') { if (!crowded(x, y, 1, 0) && !crowded(x, y, 0, 1)) stand('tree', Math.floor(hash2(x, y, seed + 34) * 1000)) }
      else if (what === 'flowers' || (what && !crowded(x, y, 1, 1))) stand(what, Math.floor(chance * 9000))
      return
    }
    const grove = noise2(x / 9, y / 7, seed + 409) + (steep && y < 0 ? 0.06 : 0)
    const before = y >= H && y < H + SIGHT && x >= -1 && x <= W
    if (chance < (grove > 0.62 ? 0.5 : grove > 0.52 ? 0.2 : 0.035)) { if (!before && !crowded(x, y, 1, 0) && !crowded(x, y, 0, 1)) stand('tree', Math.floor(hash2(x, y, seed + 34) * 1000)) }
    else if (chance > 0.975) { if (!crowded(x, y, 1, 1)) stand('bush', Math.floor(chance * 9000)) }
    else if (chance > 0.925) stand('flowers', Math.floor(chance * 9000))
    else if (chance > (steep ? 0.9 : 0.917) && !crowded(x, y, 1, 1)) stand('rock', Math.floor(chance * 9000))
  })

  // --- The brambles themselves ---
  const grown: Thicket[] = [...thickets]
  if (plots.some(({ thorns }) => thorns)) {
    const stirring = !asleep || plots.some(({ thorns }) => thorns && thorns.gone > 0)
    const open = (x: number, y: number) => { for (let dy = -2; dy <= 2; dy += 1) for (let dx = -3; dx <= 3; dx += 1) if (!isOut(x + dx, y + dy) && !held[cell(x + dx, y + dy)]) return true; return false }
    for (let row = Math.floor(-top * TILE / APART.y); row * APART.y < (height - top) * TILE; row += 1) for (let column = Math.floor(-left * TILE / APART.x); column * APART.x < (width - left) * TILE; column += 1) {
      // These are grown in the village already.
      if (!wild && row >= 0 && column >= 0 && row * APART.y < H * TILE + LEANS && column * APART.x < W * TILE + LEANS) continue
      const roll = (kind: number) => hash2(column, row, seed + kind)
      const [x, y] = [Math.round((column + (((row % 2) + 2) % 2) / 2) * APART.x + (roll(3) - 0.5) * 14), Math.round(row * APART.y + (roll(4) - 0.5) * 9)]
      const [tx, ty] = [Math.floor(x / TILE), Math.floor((y - 1) / TILE)]
      if (isOut(tx, ty) || (isIn(tx, ty) && (!wild || inside[ty * W + tx])) || !held[cell(tx, ty)] || ['water', 'cliff'].includes(ground[cell(tx, ty)])) continue
      if (roll(12) > 0.36 + 0.5 * Math.min(1, grip(tx, ty) * 1.3)) continue
      const low = roll(13) < 0.2 || (y >= H * TILE && y < H * TILE + LOW && x > -TILE && x < (W + 1) * TILE)
      grown.push({ kind: low ? 'low' : 'high', x, y, variant: Math.floor(roll(7) * 1000), flowering: stirring && open(tx, ty) })
    }
  }
  const shift = ({ x, y }: { x: number; y: number }) => ({ x: x + left, y: y + top })
  return { left, top, held, thickets: grown, map: { width, height, setting, ground, blocked: new Uint8Array(width * height), plots: [], props, plaza: shift(village.plaza), arrival: shift(village.arrival) } }
}
