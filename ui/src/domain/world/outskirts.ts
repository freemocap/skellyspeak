import { KINDS, TILLED, type Kind } from './land'
import { fractal2, hash2, noise2 } from './noise'
import { shoreIn } from './outlines'
import type { Thicket } from './thorns'
import { TILE, groundAt, type Ground, type Patches, type Placed, type TownMap } from './town'
import { woodsOf, type Beyond } from './wild'

/** The land around a village, as far as anybody can look from in there. Whatever leaves the village goes on out here: its
 * roads, its river, its shore. Where it is free the country is open, with woods and fields. The brambles have what lies behind
 * a place that is still closed, in one patch without any corners, and whatever they have on the map. Nobody walks out here. */

/** How large all of it is, village and all, in tiles. On the map it is a little more than five tiles across. */
export const COUNTRY = { width: 110, height: 80 } as const
/** One tile of the map, in tiles of a village. */
export const MAP_TILE = 20
/** What the map knows of the land here, it knows for one spot to so many tiles, across and down. */
export const ASKED = 10

/** What the map has where a village is. */
export interface Around {
  /** Which land it lies in. */
  kind?: Kind | null
  /** How far inside of free land each of the spots is that the map knows of, in tiles, row by row from the upper left. Below 0 the
   * brambles have it. Nothing is said where all of it is free. */
  free?: readonly number[] | null
  /** All that it has there, as soon as somebody has looked. */
  land?: LandAround | null
}
/** The map from as close by as a village: what it has on each tile of the country. */
export interface LandAround {
  /** What grows there: an index into `KINDS`. */
  kinds: Uint8Array
  /** How far it is from the shore, in tiles: above 0 on land, and below it in water. */
  shore: Float32Array
  /** How much deeper or shallower than its neighbors the sea is, for its colors. */
  swell: Float32Array
  /** How far inside of a river it is, in tiles: below 0 outside. */
  river: Float32Array
}
/** What whoever paints the country has to know of that. */
export interface Outland {
  kinds: Uint8Array
  /** How far out at sea each tile is, in tiles, once the sea of the village has gone over into the one of the map. A river is as deep
   * as that so far out. */
  sea: { out: Float32Array; swell: Float32Array } | null
}

export interface Country {
  /** How many tiles of it lie to the left of the village, and above it. */
  left: number
  top: number
  /** All of its ground, with the village in the middle. What stands on it is counted from the corner of the village. */
  map: TownMap
  /** 1 on every tile that the brambles have, inside the village as well. */
  held: Uint8Array
  thickets: Thicket[]
  /** What the map has here, if anybody knows. */
  onMap: Outland | null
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
/** Their patch around a village is an oval, however square the village is, in rows of tiles from its middle: when they have let go
 * of nothing yet, and at last, when it just goes around the corners of the village. Across it is so many times as wide. */
const OVAL = { most: 27.5, least: 23, wide: 4 / 3 }
/** Its edge bulges and dents by so many rows, one bulge to so many tiles, and is ragged besides. Toward it they stand farther apart. */
const EDGE = { bulge: 6, every: 11, ragged: 3, thins: 5 }
/** From so many rows on the land becomes what it is on the map, and so many farther out it is that. On the way it wavers, once to
 * so many tiles. */
const TURNS = { from: 17, over: 11.5, wavers: 12 }
/** The shore of a village goes over into the one that the map has within so many tiles around it, and neither counts for more than so
 * many tiles from the water. Water that is nowhere farther than that from its banks is a river. It begins to up to so many tiles
 * later, and has bays and headlands on the way, one to so many tiles, or else one would see where the village ends. */
const SHORE = { meets: 7, later: 6.5, most: 12, narrow: 3, bays: 30, every: 9 }
/** So many tiles of sand lie along the shore of a village, along the one on the map, and where it is cold. */
const BEACH = { own: 2, warm: 4, cold: 1.4 }
const COLD: ReadonlySet<Kind> = new Set(['ice', 'tundra', 'taiga', 'snowcap'])
/** The river of a village is lost out there, because the map has it nowhere: from where on it gets narrower, and how fast. The ones on
 * the map come in from there and are lost in the same way, up to so close to the village. So deep are they, by how many tiles it is to
 * the bank, as the sea is that far out. */
const RIVER = { from: 0.2, by: 5, comes: 0.55, deep: [[2, 80], [0.9, 24], [-Infinity, 9]] } as const
/** The same grid that the ones in the village stand on (see `thorns.ts`), and how far past the village it is filled from there. */
const APART = { x: 56, y: 42 }
const LEANS = 30
/** Right below the village they are low, so that nobody at its edge is hidden behind them, and no tree stands there either: so
 * far down, in pixels and in tiles. */
const LOW = 58
const SIGHT = 3
/** The square is larger than a house, so more of the land is its own. */
const OWN: Record<string, number> = { plaza: 3 }

const share = (part: number) => Math.max(0, Math.min(1, part))
/** How far a tile is from the middle of a village, in rows of tiles, so that all that are as far lie on one oval. */
const rowsOut = (x: number, y: number, { width, height }: Pick<TownMap, 'width' | 'height'>) => Math.hypot((x - (width - 1) / 2) / OVAL.wide, y - (height - 1) / 2)
/** How much a tile is as the map has it, from 0 to 1: not at all in the village, and nothing else where the picture of the village
 * goes over into the map. Its corners are somewhat like that already. */
export function asOnMap(x: number, y: number, village: Pick<TownMap, 'width' | 'height'>, seed: number): number {
  const much = share((rowsOut(x, y, village) - TURNS.from) / TURNS.over)
  return much === 0 || much === 1 ? much : share(much + (noise2(x / TURNS.wavers, y / TURNS.wavers, seed + 423) - 0.5) * 5 * much * (1 - much))
}

/** How far inside of free land a spot is, by the ones around it that the map knows of. It is counted from the middle of the village. */
function insideOf(free: readonly number[], x: number, y: number): number {
  const [columns, rows] = [COUNTRY.width / ASKED + 1, COUNTRY.height / ASKED + 1], [u, v] = [(x + COUNTRY.width / 2) / ASKED, (y + COUNTRY.height / 2) / ASKED]
  const [i, j] = [Math.max(0, Math.min(columns - 2, Math.floor(u))), Math.max(0, Math.min(rows - 2, Math.floor(v)))], n = j * columns + i
  return (free[n] * (1 - u + i) + free[n + 1] * (u - i)) * (1 - v + j) + (free[n + columns] * (1 - u + i) + free[n + columns + 1] * (u - i)) * (v - j)
}

/** Where the sea is around a village, and how far every tile is from it, once its shore has met the one `onMap`. `much` says how much of
 * that a tile already is. */
function shoreAround(ground: readonly Ground[], width: number, height: number, onMap: Float32Array, much: Float32Array, seed: number) {
  const wet = (here: Ground) => here === 'water' || here === 'dock', most = (far: number) => Math.max(-SHORE.most, Math.min(SHORE.most, far))
  const bank = shoreIn(Float32Array.from(ground, here => wet(here) ? 0 : 1), width, height, width)
  const open = shoreIn(Float32Array.from(bank, far => far <= -SHORE.narrow ? 1 : 0), width, height, SHORE.narrow * 2)
  const sea = Uint8Array.from(ground, (here, n) => wet(here) && open[n] > -SHORE.narrow - 1.5 ? 1 : 0)
  const own = shoreIn(Float32Array.from(sea, is => 1 - is), width, height, width)
  const from = own.map((far, n) => {
    const there = much[n]
    return there === 0 ? far : most(far) * (1 - there) + most(onMap[n]) * there + (fractal2(n % width / SHORE.every, Math.floor(n / width) / SHORE.every, seed + 427, 2) - 0.5) * SHORE.bays * there * (1 - there)
  })
  return { bank, sea, from, out: own.map((far, n) => Math.max(0, -from[n], -(far * (1 - much[n]) + onMap[n] * much[n]))) }
}

/** `wild` is what the land is like by itself, where there is no village but only a clearing in it. */
export function layOutskirts(village: TownMap, inside: Uint8Array, seed: number, thickets: readonly Thicket[], { kind, free: known, land }: Around = {}, wild?: Beyond): Country {
  const { width: W, height: H, setting, plots } = village
  const [width, height] = [Math.max(COUNTRY.width, W), Math.max(COUNTRY.height, H)]
  const [left, top] = [Math.floor((width - W) / 2), Math.floor((height - H) / 2)]
  const cell = (x: number, y: number) => (y + top) * width + x + left
  const isIn = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H
  const isOut = (x: number, y: number) => x < -left || y < -top || x >= width - left || y >= height - top
  /** How many tiles it is from the village. */
  const away = (x: number, y: number) => Math.max(0, -x, x - W + 1, -y, y - H + 1)
  /** What grows on the map at a tile. */
  const kindAt = (n: number): Kind | null => land ? KINDS[land.kinds[n]] : kind ?? null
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
    // Around an oasis there is only as much of a desert as there is one on the map.
    if (is === 'sand' && setting === 'desert-oasis' && (kindAt(cell(x, y)) ?? 'desert') !== 'desert' && asOnMap(x, y, village, seed) > 0.2 + noise2(x / 7, y / 6, seed + 415) * 0.6) is = 'grass'
    ground[cell(x, y)] = is
  })

  // --- The sea is where the map has it, and land is where that has land ---
  const turned = land && Float32Array.from({ length: width * height }, (_, n) => { const [x, y] = [n % width - left, Math.floor(n / width) - top]; return asOnMap(x, y, village, seed) * share((away(x, y) - noise2(x / SHORE.every, y / SHORE.every, seed + 429) * SHORE.later) / SHORE.meets) })
  const shores = land && turned && shoreAround(ground, width, height, land.shore, turned, seed)
  if (shores) each((x, y) => {
    const n = cell(x, y), here = ground[n], from = shores.from[n], much = turned[n], wet = here === 'water' || here === 'dock'
    if (from < 0) ground[n] = 'water'
    else if (wet && !shores.sea[n]) { if (-shores.bank[n] <= (much - RIVER.from) * RIVER.by) ground[n] = here === 'dock' ? 'path' : bare }
    else if (wet || here === 'grass' || (here === 'sand' && bare !== 'sand')) {
      const wide = BEACH.own + ((COLD.has(kindAt(n)!) ? BEACH.cold : BEACH.warm) - BEACH.own) * much
      ground[n] = from <= (here === 'sand' ? Math.max(wide, BEACH.warm) : wide) ? 'sand' : bare
    }
    const flows = land.river[n] - Math.max(0, RIVER.comes - much) * RIVER.by
    if (from < 0 || flows <= 0 || much <= RIVER.from || !['grass', 'sand', 'path'].includes(ground[n])) return
    ground[n] = ground[n] === 'path' ? 'dock' : 'water'
    shores.out[n] = RIVER.deep.find(([least]) => flows > least)![1]
  })

  // --- Who has the land ---
  const plaza = plots.find(({ archetypeId }) => archetypeId === 'plaza')
  const camp = !plaza
  const asleep = plaza ? plaza.thorns !== undefined : plots.length > 0 && plots.every(({ thorns }) => thorns !== undefined)
  const held = new Uint8Array(width * height)
  for (let y = 0; y < H; y += 1) for (let x = 0; x < W; x += 1) held[cell(x, y)] = inside[y * W + x]
  const shut = plots.some(({ thorns }) => thorns), freed = plots.filter(({ thorns }) => !thorns).length / Math.max(1, plots.length)
  /** What of a closed place the land at a tile belongs to, and nothing if it belongs to an open one. Whose it is wavers more and more
   * farther out. While the square is closed, nobody has taken any land for a new house either. */
  const behind = (x: number, y: number): Patches | undefined => {
    let [best, least]: [Patches | undefined, number] = [undefined, Infinity]
    const wavers = Math.min(9, 2.4 + away(x, y)) * (noise2(x / 6, y / 6, seed + 417) - 0.5) * 1.4
    for (const { archetypeId, door, thorns } of plots) {
      const closed = thorns ?? (asleep && archetypeId === 'lot' ? plaza?.thorns : undefined), far = Math.hypot(x - door.x, y - door.y + 1) - (OWN[archetypeId] ?? 0) + (closed ? 0 : wavers)
      if (far < least) [best, least] = [closed, far]
    }
    return best
  }
  /** The road by which everybody comes is open wherever the brambles have let go of its end in the village. */
  const comes = village.arrival.y === H - 1 && !inside[village.arrival.y * W + village.arrival.x]
  const onRoad = (x: number, y: number) => comes && y >= H && Math.abs(x + stray(4, y - H + 1) - village.arrival.x) < 2.4
  /** How much of the land out there is theirs: 1 right behind a closed place, less and less farther out, and none past that.
   * Where there is no village, they stand around a clearing, and the farther off the more people are free. Whatever they have on
   * the map they have here as well, but for some room around whoever lives there. */
  const grip = (x: number, y: number): number => {
    const ragged = (noise2(x / 4, y / 4, seed + 407) - 0.5) * EDGE.ragged, bulge = (noise2(x / EDGE.every, y / EDGE.every, seed + 419) - 0.4) * EDGE.bulge + ragged, rows = rowsOut(x, y, village)
    const past = wild ? (Math.hypot((x - wild.clearing.x) / wild.clearing.wide, (y - wild.clearing.y) / wild.clearing.deep) / (1 + freed * 1.2) - 1) * 1.9 + ragged * 0.14 : (rows - OVAL.least - bulge) / EDGE.thins
    const mapped = known ? Math.min(-(insideOf(known, x + 0.5 - W / 2, y + 0.5 - H / 2) + ragged) / EDGE.thins, past) : 0
    if (!shut) return share(mapped)
    if (wild) return share(Math.max(mapped, Math.min(past, (OVAL.most + bulge - rows) / EDGE.thins)))
    const thorns = behind(x, y)
    if (!thorns || onRoad(x, y)) return share(mapped)
    const last = asleep ? 1 : 1 - thorns.gone / Math.max(1, thorns.all)
    return share(Math.max(mapped, (OVAL.least + (OVAL.most - OVAL.least) * last + bulge - rows) / EDGE.thins))
  }
  const anywhere = shut || Boolean(known)
  if (anywhere) {
    each((x, y) => { if (grip(x, y) > 0) held[cell(x, y)] = 1 })
    if (wild) for (let y = 0; y < H; y += 1) for (let x = 0; x < W; x += 1) if (grip(x, y) > 0) held[cell(x, y)] = 1
  }

  // --- What people grow ---
  const free = !camp && setting !== 'desert-oasis' && plots.some(({ archetypeId, thorns }) => !thorns && archetypeId !== 'welcome' && archetypeId !== 'lot')
  if (free) for (let row = Math.floor(-top / FIELD.height); row * FIELD.height < height - top; row += 1) for (let column = Math.floor(-left / FIELD.width); column * FIELD.width < width - left; column += 1) {
    const lot = hash2(column, row, seed + 411), [x0, y0] = [column * FIELD.width + 1 + Math.floor(lot * 40) % 3, row * FIELD.height + 1 + Math.floor(lot * 90) % 2]
    const [x1, y1] = [x0 + FIELD.width - 5 - Math.floor(lot * 70) % 3, y0 + FIELD.height - 4]
    const grows = isOut(x0, y0) ? null : kindAt(cell(x0, y0))
    if (lot > 0.44 || (grows && !TILLED.has(grows))) continue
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
    const grove = noise2(x / 9, y / 7, seed + 409) + (steep && y < 0 ? 0.06 : 0), grows = kindAt(cell(x, y)), often = grows ? 1 + (woodsOf(grows).much - 1) * asOnMap(x, y, village, seed) : 1
    const before = y >= H && y < H + SIGHT && x >= -1 && x <= W
    if (chance < (grove > 0.62 ? 0.5 : grove > 0.52 ? 0.2 : 0.035) * often) { if (!before && !crowded(x, y, 1, 0) && !crowded(x, y, 0, 1)) stand('tree', Math.floor(hash2(x, y, seed + 34) * 1000)) }
    else if (chance > 0.975) { if (!crowded(x, y, 1, 1)) stand('bush', Math.floor(chance * 9000)) }
    else if (chance > 0.925) stand('flowers', Math.floor(chance * 9000))
    else if (chance > (steep ? 0.9 : 0.917) && !crowded(x, y, 1, 1)) stand('rock', Math.floor(chance * 9000))
  })

  // --- The brambles themselves ---
  const grown: Thicket[] = [...thickets]
  if (anywhere) {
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
  const kinds = land?.kinds ?? (kind ? new Uint8Array(width * height).fill(KINDS.indexOf(kind)) : null)
  return { left, top, held, thickets: grown, onMap: kinds && { kinds, sea: shores ? { out: shores.out, swell: land.swell } : null }, map: { width, height, setting, ground, blocked: new Uint8Array(width * height), plots: [], props, plaza: shift(village.plaza), arrival: shift(village.arrival) } }
}
