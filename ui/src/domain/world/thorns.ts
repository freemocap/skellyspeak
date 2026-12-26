import { hash2, noise2 } from './noise'
import { findRoute, type Tile } from './route'
import { TILE, canStand, groundAt, type Plot, type TownMap } from './town'

/** Where the brambles are: on the land of every place that is still closed. They let go of it patch
 * by patch, from the side the learner comes from toward whoever is stuck there. No drawing here,
 * and nothing about what it takes. */

/** Something of theirs, by the pixel where it touches the ground. A `creeper` lies across the
 * way, `low` stays under a windowsill, `high` is over everybody's head. */
export interface Thicket {
  kind: 'creeper' | 'low' | 'high'
  x: number
  y: number
  variant: number
  /** Beside open ground, where it has begun to flower. */
  flowering: boolean
}

export interface Overgrown {
  /** The village as it can be walked now. Whoever is stuck is talked with from the edge of the thorns. */
  map: TownMap
  thickets: Thicket[]
  /** 1 on every tile the brambles have. */
  tiles: Uint8Array
  /** Where somebody who walks in is headed. */
  entry: Tile
}

/** The square is larger than a house, so more of the land is its own. */
const OWN: Record<string, number> = { plaza: 3 }
/** One thicket to so many pixels, across and down. */
const APART = { x: 35, y: 22 }
const PAVED: ReadonlySet<string> = new Set(['path', 'plaza', 'stairs', 'dock'])
/** How far a bramble hides whoever stands behind it, to each side of its foot and up from it. */
const HIDES = { low: { half: 26, up: 26 }, high: { half: 42, up: 46 } }
/** How many tiles farther from a closed place it is worth standing to be seen there. */
const WORTH = 3
/** How far from a front wall a house still has to be seen, in pixels. */
const FRONT = { half: 48, above: 56, below: 46 }

/** Every place but these is closed at first: this is where thorns let go before anything else does. */
const BEFORE: readonly string[] = ['welcome', 'plaza']

/** Let the brambles have the land of every closed place, as far as they still hold it. `stuck` is
 * where whoever belongs to a closed place is waiting. They are seen in spite of the thorns. */
export function overgrow(map: TownMap, seed: number, stuck: ReadonlyMap<string, Tile> = new Map()): Overgrown {
  const { width, height, plots } = map
  const cell = (x: number, y: number) => y * width + x
  const plaza = plots.find(plot => plot.archetypeId === 'plaza')
  const campOnly = !plaza && plots.every(plot => plot.archetypeId === 'camp')
  const asleep = plaza ? plaza.thorns !== undefined : plots.every(plot => plot.thorns !== undefined)
  const welcome = plots.find(plot => plot.archetypeId === 'welcome')
  const entry = campOnly
    ? map.arrival
    : asleep && welcome
      ? welcome.stop
      : { x: map.plaza.x, y: map.plaza.y + 3 }
  const people = plots.map(plot => ({
    at: stuck.get(plot.slotId) ?? plot.door,
    way: wayTo(map, plot, stuck.get(plot.slotId) ?? plot.door, campOnly),
  }))
  const { tiles, owners } = campOnly
    ? heldKnots(map, seed, people, plot => plot.thorns !== undefined)
    : held(map, seed, people, plot => plot.thorns !== undefined)
  if (!plots.some(plot => plot.thorns)) return { map, thickets: [], tiles, entry }

  const sight = [...stuck.values()]
  const whole = thickets(map, tiles, tiles, seed, false, sight)
  const gone = new Set<number>()
  plots.forEach((plot, owner) => {
    if (plot.thorns && plot.thorns.gone > 0) {
      for (const tile of letGo(map, seed, people, { tiles, owners, owner, whole, campOnly })) gone.add(tile)
    }
  })
  for (const tile of gone) tiles[tile] = 0
  const reached = walkable(map, tiles)
  // A clearing nobody can get into would only look like a mistake, unless somebody has just made it.
  if (!campOnly) {
    for (let index = 0; index < tiles.length; index += 1) if (!reached[index] && map.blocked[index] === 0 && !gone.has(index)) tiles[index] = 1
  }

  const blocked = map.blocked.map((shut, index) => shut || tiles[index] ? 1 : 0)
  // They begin to flower with the first reply that anybody here understands.
  const stirring = !asleep || plots.some(plot => plot.thorns && plot.thorns.gone > 0)
  const grown = thickets(map, tiles, reached, seed, stirring, sight)
  const hidden = (at: Tile) => {
    const [px, py] = [at.x * TILE + TILE / 2, at.y * TILE + 11]
    return grown.some(({ kind, x, y }) => kind !== 'creeper' && y >= py && y < py + HIDES[kind].up && Math.abs(x - px) < HIDES[kind].half)
  }
  /** As close as anybody gets to whoever is stuck, and where they can be seen if that is near by. */
  const edgeOf = (plot: Plot): Tile => {
    const to = stuck.get(plot.slotId) ?? plot.door
    let best = map.arrival
    let least = Infinity
    for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
      const away = Math.hypot(x - to.x, y - to.y)
      if (!reached[cell(x, y)] || away >= least) continue
      const cost = hidden({ x, y }) ? away + WORTH : away
      if (cost < least) { best = { x, y }; least = cost }
    }
    return best
  }
  return {
    map: { ...map, blocked, plots: plots.map(plot => plot.thorns ? { ...plot, stop: edgeOf(plot) } : plot) },
    thickets: grown, tiles, entry,
  }
}

/** The place everybody comes from: nobody is stuck in it, but thorns are all around it and have the
 * road out. `edge` is as far along the road as anybody gets, and `road` goes on from there. */
export interface Hemmed extends Overgrown { edge: Tile; road: readonly Tile[] }

/** How much room there is in front of them for people to stand and look, in tiles. */
const ROOM = 2.6

export function hemIn(map: TownMap, seed: number): Hemmed {
  const { width, height, plots, plaza, arrival } = map
  const cell = (x: number, y: number) => y * width + x
  const entry = { x: plaza.x, y: plaza.y + 3 }
  const tiles = new Uint8Array(width * height)
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
    const near = Math.min(...plots.map(plot => Math.hypot(x - plot.door.x, (y - plot.door.y + 1) * 1.1) - (OWN[plot.archetypeId] ?? 0)))
    const rim = Math.min(x, y, width - 1 - x, height - 1 - y)
    if (near + (noise2(x / 3, y / 3, seed + 61) - 0.5) * 3.4 > 4.3 || rim < 2) tiles[cell(x, y)] = 1
  }
  const clear = (at: Tile, reach: number) => {
    for (let y = Math.floor(at.y - reach); y <= at.y + reach; y += 1) for (let x = Math.floor(at.x - reach); x <= at.x + reach; x += 1)
      if (x >= 0 && y >= 0 && x < width && y < height && Math.hypot(x - at.x, y - at.y) <= reach) tiles[cell(x, y)] = 0
  }
  // Below a path they stay farther away, or whoever walks there would be hidden behind them.
  const path = (steps: readonly Tile[]) => { for (const { x, y } of steps) { clear({ x, y }, 1.5); clear({ x, y: y + 2 }, 1.5) } }
  const cost = (x: number, y: number) => canStand(map, x, y) ? (PAVED.has(groundAt(map, x, y)) ? 1 : 1.6) : Infinity
  for (const plot of plots) { path(findRoute(width, height, entry, plot.stop, cost) ?? []); clear(plot.stop, 2.2) }
  clear({ x: entry.x, y: entry.y + 1 }, 3)
  const out = findRoute(width, height, entry, arrival, cost) ?? [entry]
  // A few steps of the road are still open, so that there is somewhere to stand in front of them.
  let open = 0
  out.forEach((step, index) => { if (!tiles[cell(step.x, step.y)]) open = index })
  const last = Math.max(Math.min(3, out.length - 1), Math.min(out.length - 5, open))
  path(out.slice(0, last + 1))
  const edge = out[last]
  clear(edge, ROOM)
  const wall = new Set<number>()
  for (const step of out.slice(last + 3)) for (let dy = -1; dy <= 1; dy += 1) for (let dx = -3; dx <= 3; dx += 1) {
    const [x, y] = [step.x + dx, step.y + dy]
    if (x < 0 || x >= width || y < 0 || y >= height || Math.hypot(x - edge.x, y - edge.y) <= ROOM) continue
    tiles[cell(x, y)] = 1
    wall.add(cell(x, y))
  }
  const reached = walkable(map, tiles, entry)
  for (let index = 0; index < tiles.length; index += 1) if (!reached[index] && map.blocked[index] === 0) tiles[index] = 1
  const blocked = map.blocked.map((shut, index) => shut || tiles[index] ? 1 : 0)
  // Whoever is there, and whoever stands to either side of them, can be seen.
  const sight = [entry, edge, { x: edge.x - 2, y: edge.y + 1 }, { x: edge.x + 2, y: edge.y + 1 }]
  return { map: { ...map, blocked }, thickets: thickets(map, tiles, reached, seed, false, sight, wall), tiles, entry, edge, road: out.slice(last + 1) }
}

/** How somebody would walk to whoever is stuck at a place, if there were no thorns: to the square from
 * the welcome center, and to everywhere else from the square (or from `arrival` in open wilderness). */
function wayTo(map: TownMap, plot: Plot, person: Tile, fromArrival = false): readonly Tile[] {
  const welcome = map.plots.find(other => other.archetypeId === 'welcome')
  const from = fromArrival
    ? map.arrival
    : plot.archetypeId === 'plaza' && welcome
      ? welcome.stop
      : { x: map.plaza.x, y: map.plaza.y + 2 }
  return findRoute(map.width, map.height, from, person, (x, y) => canStand(map, x, y) ? (PAVED.has(groundAt(map, x, y)) ? 1 : 1.4) : Infinity) ?? [person]
}
/** How far to each side of that way the land belongs to the same place, whoever is nearer. */
const VERGE = 1.6
/** How far around whoever is stuck there are thorns, whatever is open next to them. */
const GRIP = 1.5
/** Radius of one wilderness bramble knot around each trapped traveler, in tiles. */
const KNOT_RADIUS = 3.2
interface Person { at: Tile; way: readonly Tile[] }

/** For wilderness camps and scenic sights (no houses): one localized knot of Babel brambles around
 * each closed person, leaving the clearing center (`map.arrival`) and trails open to roam. */
function heldKnots(map: TownMap, seed: number, people: readonly Person[], closed: (plot: Plot) => boolean): { tiles: Uint8Array; owners: Int8Array } {
  const { width, height, plots } = map
  const tiles = new Uint8Array(width * height)
  const owners = new Int8Array(width * height).fill(-1)
  const shut = plots.map(closed)
  if (!shut.includes(true)) return { tiles, owners }
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (Math.hypot(x - map.arrival.x, y - map.arrival.y) < 2.2) continue
      let bestOwner = -1
      let bestDist = Infinity
      for (let index = 0; index < plots.length; index += 1) {
        if (!shut[index]) continue
        const p = people[index].at
        const d = Math.hypot(x - p.x, y - p.y) + (noise2(x / 3, y / 3, seed + 61 + index * 7) - 0.5) * 1.4
        if (d <= KNOT_RADIUS && d < bestDist) {
          bestDist = d
          bestOwner = index
        }
      }
      if (bestOwner >= 0) {
        tiles[y * width + x] = 1
        owners[y * width + x] = bestOwner
      }
    }
  }
  return { tiles, owners }
}

/** The land of every place that is `closed`: 1 on each tile the brambles have, and whose it is. */
function held(map: TownMap, seed: number, people: readonly Person[], closed: (plot: Plot) => boolean): { tiles: Uint8Array; owners: Int8Array } {
  const { width, height, plots } = map
  const tiles = new Uint8Array(width * height)
  const owners = new Int8Array(width * height).fill(-1)
  const shut = plots.map(closed)
  if (!shut.includes(true)) return { tiles, owners }
  const from = (plot: Plot, x: number, y: number) => Math.hypot(x - plot.door.x, y - plot.door.y + 1) - (OWN[plot.archetypeId] ?? 0)
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
    const ragged = (index: number) => from(plots[index], x, y) + (shut[index] ? 0 : (noise2(x / 3, y / 3, seed + 61) - 0.5) * 2.4)
    let nearest = 0
    for (let index = 1; index < plots.length; index += 1) if (ragged(index) < ragged(nearest)) nearest = index
    if (shut[nearest]) { tiles[y * width + x] = 1; owners[y * width + x] = nearest }
  }
  const around = (at: Tile, reach: number, each: (index: number) => void) => {
    for (let y = Math.floor(at.y - reach); y <= at.y + reach; y += 1) for (let x = Math.floor(at.x - reach); x <= at.x + reach; x += 1)
      if (x >= 0 && y >= 0 && x < width && y < height && Math.hypot(x - at.x, y - at.y) <= reach) each(y * width + x)
  }
  // The way to each place has to open with that place, even over somebody else's land. Where two
  // ways meet, whoever comes first in line has it.
  for (let index = plots.length - 1; index >= 0; index -= 1) if (shut[index]) for (const step of people[index].way) around(step, VERGE, tile => { if (tiles[tile]) owners[tile] = index })
  // Whatever is open can be walked to, and there is room in front of it.
  const clear = (at: Tile, reach: number) => around(at, reach, tile => { tiles[tile] = 0 })
  plots.forEach((plot, index) => {
    if (shut[index]) return
    const way = findRoute(width, height, map.arrival, plot.stop, (x, y) => canStand(map, x, y) ? (PAVED.has(groundAt(map, x, y)) ? 1 : 1.6) : Infinity)
    for (const step of way ?? []) clear(step, 1.5)
    clear(plot.stop, 2.4)
  })
  plots.forEach((_, index) => { if (shut[index]) around(people[index].at, GRIP, tile => { tiles[tile] = 1; owners[tile] = index }) })
  return { tiles, owners }
}

/** The tiles that go with the patches of one place that have let go. Each patch is as many brambles as
 * any other, so that every one of them can be seen to go. They go in the order in which somebody
 * would work their way in: along the way first, to both sides of it next, and around whoever is stuck
 * there last. The order stays the same whatever else has been opened since. */
function letGo(map: TownMap, seed: number, people: readonly Person[], { tiles, owners, owner, whole, campOnly }: { tiles: Uint8Array; owners: Int8Array; owner: number; whole: readonly Thicket[]; campOnly?: boolean }): number[] {
  const { width, height, plots } = map
  const [plot, { at, way }] = [plots[owner], people[owner]]
  const outside = campOnly
    ? walkable(map, tiles)
    : walkable(map, held(map, seed, people, other => other === plot || !BEFORE.includes(other.archetypeId)).tiles)
  const away = distances(outside, width)
  const turn = (index: number) => {
    const [x, y] = [index % width, Math.floor(index / width)]
    const aside = way.reduce((least, step) => Math.min(least, Math.hypot(x - step.x, y - step.y)), Infinity)
    const far = away[index] + aside * 1.5
    return far / (far + Math.hypot(x - at.x, y - at.y) * 1.4 + 0.01)
  }
  const under = ({ x, y }: Thicket) => Math.min(height - 1, Math.max(0, Math.floor((y - 1) / TILE))) * width + Math.min(width - 1, Math.max(0, Math.floor(x / TILE)))
  const mine = whole.map(under).filter(index => owners[index] === owner).map(turn).sort((a, b) => a - b)
  const { gone, all } = plot.thorns!
  const last = mine[Math.round((mine.length * Math.min(gone, all)) / all) - 1]
  if (last === undefined) return []
  return [...owners.keys()].filter(index => owners[index] === owner && tiles[index] === 1 && turn(index) <= last)
}

/** How many steps every tile is from the nearest one that is `marked`. */
function distances(marked: Uint8Array, width: number): Uint16Array {
  const steps = new Uint16Array(marked.length).fill(65535)
  let ring = [...marked.keys()].filter(index => marked[index] === 1)
  for (const index of ring) steps[index] = 0
  for (let away = 1; ring.length > 0; away += 1) {
    const next: number[] = []
    for (const index of ring) for (const to of [index % width > 0 ? index - 1 : -1, index % width < width - 1 ? index + 1 : -1, index - width, index + width]) {
      if (to < 0 || to >= steps.length || steps[to] <= away) continue
      steps[to] = away
      next.push(to)
    }
    ring = next
  }
  return steps
}

/** Every tile that somebody can get to, coming up the road or `from` somewhere else. */
function walkable(map: TownMap, tiles: Uint8Array, from: Tile = map.arrival): Uint8Array {
  const { width, height } = map
  const reached = new Uint8Array(width * height)
  const ahead = [from.y * width + from.x]
  reached[ahead[0]] = 1
  for (let at = ahead.pop(); at !== undefined; at = ahead.pop()) {
    const x = at % width
    const y = (at - x) / width
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const next = (y + dy) * width + x + dx
      if (x + dx < 0 || y + dy < 0 || x + dx >= width || y + dy >= height || reached[next] || map.blocked[next] || tiles[next]) continue
      reached[next] = 1
      ahead.push(next)
    }
  }
  return reached
}

/** Where the brambles stand. A village asleep under them has to stay recognizable: its houses,
 * its well, part of its paving and whoever lives there can be seen. On the tiles of a `wall` they
 * stand high and close together, whatever is under them. */
function thickets(map: TownMap, tiles: Uint8Array, reached: Uint8Array, seed: number, stirring: boolean, sight: readonly Tile[], wall: ReadonlySet<number> = new Set()): Thicket[] {
  const { width, height, plots } = map
  const has = (x: number, y: number) => x >= 0 && y >= 0 && x < width && y < height && tiles[y * width + x] === 1
  const beside = (x: number, y: number) => {
    for (let dy = -2; dy <= 2; dy += 1) for (let dx = -2; dx <= 2; dx += 1)
      if (x + dx >= 0 && y + dy >= 0 && x + dx < width && y + dy < height && reached[(y + dy) * width + x + dx]) return true
    return false
  }
  const people = sight.map(tile => ({ x: tile.x * TILE + TILE / 2, y: tile.y * TILE + 11 }))
  const grown: Thicket[] = []
  for (let row = 0; row * APART.y < height * TILE + 30; row += 1) for (let column = 0; column * APART.x < width * TILE + 30; column += 1) {
    const roll = (kind: number) => hash2(column, row, seed + kind)
    const x = Math.round((column + (row % 2) / 2) * APART.x + (roll(3) - 0.5) * 14)
    const y = Math.round(row * APART.y + (roll(4) - 0.5) * 9)
    const [tx, ty] = [Math.floor(x / TILE), Math.floor((y - 1) / TILE)]
    // At the lower edge they lean in from outside.
    const at = { x: Math.min(width - 1, Math.max(0, tx)), y: Math.min(height - 1, Math.max(0, ty)) }
    if (!has(at.x, at.y)) continue
    const ground = groundAt(map, at.x, at.y)
    if (ground === 'water' || ground === 'cliff') continue
    if (wall.has(at.y * width + at.x)) {
      const covers = ({ half, up }: { half: number; up: number }) => people.some(person => Math.abs(x - person.x) < half && y > person.y - 2 && y < person.y + up)
      const kind = !covers(HIDES.high) ? 'high' : !covers(HIDES.low) ? 'low' : null
      if (kind) grown.push({ kind, x, y, variant: Math.floor(roll(7) * 1000), flowering: false })
      continue
    }
    if (people.some(person => Math.abs(x - person.x) < 24 && y > person.y - 2 && y < person.y + 34)) continue
    const paved = PAVED.has(ground)
    let low = false
    let spare = roll(12)
    for (const { archetypeId, tier, foot } of plots) {
      const [across, down] = [Math.abs(x - foot.x), y - foot.y]
      if (archetypeId === 'plaza') { if (across < 48 && down > -30 && down < 26) { low = true; spare *= 0.4 } continue }
      if (tier < 1) { if (across < 20 && down > -4 && down < 30) spare = 0; continue }
      if (across < FRONT.half - 4 && down > -FRONT.above && down < 4) spare = 0
      else if (across < FRONT.half && down >= 4 && down < FRONT.below) { low = true; spare *= 0.55 }
    }
    if (ground === 'plaza') low = true
    if (spare < (paved ? 0.45 : 0.17)) continue
    const variant = Math.floor(roll(7) * 1000)
    if (paved && roll(8) > 0.45) grown.push({ kind: 'creeper', x, y, variant, flowering: false })
    else grown.push({ kind: low ? 'low' : 'high', x, y, variant, flowering: stirring && beside(at.x, at.y) })
  }
  return grown
}
