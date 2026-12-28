import { leftOf, placeGrand, type Grand, type Stood } from './grand'
import { hash2, noise2 } from './noise'
import { findRoute, type Tile } from './route'

/** Lays out a village as tiles and standing things. It decides where people can
 * walk and what stands where; how any of it looks belongs to the art modules. */

export const TILE = 16
const TOWN_SIZE = { width: 40, height: 30 } as const

export const TOWN_SETTINGS = [
  'crossroads',
  'harbor',
  'hillside',
  'river-crossing',
  'plaza-cathedral',
  'desert-oasis',
  'mountain-pass',
  'island-ferry',
] as const

export type TownSetting = (typeof TOWN_SETTINGS)[number]
export type Ground = 'grass' | 'path' | 'plaza' | 'soil' | 'lot' | 'sand' | 'water' | 'dock' | 'cliff' | 'stairs'

export const INDEXICAL_PROP_KINDS = [
  'kiln_pottery',
  'dye_vat',
  'spice_stall',
  'fish_rack',
  'olive_press',
  'vine_trellis',
  'coffee_rack',
  'stone_plaque',
  'aqueduct_arch',
  'ferry_sign',
  'milestone',
  'music_stage',
] as const

export type IndexicalPropKind = (typeof INDEXICAL_PROP_KINDS)[number]

export interface IndexicalPropSpec {
  kind: IndexicalPropKind
  slotAffinity: string
  label: string
  localLabel: string
  factId: string
}

export interface PlacedIndexicalProp extends IndexicalPropSpec {
  /** Tile coordinates where the prop stands. */
  tile: Tile
  /** Pixel coordinates where the prop touches the ground. */
  x: number
  y: number
}

export type PropKind =
  | 'tree' | 'bush' | 'flowers' | 'reeds' | 'rock' | 'lamp' | 'bench' | 'board' | 'well' | 'fountain' | 'pavilion'
  | 'flag' | 'table' | 'woodpile' | 'haystack' | 'fence' | 'post' | 'crop' | 'trellis' | 'greenhouse' | 'fruit'
  | 'boat' | 'sailboat' | 'landmark'

/** What the brambles have of a place: this many patches have let go, out of so many. */
export interface Patches { gone: number; all: number }

/** A place has `thorns` for as long as nobody can get in; see `thorns.ts`. What stands there is
 * laid out all the same. */
export interface Slot { slotId: string; archetypeId: string; x: number; y: number; tier: number; thorns?: Patches }

export interface Plot extends Slot {
  /** The tile in front of the entrance; the middle of the square for the plaza. */
  door: Tile
  /** Where a visitor stands to look at it: the door, or the square's notice board. */
  stop: Tile
  /** The world pixel where the front wall meets the ground. */
  foot: { x: number; y: number }
}

/** Something standing in the village, placed by the pixel where it touches the
 * ground. `slotId` names the plot it belongs to and changes with. */
export interface Placed { kind: PropKind; x: number; y: number; variant: number; slotId: string | null }

export interface TownMap {
  width: number
  height: number
  setting: TownSetting
  ground: Ground[]
  /** Tiles nobody can stand on. */
  blocked: Uint8Array
  plots: Plot[]
  props: Placed[]
  plaza: Tile
  arrival: Tile
  /** The building that the whole world knows this city by. */
  grand?: Stood
  /** Grounded real-world props placed near their slot affinities. */
  indexicalProps?: PlacedIndexicalProp[]
}

export interface TownPlan {
  setting: TownSetting
  slots: readonly Slot[]
  seed: number
  /** In how large a building that the whole world knows can be drawn, the largest first. */
  grand?: readonly Grand[]
  /** Grounded outdoor props bound to dossier facts, placed near their slot affinities. */
  indexicalProps?: readonly IndexicalPropSpec[]
}

const { width: W, height: H } = TOWN_SIZE
const cell = (x: number, y: number) => y * W + x
const within = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H

/** On any map, however large: a village, or a room in it. */
const on = (map: TownMap, x: number, y: number) => x >= 0 && y >= 0 && x < map.width && y < map.height
export const groundAt = (map: TownMap, x: number, y: number): Ground => on(map, x, y) ? map.ground[y * map.width + x] : 'grass'
export const canStand = (map: TownMap, x: number, y: number): boolean => on(map, x, y) && map.blocked[y * map.width + x] === 0

/** How much room each kind of place needs: half its width, and its depth behind the front. */
const ROOM: Record<string, { half: number; depth: number }> = { plaza: { half: 0, depth: 0 }, garden: { half: 5, depth: 5 } }
const HOUSE = { half: 4, depth: 3 }

/** The row where a hillside drops, for every column, without one-tile chips in it. */
function brow(seed: number, base = 10, span = 2, ySample = 9): number[] {
  const rows = Array.from({ length: W }, (_, x) => base + Math.round((noise2(x / 7, ySample, seed) - 0.5) * span))
  return rows.map((row, x) => x > 0 && x < W - 1 && rows[x - 1] === rows[x + 1] ? rows[x - 1] : row)
}

function shapeLand(ground: Ground[], setting: TownSetting, seed: number): void {
  const slope = brow(seed)
  const northPass = setting === 'mountain-pass' ? brow(seed, 9, 1.6, 9) : slope
  const southPass = setting === 'mountain-pass' ? brow(seed + 3, H - 5, 1.2, 19) : slope
  for (let y = 0; y < H; y += 1) for (let x = 0; x < W; x += 1) {
    const drift = noise2(x / 6, 3, seed)
    if (setting === 'harbor') {
      const shore = H - 5.6 + (drift - 0.5) * 2
      if (y >= shore) ground[cell(x, y)] = 'water'
      else if (y >= shore - 2.2) ground[cell(x, y)] = 'sand'
    } else if (setting === 'crossroads') {
      // A stream down the east side.
      const middle = W - 2.6 + Math.sin(y / 4.4 + seed % 7) * 1.1
      if (Math.abs(x - middle) < 1.35) ground[cell(x, y)] = 'water'
    } else if (setting === 'hillside') {
      const edge = slope[x]
      if (y === edge || y === edge + 1) ground[cell(x, y)] = 'cliff'
      // A brook runs along the foot of the slope and off the southern edge.
      const middle = 2.8 + Math.sin(y / 4.2) * 0.9
      if (y > edge + 1 && Math.abs(x - middle) < 1.1) ground[cell(x, y)] = 'water'
      if (y <= 1) ground[cell(x, y)] = 'cliff'
    } else if (setting === 'river-crossing') {
      // A winding 3-tile river bisecting west and east banks.
      const middle = 14.5 + Math.sin(y / 4.5 + (seed % 7)) * 0.9
      if (Math.abs(x - middle) < 1.55) ground[cell(x, y)] = 'water'
    } else if (setting === 'plaza-cathedral') {
      // Broad level ground framing the rectilinear cathedral square and northern sightline.
      ground[cell(x, y)] = 'grass'
    } else if (setting === 'desert-oasis') {
      const oasis = ((x - 20) / 13.5) ** 2 + ((y - 14.5) / 9.5) ** 2 + (noise2(x / 6, y / 6, seed + 13) - 0.5) * 0.25
      const spring = ((x - 20) / 2.6) ** 2 + ((y - 11) / 1.45) ** 2
      if (spring <= 1) ground[cell(x, y)] = 'water'
      else if (oasis <= 1) ground[cell(x, y)] = 'grass'
      else ground[cell(x, y)] = 'sand'
    } else if (setting === 'mountain-pass') {
      const northEdge = northPass[x]
      const southEdge = southPass[x]
      if (y <= 1 || y === northEdge || y === northEdge + 1 || y === southEdge || y === southEdge + 1) ground[cell(x, y)] = 'cliff'
    } else if (setting === 'island-ferry') {
      const southShore = H - 4.4 + (drift - 0.5) * 1.6
      const westShore = 2.4 + (noise2(3, y / 5, seed + 7) - 0.5) * 1.2
      const eastShore = W - 3.0 + (noise2(7, y / 5, seed + 11) - 0.5) * 1.2
      if (y >= southShore || x < westShore || x >= eastShore) ground[cell(x, y)] = 'water'
      else if (y >= southShore - 2.0 || x < westShore + 1.8 || x >= eastShore - 1.8) ground[cell(x, y)] = 'sand'
    }
  }
}

export function layTown(plan: TownPlan): TownMap {
  const { setting, seed } = plan
  const ground: Ground[] = Array.from({ length: W * H }, () => 'grass' as Ground)
  const reserved = new Uint8Array(W * H)
  const blocked = new Uint8Array(W * H)
  const props: Placed[] = []
  shapeLand(ground, setting, seed)

  const plots: Plot[] = plan.slots.map(slot => {
    const x = Math.round(slot.x * W)
    const y = Math.round(slot.y * H)
    return { ...slot, door: { x, y }, stop: { x, y }, foot: { x: x * TILE + TILE / 2, y: y * TILE } }
  })
  const square = plots.find(plot => plot.archetypeId === 'plaza')
  if (!square) throw new Error('Every village needs a plaza.')
  const plaza = square.door

  // Stone steps where the slope meets the way up from the square.
  if (setting === 'hillside') for (let y = 2; y < H; y += 1) for (const x of [plaza.x + 3, plaza.x + 4])
    if (ground[cell(x, y)] === 'cliff') ground[cell(x, y)] = 'stairs'

  if (setting === 'plaza-cathedral') {
    for (let y = plaza.y - 3; y <= plaza.y + 3; y += 1) for (let x = plaza.x - 6; x <= plaza.x + 6; x += 1)
      if (within(x, y) && ground[cell(x, y)] !== 'cliff' && ground[cell(x, y)] !== 'water') ground[cell(x, y)] = 'plaza'
  } else {
    const paved = setting === 'island-ferry' ? { x: 4.8, y: 3.3 } : { x: 5.6, y: 3.7 }
    const keepWater = setting === 'river-crossing' || setting === 'desert-oasis' || setting === 'island-ferry'
    for (let y = plaza.y - 5; y <= plaza.y + 5; y += 1) for (let x = plaza.x - 7; x <= plaza.x + 7; x += 1)
      if (within(x, y) && ground[cell(x, y)] !== 'cliff' && (!keepWater || ground[cell(x, y)] !== 'water') && ((x - plaza.x) / paved.x) ** 2 + ((y - plaza.y) / paved.y) ** 2 <= 1) ground[cell(x, y)] = 'plaza'
  }

  for (const plot of plots) {
    if (plot === square) continue
    const room = ROOM[plot.archetypeId] ?? HOUSE
    for (let y = plot.door.y - room.depth; y < plot.door.y; y += 1) for (let x = plot.door.x - room.half; x <= plot.door.x + room.half; x += 1) {
      if (!within(x, y)) continue
      reserved[cell(x, y)] = 1
      if (ground[cell(x, y)] === 'water' || (setting === 'mountain-pass' && ground[cell(x, y)] === 'cliff')) ground[cell(x, y)] = 'grass'
      if (plot.tier < 1 && y >= plot.door.y - 2) ground[cell(x, y)] = 'lot'
    }
    if (setting === 'mountain-pass' && within(plot.door.x, plot.door.y) && ground[cell(plot.door.x, plot.door.y)] === 'cliff') {
      ground[cell(plot.door.x, plot.door.y)] = 'grass'
    }
  }

  // Carve walkable staircases where mountain-pass roads cross northern and southern cliff ridges.
  let passSouthStairX = plaza.x + 6
  if (setting === 'mountain-pass') {
    const carveStairs = (yMin: number, yMax: number, preferred: readonly number[]): number => {
      let chosen = preferred[0]
      let carvedAny = false
      for (const target of preferred) {
        let bestX = -1
        let bestDist = Infinity
        for (let cx = 2; cx < W - 3; cx += 1) {
          let blockedBand = false
          let hasCliff = false
          for (const col of [cx, cx + 1]) {
            let colTop: number = H
            let colBot = -1
            for (let y = yMin; y <= yMax; y += 1) {
              if (!within(col, y) || ground[cell(col, y)] !== 'cliff') continue
              hasCliff = true
              colTop = Math.min(colTop, y)
              colBot = Math.max(colBot, y)
              if (reserved[cell(col, y)]) blockedBand = true
            }
            if (colBot >= colTop) {
              if ((colTop > 0 && reserved[cell(col, colTop - 1)]) || (colBot < H - 1 && reserved[cell(col, colBot + 1)])) {
                blockedBand = true
              }
            }
          }
          if (blockedBand || !hasCliff) continue
          const dist = Math.abs(cx - target)
          if (dist < bestDist) { bestDist = dist; bestX = cx }
        }
        if (bestX >= 0) {
          for (let y = yMin; y <= yMax; y += 1) for (const col of [bestX, bestX + 1])
            if (within(col, y) && ground[cell(col, y)] === 'cliff') ground[cell(col, y)] = 'stairs'
          if (!carvedAny) { chosen = bestX; carvedAny = true }
        }
      }
      return chosen
    }
    carveStairs(7, 13, [plaza.x, plaza.x + 3, plaza.x - 4])
    passSouthStairX = carveStairs(H - 7, H - 2, [plaza.x + 6, plaza.x - 6, plaza.x])
    // Ensure any door adjacent to a cliff has clear footing to reach the stairs.
    for (const plot of plots) {
      if (plot === square) continue
      for (const [dx, dy] of [[0, 0], [0, 1], [-1, 0], [1, 0]]) {
        const [nx, ny] = [plot.door.x + dx, plot.door.y + dy]
        if (within(nx, ny) && !reserved[cell(nx, ny)] && ground[cell(nx, ny)] === 'cliff') ground[cell(nx, ny)] = 'stairs'
      }
    }
  }

  // Dedicated walkable bridge linking west and east banks on river-crossing maps.
  if (setting === 'river-crossing') {
    for (const y of [plaza.y + 1, plaza.y + 2]) {
      let minWater: number = W
      let maxWater = -1
      for (let x = 8; x <= 22; x += 1) {
        if (within(x, y) && ground[cell(x, y)] === 'water') {
          minWater = Math.min(minWater, x)
          maxWater = Math.max(maxWater, x)
        }
      }
      if (maxWater >= minWater) {
        for (let x = Math.max(1, minWater - 1); x <= Math.min(W - 2, maxWater + 1); x += 1) {
          if (!reserved[cell(x, y)]) ground[cell(x, y)] = 'dock'
        }
      }
    }
  }

  const grand = plan.grand ? placeGrand(plan.grand, { width: W, height: H, ground, reserved, plots, plaza }) : null
  if (grand) for (let y = Math.max(0, grand.y - 2); y < grand.y; y += 1) for (let x = leftOf(grand); x < leftOf(grand) + grand.wide; x += 1) reserved[cell(x, y)] = 1

  // Paths take the easy way round buildings and slopes, wandering a little.
  const layPath = (from: Tile, to: Tile, wide: boolean) => {
    const route = findRoute(W, H, from, to, (x, y) => {
      if (reserved[cell(x, y)]) return Infinity
      const here = ground[cell(x, y)]
      if (here === 'cliff') return Infinity
      if (here === 'path' || here === 'plaza' || here === 'stairs' || here === 'dock') return 0.5
      return (here === 'water' ? 5 : 1.2) + noise2(x / 3, y / 3, seed + 5) * 1.6
    }, false)
    if (!route) throw new Error(`No way to lay a path from ${from.x},${from.y} to ${to.x},${to.y}.`)
    for (const step of route) for (const [dx, dy] of wide ? [[0, 0], [1, 0], [0, 1], [1, 1]] : [[0, 0], [1, 0]]) {
      const [x, y] = [step.x + dx, step.y + dy]
      if (!within(x, y) || reserved[cell(x, y)]) continue
      const here = ground[cell(x, y)]
      if (here === 'grass' || here === 'sand') ground[cell(x, y)] = 'path'
      else if (here === 'water') ground[cell(x, y)] = 'dock'
    }
  }
  const middle = { x: plaza.x, y: plaza.y + 2 }

  // Southern ferry pier column for island-ferry maps, staying clear of reserved building footprints.
  let ferryPierX = plaza.x
  if (setting === 'island-ferry') {
    let bestX = plaza.x
    let bestDist = Infinity
    for (let cx = 6; cx < W - 6; cx += 1) {
      let clear = true
      for (let y = plaza.y + 3; y < H; y += 1) {
        if (reserved[cell(cx, y)]) { clear = false; break }
        if (y >= H - 5 && (reserved[cell(cx - 1, y)] || reserved[cell(cx + 1, y)])) { clear = false; break }
      }
      if (clear && Math.abs(cx - plaza.x) < bestDist) { bestDist = Math.abs(cx - plaza.x); bestX = cx }
    }
    ferryPierX = bestX
    for (let y = plaza.y + 3; y < H; y += 1) for (let x = ferryPierX - 1; x <= ferryPierX + 1; x += 1) {
      if (!within(x, y) || reserved[cell(x, y)]) continue
      const here = ground[cell(x, y)]
      if (here === 'water' || y >= H - 5) ground[cell(x, y)] = 'dock'
      else if (here !== 'plaza') ground[cell(x, y)] = 'path'
    }
  }

  const arrival: Tile =
    setting === 'harbor' || setting === 'river-crossing' ? { x: 0, y: plaza.y + 2 }
      : setting === 'island-ferry' ? { x: ferryPierX, y: H - 1 }
        : setting === 'mountain-pass' ? { x: passSouthStairX, y: H - 1 }
          : setting === 'plaza-cathedral' ? { x: plaza.x, y: H - 1 }
            : { x: plaza.x + (setting === 'hillside' ? 6 : 2), y: H - 1 }

  layPath(arrival, middle, true)
  if (setting !== 'island-ferry') {
    layPath(setting === 'harbor' ? { x: W - 1, y: plaza.y - 3 } : { x: W - 1, y: plaza.y + 1 }, middle, true)
    if (setting !== 'harbor' && setting !== 'river-crossing') layPath({ x: 0, y: plaza.y + 3 }, middle, true)
  }
  for (const plot of plots) if (plot !== square) layPath(plot.door, middle, true)
  if (grand) {
    layPath(grand, middle, true)
    for (let x = grand.x - 1; x <= grand.x + 2; x += 1)
      if (within(x, grand.y) && ground[cell(x, grand.y)] === 'grass') ground[cell(x, grand.y)] = 'path'
    if (setting === 'plaza-cathedral') {
      for (let y = grand.y; y <= plaza.y - 3; y += 1) for (let x = plaza.x - 1; x <= plaza.x + 1; x += 1)
        if (within(x, y) && !reserved[cell(x, y)] && ground[cell(x, y)] === 'grass') ground[cell(x, y)] = 'path'
    }
  }
  if (setting === 'harbor') for (let y = plaza.y + 3; y < H - 1; y += 1) for (let x = plaza.x - 1; x <= plaza.x + 1; x += 1) {
    const here = ground[cell(x, y)]
    if (here === 'water') ground[cell(x, y)] = 'dock'
    else if (here !== 'plaza') ground[cell(x, y)] = 'path'
  }
  squareDecks(ground)

  const block = (x: number, y: number) => { if (within(x, y)) blocked[cell(x, y)] = 1 }
  const standFor = (slotId: string | null): Stand => (kind, x, y, variant = 0, solid = true) => {
    props.push({ kind, x: Math.round(x * TILE), y: Math.round(y * TILE), variant, slotId })
    if (solid) block(Math.floor(x), Math.floor(y - 0.01))
  }
  const stand = standFor(null)
  for (let y = 0; y < H; y += 1) for (let x = 0; x < W; x += 1) {
    const here = ground[cell(x, y)]
    if (here === 'water' || here === 'cliff' || reserved[cell(x, y)]) block(x, y)
  }
  dressShore(setting, plaza, ground, stand, ferryPierX)
  const stages = everyStage(plots, ground, reserved)
  lightPaths(ground, reserved, plots, stages, seed, stand)
  plantWild({ setting, seed, ground, reserved, plots, stages, props, stand, grand, plaza })
  for (const plot of plots) dress(plot, { ground, reserved, yards: stages.yards }, standFor(plot.slotId), block)
  const indexicalProps = plan.indexicalProps ? placeIndexicalProps({ specs: plan.indexicalProps, seed, ground, blocked, plots, props, plaza, arrival, grand }) : undefined
  return {
    width: W, height: H, setting, ground, blocked, plots, props, plaza, arrival,
    ...grand ? { grand } : {},
    ...indexicalProps ? { indexicalProps } : {},
  }
}

/** Water's edge steps from one row to the next, and planks laid only over water would
 * step with it. Whatever paving is caught in the crook of a deck becomes part of it. */
function squareDecks(ground: Ground[]): void {
  const planks = (x: number, y: number) => within(x, y) && ground[cell(x, y)] === 'dock'
  for (let settled = false; !settled;) {
    settled = true
    for (let y = 0; y < H; y += 1) for (let x = 0; x < W; x += 1) {
      if (ground[cell(x, y)] !== 'path') continue
      if (![[1, 1], [1, -1], [-1, 1], [-1, -1]].some(([dx, dy]) => planks(x + dx, y) && planks(x, y + dy) && planks(x + dx, y + dy))) continue
      ground[cell(x, y)] = 'dock'
      settled = false
    }
  }
}

type Stand = (kind: PropKind, x: number, y: number, variant?: number, solid?: boolean) => void
type Block = (x: number, y: number) => void

/** Whether something can be put down here: on dry land, and in nobody's way. */
function spare(ground: readonly Ground[], x: number, y: number): boolean {
  const [column, row] = [Math.floor(x), Math.floor(y - 0.01)]
  return within(column, row) && !['path', 'stairs', 'dock', 'water', 'cliff'].includes(ground[cell(column, row)])
}

/** What a plot is dressed on: the ground, the tiles kept for houses, and where the
 * things in their yards stand at any stage of building. */
interface Site { ground: Ground[]; reserved: Uint8Array; yards: readonly Tile[] }

/** Put out what a plot holds at the stage it has reached. The paths were laid first
 * and stay open: whatever would block one is left out. */
function dress(plot: Plot, site: Site, put: Stand, block: Block): void {
  const stand: Stand = (kind, x, y, variant = 0, solid = true) => { if (!solid || spare(site.ground, x, y)) put(kind, x, y, variant, solid) }
  if (plot.archetypeId === 'plaza') dressSquare(plot, site, stand, block)
  else dressPlot(plot, site, stand, block)
}

interface Stages { yards: Tile[]; things: Tile[]; stops: Tile[] }

/** Where things stand and people stop at any stage of building, in tiles. What grows
 * wild keeps clear of all of it, so nothing is uprooted when a place is improved. */
function everyStage(plots: readonly Plot[], ground: readonly Ground[], reserved: Uint8Array): Stages {
  const [yards, square, stops]: Tile[][] = [[], [], []]
  const isSquare = (plot: Plot) => plot.archetypeId === 'plaza'
  // The square comes last: its notice board keeps out of everybody's yard.
  for (const plot of [...plots.filter(plot => !isSquare(plot)), ...plots.filter(isSquare)]) for (const tier of [1, 2, 3]) {
    const later = { ...plot, tier }
    dress(later, { ground: [...ground], reserved, yards }, (_, x, y) => { (isSquare(plot) ? square : yards).push({ x, y }) }, () => {})
    stops.push(later.stop)
  }
  return { yards, things: [...yards, ...square], stops }
}

/** Where the notice board can go once the pavilion has taken its corner: beside the
 * square, at a far corner of it, or along the front when houses crowd it. */
const BOARD_SPOTS = [[-7, 1], [7, 1], [-5, -4], [6, -4], [7, -4], [-7, -4], ...[-2, 4, -1, 3, 0, 2, 1, -3, 5, -4, 6].map(column => [column, 4])]
/** Where a café can set its tables, the best first: before the house, then beside it. */
const TABLE_SPOTS = [[3.1, 1.7], [-2.9, 2], [5.8, 0.5], [-5, 0.6], [5.8, -1.2], [-5.2, -1.3]]
const WOODPILE_SPOTS = [[-4.2, 0.4], [4.8, 0.4], [5.6, 1.5]]

function dressSquare(plot: Plot, { ground, reserved, yards }: Site, stand: Stand, block: Block): void {
  const { x, y } = plot.door
  const cx = x + 0.5
  if (plot.tier >= 2) {
    stand('fountain', cx, y + 1)
    for (let dx = -2; dx <= 2; dx += 1) for (let dy = -1; dy <= 0; dy += 1) block(x + dx, y + dy)
    for (const side of [-1, 1]) stand('flag', cx + side * 5.6, y - 0.6, side)
  } else {
    stand('well', cx, y + 0.6)
    block(x - 1, y); block(x, y); block(x + 1, y)
  }
  if (plot.tier >= 3) { stand('pavilion', cx, y - 1.6, 0, false); for (const dx of [-3, -1, 1, 3]) block(x + dx, y - 2) }
  for (const side of [-1, 1]) {
    stand('bench', cx + side * 3.4, y + 2.6)
    stand('lamp', cx + side * 4.6, y + 1.4)
  }
  // The board covers two tiles, and whoever reads it stands on the one below.
  const open = (column: number, row: number) => within(column, row) && !reserved[cell(column, row)]
    && !yards.some(thing => Math.floor(thing.x) === column && Math.floor(thing.y - 0.01) === row)
  const fits = ([bx, by]: number[]) => [-1, 0].every(side => open(x + bx + side, y + by) && ['grass', 'sand'].includes(ground[cell(x + bx + side, y + by)]))
    && open(x + bx, y + by + 1) && !['water', 'cliff'].includes(ground[cell(x + bx, y + by + 1)])
  const spot = plot.tier < 3 ? [-3, -2] : BOARD_SPOTS.find(fits)
  if (!spot) throw new Error(`No room for a notice board by the square of ${plot.slotId}.`)
  const [dx, dy] = spot
  const board = { x: x + dx, y: y + dy }
  stand('board', board.x + 0.3, board.y + 0.6)
  block(board.x - 1, board.y)
  plot.stop = { x: board.x, y: board.y + 1 }
}

function dressPlot(plot: Plot, { ground, reserved }: Site, stand: Stand, block: Block): void {
  const { x, y } = plot.door
  /** The first few of these spots with room for something so many tiles wide. */
  const roomy = (spots: number[][], width: number, count: number) => spots.filter(([dx, dy]) => [-width / 2, width / 2].every(reach =>
    spare(ground, x + dx + reach, y + dy) && !reserved[cell(Math.floor(x + dx + reach), Math.floor(y + dy - 0.01))])).slice(0, count)
  if (plot.archetypeId === 'garden') {
    if (plot.tier < 1) return
    const [left, right, top] = [x - 4, x + 4, y - 5]
    for (let row = top; row < y; row += 1) for (let column = left; column <= right; column += 1) {
      const bed = plot.tier >= 3 ? row === y - 1 && Math.abs(column - x) > 1 : (row - top) % 2 === 1 && column !== x
      if (bed && column !== left && column !== right) {
        ground[cell(column, row)] = 'soil'
        stand('crop', column + 0.5, row + 0.9, ((row * 3 + (column > x ? 1 : 0)) % 4) * 4 + Math.min(2, plot.tier - 1 + ((column + row) % 2)))
      }
    }
    if (plot.tier >= 3) { stand('greenhouse', x + 0.5, y - 1.3); for (let column = x - 3; column <= x + 3; column += 1) block(column, y - 2) }
    for (let column = left; column <= right; column += 1) { stand('fence', column + 0.5, top + 0.4); if (Math.abs(column - x) > 0) stand('fence', column + 0.5, y) }
    for (let row = top + 1; row <= y; row += 1) for (const column of [left, right + 1]) stand('post', column, row, 0)
    if (plot.tier >= 2) { stand('trellis', x + 0.5, y + 0.1, 0, false); stand('fruit', left - 0.6, y - 1); stand('fruit', right + 1.8, y - 1.4, 3) }
    return
  }
  if (plot.tier < 1) return
  if (plot.archetypeId === 'cafe' && plot.tier >= 2) roomy(TABLE_SPOTS, 1.4, plot.tier).forEach(([dx, dy], index) => stand('table', x + dx, y + dy, index))
  if (plot.archetypeId === 'workshop') for (const [dx, dy] of roomy(WOODPILE_SPOTS, 0.8, Math.min(2, plot.tier))) stand('woodpile', x + dx, y + dy)
  if (plot.archetypeId === 'home') {
    // A little front garden, open where the path comes in.
    for (const side of [-1, 1]) {
      const rails = [0, 1, 2].map(step => x + 0.5 + side * (2.1 + step)).filter(rail => spare(ground, rail, y + 1.7))
      for (const rail of rails) stand('fence', rail, y + 1.7)
      // The side only turns the corner when the front reaches it.
      if (rails.length === 3) for (const row of [0.2, 1.1]) stand('post', x + 0.5 + side * 4.7, y + row)
      for (let step = 0; step < 2; step += 1) stand('flowers', x + 0.5 + side * (2.4 + step * 1.3), y + 0.9, 6 + side + step * 3, false)
    }
  }
}

function dressShore(setting: TownSetting, plaza: Tile, ground: Ground[], stand: Stand, pierX = plaza.x): void {
  if (setting === 'hillside') { stand('landmark', W - 2.9, 8.4); return }
  if (setting === 'island-ferry') {
    for (const [kind, x, y, variant] of [['sailboat', pierX + 7.4, H - 1.6, 0], ['boat', pierX - 6.4, H - 2.2, 1]] as const) {
      const [col, row] = [Math.floor(x), Math.floor(y - 0.01)]
      if (within(col, row) && ground[cell(col, row)] === 'water') stand(kind, x, y, variant)
    }
    return
  }
  if (setting !== 'harbor') return
  stand('sailboat', plaza.x + 5.4, H - 1.6)
  stand('boat', plaza.x - 4.2, H - 2.4, 1)
  stand('boat', 8, H - 1.5, 2)
  for (let x = W - 6; x <= W - 2; x += 1) for (let y = H - 9; y <= H - 6; y += 1) if (ground[cell(x, y)] === 'water') ground[cell(x, y)] = 'sand'
  stand('landmark', W - 3.4, H - 5.6)
}

/** Lamps every few steps along the paths, on whichever verge is free. */
function lightPaths(ground: Ground[], reserved: Uint8Array, plots: readonly Plot[], stages: Stages, seed: number, stand: Stand): void {
  // Every front door already has light, so none are treated as lit to begin with.
  const lit: Tile[] = plots.flatMap(plot => plot.archetypeId === 'plaza' ? [-4, 5].map(dx => ({ x: plot.door.x + dx, y: plot.door.y + 1 })) : [plot.door])
  for (let y = 3; y < H - 2; y += 1) for (let x = 2; x < W - 2; x += 1) {
    if (ground[cell(x, y)] !== 'grass' || reserved[cell(x, y)]) continue
    if (ground[cell(x, y + 1)] !== 'path' || hash2(x, y, seed + 21) > 0.5) continue
    if (lit.some(lamp => Math.hypot(lamp.x - x, lamp.y - y) < 6.5)) continue
    if (stages.things.some(thing => Math.abs(thing.x - x - 0.5) < 1.2 && Math.abs(thing.y - y - 0.95) < 1)) continue
    lit.push({ x, y })
    stand('lamp', x + 0.5, y + 0.95)
  }
}

interface Wild { setting: TownSetting; seed: number; ground: Ground[]; reserved: Uint8Array; plots: Plot[]; stages: Stages; props: Placed[]; stand: Stand; grand: Stood | null; plaza: Tile }

function plantWild({ setting, seed, ground, reserved, plots, stages, props, stand, grand, plaza }: Wild): void {
  const near = (x: number, y: number, reach: number, test: (ground: Ground) => boolean) => {
    for (let dy = -reach; dy <= reach; dy += 1) for (let dx = -reach; dx <= reach; dx += 1)
      if (within(x + dx, y + dy) && test(ground[cell(x + dx, y + dy)])) return true
    return false
  }
  const walked = (kind: Ground) => kind === 'path' || kind === 'plaza' || kind === 'stairs' || kind === 'dock'
  // Keep tall things from hiding a front door or the sign above it, or the building everybody comes to see.
  const northSightline = (x: number, y: number) => setting === 'plaza-cathedral' && Math.abs(x - plaza.x) < 4 && y < plaza.y
  const hides = (x: number, y: number) => northSightline(x, y)
    || (grand !== null && Math.abs(x - grand.x) < grand.wide / 2 + 1 && y > grand.y - grand.high * 0.6 && y < grand.y + 3.4)
    || plots.some(plot => {
      const square = plot.archetypeId === 'plaza'
      return Math.abs(x - plot.door.x) < (square ? 8 : 6.4) && y > plot.door.y - (square ? 5 : 3.4) && y < plot.door.y + (square ? 6 : 4.4)
    })
  // The paving of the square reaches a little past its own tiles.
  const onSquare = (x: number, y: number) => plots.some(plot => plot.archetypeId === 'plaza' && Math.hypot((x - plot.door.x - 0.5) / 6.8, (y - plot.door.y - 0.5) / 5) < 1)
  const standing = [...props.map(prop => ({ x: prop.x / TILE, y: prop.y / TILE })), ...stages.things]
  const crowded = (x: number, y: number, reach: number) => standing.some(other => Math.abs(other.x - x) < reach && Math.abs(other.y - y) < reach * 0.8)
  for (let y = 1; y <= H; y += 1) for (let x = 0; x < W; x += 1) {
    const chance = hash2(x, y, seed + 31)
    const wx = x + 0.5 + (hash2(x, y, seed + 32) - 0.5) * 0.7
    const wy = y + (hash2(x, y, seed + 33) - 0.5) * 0.6
    // What counts is the tile it stands on, which may be the one above.
    const row = Math.min(H - 1, Math.floor(wy - 0.01))
    if (stages.stops.some(stop => Math.abs(stop.x - x) <= 1 && Math.abs(stop.y - row) <= 1)) continue
    const here = ground[cell(x, row)]
    if (here === 'sand' && chance > 0.94 && !crowded(wx, wy, 1.4)) { stand('rock', wx, wy, Math.floor(chance * 900)); standing.push({ x: wx, y: wy }); continue }
    if (here === 'water' && setting !== 'harbor' && setting !== 'island-ferry' && chance > 0.8 && near(x, row, 1, kind => kind === 'grass')) { stand('reeds', wx, wy, Math.floor(chance * 900), false); continue }
    if (here !== 'grass' || reserved[cell(x, row)] || onSquare(wx, wy)) continue
    const rim = Math.min(x, W - 1 - x, y, (setting === 'harbor' || setting === 'island-ferry' ? H + 6 : H) - y)
    const grove = noise2(x / 5, y / 5, seed + 41)
    const wild = rim < 2 ? 0.62 : rim < 4 ? 0.34 : grove > 0.62 ? 0.3 : 0.05
    if (chance < wild && !hides(wx, wy) && !near(x, row, 1, walked) && !crowded(wx, wy, rim < 3 ? 1.5 : 1.9)) {
      stand('tree', wx, wy, Math.floor(hash2(x, y, seed + 34) * 1000)); standing.push({ x: wx, y: wy })
    } else if (chance > 0.93 && !near(x, row, 0, walked) && !crowded(wx, wy, 1.2) && !(hides(wx, wy) && chance > 0.97)) {
      stand('bush', wx, wy, Math.floor(chance * 9000)); standing.push({ x: wx, y: wy })
    } else if (chance > 0.84 && !crowded(wx, wy, 0.9)) stand('flowers', wx, wy, Math.floor(chance * 9000), false)
    else if (chance > 0.828 && !crowded(wx, wy, 1.2)) { stand('rock', wx, wy, Math.floor(chance * 9000)); standing.push({ x: wx, y: wy }) }
  }
}

interface IndexicalContext {
  specs: readonly IndexicalPropSpec[]
  seed: number
  ground: readonly Ground[]
  blocked: Uint8Array
  plots: readonly Plot[]
  props: readonly Placed[]
  plaza: Tile
  arrival: Tile
  grand: Stood | null
}

/** Fast 4-directional reachability table from `arrival` over the 40x30 grid. */
function reachMap(blocked: Uint8Array, arrival: Tile): Uint8Array {
  const seen = new Uint8Array(W * H)
  if (!within(arrival.x, arrival.y) || blocked[cell(arrival.x, arrival.y)]) return seen
  const queue = new Int16Array(W * H)
  let head = 0
  let tail = 0
  const start = cell(arrival.x, arrival.y)
  seen[start] = 1
  queue[tail++] = start
  while (head < tail) {
    const current = queue[head++]
    const cx = current % W
    const cy = (current - cx) / W
    if (cx > 0 && !seen[current - 1] && !blocked[current - 1]) { seen[current - 1] = 1; queue[tail++] = current - 1 }
    if (cx < W - 1 && !seen[current + 1] && !blocked[current + 1]) { seen[current + 1] = 1; queue[tail++] = current + 1 }
    if (cy > 0 && !seen[current - W] && !blocked[current - W]) { seen[current - W] = 1; queue[tail++] = current - W }
    if (cy < H - 1 && !seen[current + W] && !blocked[current + W]) { seen[current + W] = 1; queue[tail++] = current + W }
  }
  return seen
}

const hasReachableNeighbor = (seen: Uint8Array, tile: Tile): boolean =>
  [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => within(tile.x + dx, tile.y + dy) && seen[cell(tile.x + dx, tile.y + dy)] === 1)

function affinityAnchor(affinity: string, ground: readonly Ground[], plots: readonly Plot[], plaza: Tile, grand: Stood | null): Tile {
  const direct = plots.find(plot => plot.slotId === affinity || plot.archetypeId === affinity)
  if (direct) return direct.stop
  if (affinity === 'landmark' && grand) return { x: grand.x, y: grand.y }
  if (affinity === 'bridge') {
    let best: Tile | null = null
    let bestDist = Infinity
    for (let y = 1; y < H - 1; y += 1) for (let x = 1; x < W - 1; x += 1) {
      if (ground[cell(x, y)] !== 'dock') continue
      const dist = Math.hypot(x - plaza.x, y - plaza.y)
      if (dist < bestDist) { bestDist = dist; best = { x, y } }
    }
    if (best) return best
  }
  if (affinity === 'shore') {
    let best: Tile | null = null
    let bestDist = Infinity
    for (let y = 1; y < H - 1; y += 1) for (let x = 1; x < W - 1; x += 1) {
      const here = ground[cell(x, y)]
      if (here !== 'sand' && here !== 'dock' && here !== 'grass') continue
      const touchesWater = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => within(x + dx, y + dy) && ground[cell(x + dx, y + dy)] === 'water')
      if (!touchesWater) continue
      const dist = Math.hypot(x - plaza.x, y - plaza.y)
      if (dist < bestDist) { bestDist = dist; best = { x, y } }
    }
    if (best) return best
  }
  return plaza
}

/** Places grounded outdoor indexical props near their slot affinity while preserving
 * 100% BFS reachability from arrival to every plot stop and zero door/stop occlusion. */
function placeIndexicalProps({ specs, seed, ground, blocked, plots, props, plaza, arrival, grand }: IndexicalContext): PlacedIndexicalProp[] {
  const placed: PlacedIndexicalProp[] = []
  if (specs.length === 0) return placed

  const baselineReach = reachMap(blocked, arrival)
  const requiredTargets: Tile[] = plots.map(plot => plot.stop).filter(stop => within(stop.x, stop.y) && baselineReach[cell(stop.x, stop.y)] === 1)
  const plazaWalkable = { x: plaza.x, y: plaza.y + 2 }
  if (within(plazaWalkable.x, plazaWalkable.y) && baselineReach[cell(plazaWalkable.x, plazaWalkable.y)] === 1) requiredTargets.push(plazaWalkable)

  const occupiedProps = props.map(prop => ({ x: Math.floor(prop.x / TILE), y: Math.floor((prop.y - 1) / TILE) }))

  const occludesDoorOrStop = (x: number, y: number): boolean => {
    if (x === arrival.x && y === arrival.y) return true
    if (x === plaza.x && y === plaza.y) return true
    for (const plot of plots) {
      if (Math.hypot(x - plot.door.x, y - plot.door.y) < 1.5) return true
      if (Math.hypot(x - plot.stop.x, y - plot.stop.y) < 1.5) return true
      if (x === plot.door.x && y === plot.door.y + 1) return true
    }
    return false
  }

  for (let index = 0; index < specs.length; index += 1) {
    const spec = specs[index]
    const anchor = affinityAnchor(spec.slotAffinity, ground, plots, plaza, grand)
    const candidates: { tile: Tile; score: number }[] = []

    for (let y = 1; y < H - 1; y += 1) for (let x = 1; x < W - 1; x += 1) {
      if (blocked[cell(x, y)]) continue
      const here = ground[cell(x, y)]
      if (here === 'water' || here === 'cliff' || here === 'stairs') continue
      if (occludesDoorOrStop(x, y)) continue
      if (placed.some(other => Math.hypot(other.tile.x - x, other.tile.y - y) < 2)) continue
      if (occupiedProps.some(other => other.x === x && other.y === y)) continue
      if (!hasReachableNeighbor(baselineReach, { x, y })) continue

      // Prefer verges (grass/sand/plaza) right next to the affinity anchor, falling back to path/dock only if needed.
      const surfacePenalty = here === 'grass' || here === 'sand' || here === 'plaza' ? 0 : 3
      const dist = Math.hypot(x - anchor.x, y - anchor.y)
      const jitter = hash2(x, y, seed + 101 + index * 17) * 0.25
      candidates.push({ tile: { x, y }, score: dist + surfacePenalty + jitter })
    }

    candidates.sort((a, b) => a.score - b.score || a.tile.y - b.tile.y || a.tile.x - b.tile.x)

    for (const { tile } of candidates) {
      const idx = cell(tile.x, tile.y)
      blocked[idx] = 1
      const after = reachMap(blocked, arrival)
      const ok = requiredTargets.every(target => after[cell(target.x, target.y)] === 1)
        && hasReachableNeighbor(after, tile)
        && placed.every(other => hasReachableNeighbor(after, other.tile))
      if (ok) {
        placed.push({
          ...spec,
          tile,
          x: Math.round((tile.x + 0.5) * TILE),
          y: Math.round((tile.y + 0.9) * TILE),
        })
        break
      }
      blocked[idx] = 0
    }
  }

  return placed
}
