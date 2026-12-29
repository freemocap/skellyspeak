import { noise2 } from './noise'
import { findRoute, type Tile } from './route'
import type { Ground, Plot, TownSetting } from './town'

/** How the land of a village lies: its slopes, its water, its beaches. All of it is there before anybody builds, and still
 * no slope and no river runs through a house, because nobody builds in one. */

export interface Land { width: number; height: number; ground: Ground[] }
/** How much room a place needs: half its width, and its depth behind the front. */
export type Room = { half: number; depth: number }

/** The square, a little larger than its paving. */
const SQUARE = { x: 6.2, y: 4.4 }
/** What it costs a slope or a river to be a tile away from where it should run, to turn, and to go through somebody's house. */
const COSTS = { away: 1, turn: 0.35, through: 60 }
/** How far from where it should run one can be, in tiles. */
const REACH = 7

/** A line across the village, step by step: how far from where it should run it has to be, so as to go around everything
 * that is in its way. */
function around(steps: number, turns: number, cost: (step: number, shift: number) => number): number[] {
  const size = REACH * 2 + 1, from: Int8Array[] = []
  let sum = Float64Array.from({ length: size }, (_, n) => cost(0, n - REACH))
  for (let step = 1; step < steps; step += 1) {
    const [next, came] = [new Float64Array(size), new Int8Array(size)]
    for (let n = 0; n < size; n += 1) {
      let [least, best] = [Infinity, n]
      for (let before = Math.max(0, n - turns); before <= Math.min(size - 1, n + turns); before += 1) { const so = sum[before] + Math.abs(n - before) * COSTS.turn; if (so < least - 1e-9) [least, best] = [so, before] }
      next[n] = least + cost(step, n - REACH)
      came[n] = best
    }
    from.push(came)
    sum = next
  }
  let at = sum.reduce((best, value, n) => value < sum[best] - 1e-9 || (Math.abs(value - sum[best]) <= 1e-9 && Math.abs(n - REACH) < Math.abs(best - REACH)) ? n : best, 0)
  const shifts = [at - REACH]
  for (let step = steps - 2; step >= 0; step -= 1) { at = from[step][at]; shifts.push(at - REACH) }
  return shifts.reverse()
}

/** Where people build: their houses, the row in front of the door, and the square. */
function builtOn(plots: readonly Plot[], roomOf: (archetypeId: string) => Room): (x: number, y: number) => boolean {
  return (x, y) => plots.some(({ archetypeId, door }) => {
    if (archetypeId === 'plaza') return ((x - door.x) / SQUARE.x) ** 2 + ((y - door.y) / SQUARE.y) ** 2 <= 1
    const { half, depth } = roomOf(archetypeId)
    return Math.abs(x - door.x) <= half && y >= door.y - depth && y <= door.y
  })
}

/** Shapes the land of a village around whoever will live there. */
export function shapeLand({ width: W, height: H, ground }: Land, setting: TownSetting, seed: number, plots: readonly Plot[], roomOf: (archetypeId: string) => Room): void {
  const cell = (x: number, y: number) => y * W + x
  const taken = builtOn(plots, roomOf)
  const wall = (x: number, y: number) => plots.some(({ archetypeId, door }) => { const { half, depth } = roomOf(archetypeId); return depth > 0 && Math.abs(x - door.x) <= half && y >= door.y - depth && y < door.y })
  const plaza = plots.find(plot => plot.archetypeId === 'plaza')!.door
  const pay = (shift: number, through: number) => Math.abs(shift) * COSTS.away + through * COSTS.through

  /** A slope from side to side, two tiles high, without one-tile chips in it. */
  const slope = (base: number, span: number, sample: number, from: number, least: number, most: number) => {
    const rough = Array.from({ length: W }, (_, x) => base + Math.round((noise2(x / 7, sample, from) - 0.5) * span))
    const rows = rough.map((row, x) => x > 0 && x < W - 1 && rough[x - 1] === rough[x + 1] ? rough[x - 1] : row)
    const shifts = around(W, 1, (x, shift) => { const row = rows[x] + shift; return row < least || row > most ? 1e4 : pay(shift, Number(taken(x, row)) + Number(taken(x, row + 1))) })
    const line = rows.map((row, x) => row + shifts[x])
    line.forEach((row, x) => { for (const y of [row, row + 1]) ground[cell(x, y)] = 'cliff' })
    return line
  }
  /** Water from the top of the village to its lower edge, `from` some row on. */
  const river = (middle: (y: number) => number, half: number, from: (x: number) => number = () => -1) => {
    const shifts = around(H, 1, (y, shift) => { let through = 0; const at = middle(y) + shift; for (let x = Math.ceil(at - half); x < at + half; x += 1) if (x < 0 || x >= W) through += 0.02; else if (taken(x, y)) through += 1; return pay(shift, through) })
    for (let y = 0; y < H; y += 1) for (let x = 0; x < W; x += 1) if (Math.abs(x - middle(y) - shifts[y]) < half && y > from(x)) ground[cell(x, y)] = 'water'
  }
  const flight = (line: readonly number[], x: number) => { for (const column of [x, x + 1]) for (const y of [line[column], line[column] + 1]) if (ground[cell(column, y)] === 'cliff') ground[cell(column, y)] = 'stairs' }
  /** Steps up a slope, as near as they can be to where people want to go, and as many more as it takes to get to every house. */
  const steps = (line: readonly number[], wanted: number) => {
    const rough = (x: number) => Math.abs(line[x] - line[x + 1]) + (line[x - 1] !== line[x] ? 0.2 : 0) + (line[x + 2] !== line[x + 1] ? 0.2 : 0)
    const shut = (x: number) => [x, x + 1].some(column => wall(column, line[column] - 1) || wall(column, line[column] + 2) || wall(column, line[column]) || wall(column, line[column] + 1))
    let [best, least] = [wanted, Infinity]
    for (let x = 2; x < W - 3; x += 1) { const cost = Math.abs(x - wanted) + rough(x) * 0.6 + (shut(x) ? 100 : 0); if (cost < least) [best, least] = [x, cost] }
    flight(line, best)
    for (const { door, archetypeId } of plots) if (archetypeId !== 'plaza') {
      // Two flights side by side would be one that is far too wide.
      const beside = (x: number) => [-2, -1, 2, 3].some(aside => x + aside >= 0 && x + aside < W && [line[x], line[x] + 1].some(y => ground[cell(x + aside, y)] === 'stairs' || ground[cell(x + aside, Math.min(H - 1, y + 1))] === 'stairs'))
      const way = findRoute(W, H, door, { x: plaza.x, y: plaza.y + 2 }, (x, y) => wall(x, y) ? Infinity : ground[cell(x, y)] === 'cliff' ? 9 + (x < W - 2 && x > 1 ? rough(x) * 2 + (shut(x) ? 12 : 0) + (beside(x) ? 30 : 0) : 40) : 1, false)
      for (const { x, y } of way ?? []) if (ground[cell(x, y)] === 'cliff') flight(line, Math.min(W - 2, x))
    }
  }

  const each = (visit: (x: number, y: number) => void) => { for (let y = 0; y < H; y += 1) for (let x = 0; x < W; x += 1) visit(x, y) }
  switch (setting) {
    case 'harbor':
      each((x, y) => {
        const shore = H - 5.6 + (noise2(x / 6, 3, seed) - 0.5) * 2
        if (y >= shore) ground[cell(x, y)] = 'water'
        else if (y >= shore - 2.2) ground[cell(x, y)] = 'sand'
      })
      return
    // A stream down the east side.
    case 'crossroads': river(y => W - 2.6 + Math.sin(y / 4.4 + seed % 7) * 1.1, 1.35); return
    case 'river-crossing': river(y => 14.5 + Math.sin(y / 4.5 + (seed % 7)) * 0.9, 1.55); return
    case 'hillside': {
      const line = slope(10, 2, 9, seed, 3, H - 6)
      // A brook runs along the foot of the slope and off the southern edge.
      river(y => 2.8 + Math.sin(y / 4.2) * 0.9, 1.1, x => line[x] + 1)
      steps(line, plaza.x + 3)
      return
    }
    case 'mountain-pass':
      steps(slope(9, 1.6, 9, seed, 3, 14), plaza.x)
      steps(slope(H - 5, 1.2, 19, seed + 3, H - 9, H - 3), plaza.x + 6)
      return
    case 'desert-oasis':
      each((x, y) => {
        const oasis = ((x - 20) / 13.5) ** 2 + ((y - 14.5) / 9.5) ** 2 + (noise2(x / 6, y / 6, seed + 13) - 0.5) * 0.25
        const spring = ((x - 20) / 2.6) ** 2 + ((y - 11) / 1.45) ** 2
        ground[cell(x, y)] = spring <= 1 ? 'water' : oasis <= 1 ? 'grass' : 'sand'
      })
      return
    case 'island-ferry':
      each((x, y) => {
        // Its corners are round towards the sea.
        const corner = Math.max(0, y - (H - 13)) ** 2 * 0.032
        const south = H - 4.4 + (noise2(x / 6, 3, seed) - 0.5) * 1.6 - (Math.max(0, Math.abs(x - (W - 1) / 2) - W * 0.3) ** 2) * 0.05
        const west = 2.4 + (noise2(3, y / 5, seed + 7) - 0.5) * 1.2 + corner, east = W - 3 + (noise2(7, y / 5, seed + 11) - 0.5) * 1.2 - corner
        if (y >= south || x < west || x >= east) ground[cell(x, y)] = 'water'
        else if (y >= south - 2 || x < west + 1.8 || x >= east - 1.8) ground[cell(x, y)] = 'sand'
      })
      return
    case 'plaza-cathedral':
  }
}

/** Where the road from a mountain pass goes down, and where that takes whoever walks in. */
export const stepsDown = ({ width, height, ground }: Land, from: number): Tile | null => {
  for (let y = height - 1; y >= from; y -= 1) for (let x = 0; x < width; x += 1) if (ground[y * width + x] === 'stairs') return { x, y }
  return null
}

/** What people make of the same land in another village: whose house is where. */
const HOUSES: readonly string[] = ['shop', 'home', 'cafe', 'workshop']
export function rearranged<S extends { archetypeId: string; x: number; y: number }>(slots: readonly S[], variant: number): readonly S[] {
  const turn = (variant >> 1) & 3, houses = slots.filter(({ archetypeId }) => HOUSES.includes(archetypeId))
  if (turn === 0 || houses.length < 2) return slots
  return slots.map(slot => { const nth = houses.indexOf(slot); if (nth < 0) return slot; const { x, y } = houses[(nth + turn) % houses.length]; return { ...slot, x, y } })
}
