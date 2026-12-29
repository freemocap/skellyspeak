import type { RegionLook } from '../../generated/contracts'
import { fractal2, hash2, noise2, sequence } from './noise'
import { findRoute, type Tile } from './route'
import { TILE, type Ground, type Placed, type Plot, type TownMap } from './town'
import type { Kind } from './land'

/** Deterministic wilderness and scenic sight layouts generated from what the overland map says
 * about a spot: climate/biome, elevation, nearby sea direction, and river size. Uses the exact
 * same `TownMap` format as villages so `paintingGround`, `dressingStage`, and `town/engine.ts`
 * render wilderness and sights with zero duplicated painters. */

export const WILD_WIDTH = 56
export const WILD_HEIGHT = 40

export interface SeaHint {
  dx: number
  dy: number
  near: number
}

export interface WildAsk {
  seed: number
  kind: Kind | 'sea'
  /** 0 is flat, 1 is high mountain. */
  high: number
  /** Direction toward nearby sea, or null when inland. */
  sea: SeaHint | null
  /** 0 = no river, 1..9 = river width. */
  river: number
  /** Western hemisphere flag (cactus/agave flora in arid biomes). */
  west: boolean
  /** What there is to see here, behind the clearing. */
  sight?: SightRoom
  /** Slot ids of people to place in this clearing (1..=3). */
  slots: readonly { slotId: string; archetypeId: string; tier: number; thorns?: { gone: number; all: number } }[]
}

/** The ground that something needs which people come to see. Nobody walks on it, and nothing else grows there. */
export interface SightRoom {
  /** How many tiles it takes from left to right, and from the clearing back. */
  wide: number
  deep: number
  /** Land of its own, by tiles to the right of its middle and back from its front edge. */
  ground?: (right: number, back: number) => Ground | null
  /** It lies in the sea, which begins right behind the clearing. */
  sea?: boolean
}

/** What the same land is like where nobody goes, any number of tiles away. */
export interface Beyond {
  ground: (x: number, y: number) => Ground
  grows: (x: number, y: number) => 'tree' | 'rock' | 'bush' | 'flowers' | null
  /** Its water is the sea, where no reeds grow. */
  salt: boolean
  /** The clearing that the brambles leave free around whoever is there, and around what there is to see: its middle, and
   * how far that is from its edge. */
  clearing: { x: number; y: number; wide: number; deep: number }
}

export interface WildLayout {
  map: TownMap
  look: RegionLook
  snowy: boolean
  posts: ReadonlyMap<string, Tile>
  middle: Tile
  exit: Tile
  /** The front edge of what there is to see behind the clearing, in its middle. */
  sight: Tile | null
  beyond: Beyond
}

type Grass = RegionLook['grass']

const GROWS: Record<
  Kind | 'sea',
  { grass: Grass; trees: RegionLook['trees']; woods: number; rocks: number; bushes: number; flowers: number; snowy?: boolean }
> = {
  sea: { grass: 'sand', trees: ['palm'], woods: 0.02, rocks: 0.02, bushes: 0.02, flowers: 0 },
  jungle: { grass: 'lush', trees: ['palm', 'banana', 'oak', 'oak'], woods: 0.3, rocks: 0.008, bushes: 0.07, flowers: 0.06 },
  temperate: { grass: 'meadow', trees: ['oak', 'birch', 'oak', 'maple'], woods: 0.17, rocks: 0.012, bushes: 0.05, flowers: 0.08 },
  taiga: { grass: 'alpine', trees: ['pine', 'pine', 'birch'], woods: 0.27, rocks: 0.02, bushes: 0.03, flowers: 0.03 },
  savanna: { grass: 'dry', trees: ['olive', 'oak'], woods: 0.05, rocks: 0.014, bushes: 0.05, flowers: 0.03 },
  steppe: { grass: 'dry', trees: ['birch'], woods: 0.014, rocks: 0.012, bushes: 0.04, flowers: 0.12 },
  desert: { grass: 'sand', trees: ['palm'], woods: 0.02, rocks: 0.035, bushes: 0.02, flowers: 0 },
  tundra: { grass: 'alpine', trees: ['pine'], woods: 0.006, rocks: 0.05, bushes: 0.04, flowers: 0.07 },
  rock: { grass: 'alpine', trees: ['pine', 'cypress'], woods: 0.07, rocks: 0.07, bushes: 0.03, flowers: 0.04 },
  snowcap: { grass: 'alpine', trees: ['pine'], woods: 0.06, rocks: 0.06, bushes: 0, flowers: 0, snowy: true },
  ice: { grass: 'alpine', trees: ['pine'], woods: 0, rocks: 0.035, bushes: 0, flowers: 0, snowy: true },
}

/** The trees of a kind of land, and how much of it is woods, by how much is where most people live. */
export const woodsOf = (kind: Kind): { trees: RegionLook['trees']; much: number } => ({ trees: GROWS[kind].trees, much: GROWS[kind].woods / GROWS.temperate.woods })

export function wildLookFor(ask: Pick<WildAsk, 'seed' | 'kind' | 'west'>, forVillage = false): RegionLook {
  const g = GROWS[ask.kind] ?? GROWS.temperate
  const pick = <X,>(n: number, list: readonly X[]) => list[Math.floor(hash2(ask.seed, n, 91) * list.length)]
  const warm = ask.kind === 'jungle' || ask.kind === 'savanna' || ask.kind === 'desert'
  const cold = ask.kind === 'taiga' || ask.kind === 'tundra' || ask.kind === 'snowcap' || ask.kind === 'ice' || ask.kind === 'rock'
  const paints = pick(1, [
    ['ochre', 'rose', 'white'],
    ['cobalt', 'rose', 'ochre'],
    ['mint', 'white', 'sky'],
    ['cream', 'ochre', 'rose'],
  ] as const)
  const accents = pick(2, [
    ['teal', 'red', 'gold'],
    ['orange', 'leaf', 'violet'],
    ['cobalt', 'orange', 'pink'],
    ['red', 'gold', 'teal'],
  ] as const)
  return {
    grass: g.grass,
    paving: forVillage ? pick(3, warm ? ['dirt', 'dirt', 'cobble'] : ['cobble', 'flagstone', 'dirt']) : 'dirt',
    stone: warm || !forVillage ? 'limestone' : 'stone',
    cliff: ask.kind === 'desert' ? 'limestone' : 'stone',
    wall: pick(4, cold ? ['timber', 'logs', 'stone'] : warm ? ['stucco', 'boards', 'stucco', 'lattice'] : ['stucco', 'timber', 'stone', 'brick']),
    paints: [...paints],
    roof: pick(5, cold ? ['steep', 'chalet', 'gable'] : ask.kind === 'desert' ? ['flat', 'dome'] : warm ? ['gable', 'thatch', 'flat'] : ['gable', 'gable', 'eaves']),
    roof_paint: pick(6, warm ? ['clay', 'thatch', 'clay'] : ['clay', 'slate', 'teal']),
    frame: 'wood',
    accents: [...accents],
    arched: warm,
    chimneys: cold,
    trees: [...g.trees, ...(ask.west && ask.kind === 'desert' ? (['cactus', 'cactus', 'cactus'] as const) : [])],
    shrubs: ask.west && (ask.kind === 'desert' || ask.kind === 'savanna') ? ['agave', 'bush'] : ['bush'],
    lamp: 'iron',
    landmark: 'none',
    snowy_winter: Boolean(g.snowy),
  }
}

/** A slope is as high as two tiles, and there is another one so many rows farther up. */
const TERRACE = 10
/** How far from the clearing it takes until the woods are as thick as they get, in tiles. */
const THICKENS = 26

/** Generates a deterministic wilderness / sight `TownMap` with trails, water/cliff features,
 * flora/rocks, and guaranteed-reachable standing posts for each person slot. */
export function layWild(ask: WildAsk): WildLayout {
  const W = WILD_WIDTH
  const H = WILD_HEIGHT
  const { seed, sight: room } = ask
  const grows = GROWS[ask.kind] ?? GROWS.temperate
  const random = sequence(seed * 31 + 7)
  const ground: Ground[] = Array.from({ length: W * H }, () => 'grass')
  const cell = (x: number, y: number) => y * W + x
  const within = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H

  const middle: Tile = {
    x: 27 + Math.round((random() - 0.5) * 4),
    y: 22 + Math.round((random() - 0.5) * 2),
  }
  // What there is to see stands on ground of its own.
  const site = room ? { x: middle.x, y: middle.y - 4 } : null, half = Math.ceil((room?.wide ?? 0) / 2), deep = room?.deep ?? 0
  const sea = room?.sea ? { dx: 0, dy: -1, near: 0 } : ask.sea
  const slope = !room && ask.high > 0.3 && !(sea && sea.dy < 0.3)
  const rough = (x: number) => 11 + Math.round((noise2(x / 7, 9, seed) - 0.5) * 4)
  const browAt = (x: number) => rough(x - 1) === rough(x + 1) ? rough(x - 1) : rough(x)

  const side = random() < 0.5 ? -1 : 1
  const bed = middle.x + side * Math.max(12 + random() * 5, half + 4)
  const wide = 0.9 + ask.river * 0.17
  const phase = random() * 6
  const pond = !sea && !room && !ask.river && (ask.kind === 'temperate' || ask.kind === 'jungle' || ask.kind === 'taiga' || ask.kind === 'tundra') && random() < 0.55
    ? { x: middle.x - side * 17, y: middle.y + 7 - random() * 5, r: 3.4 + random() * 1.8 }
    : null

  /** What the land is like at any spot of it, however far from here. */
  const landAt = (x: number, y: number): Ground => {
    const drift = (fractal2(x / 8, y / 8, seed + 3, 2) - 0.5) * 0.5, up = slope ? browAt(x) - y : -2
    const low = up < -1
    let is: Ground = up === 0 || up === -1 || (up > 1 && up % TERRACE < 2) ? 'cliff' : 'grass'
    if (ask.river > 0 && low && Math.abs(x - bed - Math.sin(y / 4.6 + phase) * 2.2 - (noise2(y / 5, 4, seed) - 0.5) * 3) < wide) is = 'water'
    if (pond && low && Math.hypot((x - pond.x) / 1.5, y - pond.y) < pond.r + drift * 5) is = 'water'
    if (sea && low) {
      // Whatever lies in the sea has it right behind the clearing, from one end of the land to the other.
      const out = room?.sea && site ? 0.5 + (site.y - 1.4 - y) * 0.09 + drift * 0.34 : ((x - middle.x) / 27) * sea.dx + ((y - middle.y) / 18) * sea.dy + drift * 0.5
      if (out > 0.5 + sea.near * 0.1) is = 'water'
      else if (out > 0.33 + sea.near * 0.1 && is === 'grass') is = 'sand'
    }
    return is
  }
  const onSite = (x: number, y: number, more = 0) => site !== null && Math.abs(x - site.x) <= half + more && y <= site.y + more && y > site.y - deep - more
  for (let y = 0; y < H; y += 1) for (let x = 0; x < W; x += 1) {
    const own = site && onSite(x, y) ? room?.ground?.(x - site.x, site.y - y) ?? null : null, here = own ?? landAt(x, y)
    ground[cell(x, y)] = !own && !room?.sea && onSite(x, y, 1) ? 'grass' : here
  }

  // Ensure the center landing tile and immediate ring stay dry walkable ground.
  for (let dy = -1; dy <= 1; dy += 1) {
    for (let dx = -1; dx <= 1; dx += 1) {
      const cx = middle.x + dx
      const cy = middle.y + dy
      if (within(cx, cy) && (ground[cell(cx, cy)] === 'water' || ground[cell(cx, cy)] === 'cliff')) {
        ground[cell(cx, cy)] = 'grass'
      }
    }
  }

  const up = middle.x + (side > 0 ? -8 : 7)
  if (slope) {
    for (let y = 2; y < H; y += 1) {
      for (const x of [up, up + 1]) {
        if (within(x, y) && ground[cell(x, y)] === 'cliff') ground[cell(x, y)] = 'stairs'
      }
    }
  }

  const trail = (from: Tile, to: Tile) => {
    const way = findRoute(
      W,
      H,
      from,
      to,
      (x, y) => {
        const g = ground[cell(x, y)]
        if (g === 'cliff' || onSite(x, y, 1)) return Infinity
        if (g === 'path' || g === 'stairs' || g === 'dock') return 0.5
        return (g === 'water' ? 6 : 1.2) + noise2(x / 3, y / 3, seed + 5) * 2.4
      },
      false,
    )
    for (const s of way ?? []) {
      for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
        if (!within(s.x + dx, s.y + dy)) continue
        const n = cell(s.x + dx, s.y + dy)
        if (ground[n] === 'grass' || ground[n] === 'sand') ground[n] = 'path'
        else if (ground[n] === 'water') ground[n] = 'dock'
      }
    }
  }

  const candidateEnds: Tile[] = [
    { x: 0, y: middle.y + Math.round((random() - 0.5) * 8) },
    { x: W - 1, y: middle.y + Math.round((random() - 0.5) * 8) },
    { x: middle.x + Math.round((random() - 0.5) * 16), y: H - 1 },
    // Nobody makes a road around a mountain, or through a lake.
    ...(slope || room ? [] : [{ x: middle.x + Math.round((random() - 0.5) * 16), y: 0 }]),
  ]
  const ends = candidateEnds
    .filter(e => within(e.x, e.y) && ground[cell(e.x, e.y)] !== 'water' && ground[cell(e.x, e.y)] !== 'cliff')
    .sort((a, b) => hash2(a.x, a.y, seed) - hash2(b.x, b.y, seed))
    .slice(0, 2)

  if (ask.kind !== 'ice') {
    for (const e of ends) trail(e, middle)
  }
  if (slope) trail({ x: up, y: 4 }, middle)
  // Up to what there is to see.
  if (site && !room?.sea) trail({ x: middle.x, y: site.y + 2 }, middle)

  const blocked = new Uint8Array(W * H)
  for (let i = 0; i < blocked.length; i += 1) {
    if (ground[i] === 'water' || ground[i] === 'cliff' || onSite(i % W, Math.floor(i / W))) blocked[i] = 1
  }

  // BFS reachability from `middle` so every person stands on reachable dry ground.
  const reach = new Float32Array(W * H).fill(Infinity)
  const queue: Tile[] = [middle]
  reach[cell(middle.x, middle.y)] = 0
  for (let i = 0; i < queue.length; i += 1) {
    const q = queue[i]
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = q.x + dx
      const y = q.y + dy
      if (within(x, y) && !blocked[cell(x, y)] && reach[cell(x, y)] === Infinity) {
        reach[cell(x, y)] = reach[cell(q.x, q.y)] + 1
        queue.push({ x, y })
      }
    }
  }

  const chosenPosts: Tile[] = []
  const clearAround = (x: number, y: number, allowPath: boolean) => {
    for (let d = -1; d <= 1; d += 1) {
      for (let e = -1; e <= 2; e += 1) {
        if (!within(x + e, y + d) || blocked[cell(x + e, y + d)]) return false
        if (!allowPath && ground[cell(x + e, y + d)] === 'path') return false
      }
    }
    return true
  }

  /** Nobody could be seen there. */
  const behind = (x: number, y: number) => site !== null && y <= site.y && Math.abs(x - site.x) <= half + 1
  for (let n = 0; n < ask.slots.length; n += 1) {
    let best: Tile | null = null
    let least = Infinity
    const wish = n === 0 ? 8.5 : 11.5
    for (const allowPath of [false, true]) {
      for (let y = 5; y < H - 3; y += 1) {
        for (let x = 4; x < W - 5; x += 1) {
          if (reach[cell(x, y)] > 60 || behind(x, y) || !clearAround(x, y, allowPath)) continue
          const near = Math.min(...[middle, ...chosenPosts].map(p => Math.hypot(p.x - x, p.y - y)))
          if (near < (allowPath ? 4.5 : 7.5)) continue
          const score = Math.abs(near - wish) * 1.6 + hash2(x, y, seed + n * 7) * 5
          if (score < least) {
            least = score
            best = { x, y }
          }
        }
      }
      if (best) break
    }
    // Ultimate fallback: pick a reachable tile near middle if terrain was unusually tight.
    if (!best) {
      best = queue[Math.min(queue.length - 1, 12 + n * 10)] ?? middle
    }
    chosenPosts.push(best)
  }

  const props: Placed[] = []
  const standing: { x: number; y: number }[] = []
  const keep = [middle, ...chosenPosts, ...chosenPosts.map(p => ({ x: p.x + 2, y: p.y }))]
  const put = (kind: Placed['kind'], x: number, y: number, variant: number, solid: boolean) => {
    props.push({ kind, x: Math.round(x * TILE), y: Math.round(y * TILE), variant, slotId: null })
    if (solid) {
      const tx = Math.floor(x)
      const ty = Math.floor(y - 0.01)
      if (within(tx, ty)) blocked[cell(tx, ty)] = 1
    }
    standing.push({ x, y })
  }
  const crowded = (x: number, y: number, r: number) =>
    standing.some(o => Math.abs(o.x - x) < r && Math.abs(o.y - y) < r * 0.8)
  const beside = (x: number, y: number, kinds: readonly Ground[]) => {
    for (let d = -1; d <= 1; d += 1) {
      for (let e = -1; e <= 1; e += 1) {
        if (within(x + e, y + d) && kinds.includes(ground[cell(x + e, y + d)])) return true
      }
    }
    return false
  }

  /** What grows on open ground at a spot: more trees where the woods are, and the more the farther it is from here. */
  const growing = (x: number, y: number): ReturnType<Beyond['grows']> => {
    const chance = hash2(x, y, seed + 31), far = Math.min(1, Math.hypot(x - middle.x, (y - middle.y) * 1.3) / THICKENS)
    if (chance < grows.woods * (noise2(x / 5, y / 5, seed + 41) > 0.6 - far * 0.08 ? 1.5 : 0.42) * (0.8 + far)) return 'tree'
    return chance > 1 - grows.rocks ? 'rock' : chance > 1 - grows.rocks - grows.bushes ? 'bush' : chance > 1 - grows.rocks - grows.bushes - grows.flowers ? 'flowers' : null
  }

  for (let y = 1; y <= H; y += 1) {
    for (let x = 0; x < W; x += 1) {
      const chance = hash2(x, y, seed + 31)
      const wx = x + 0.5 + (hash2(x, y, seed + 32) - 0.5) * 0.7
      const wy = y + (hash2(x, y, seed + 33) - 0.5) * 0.6
      const row = Math.min(H - 1, Math.max(0, Math.floor(wy - 0.01)))
      const here = ground[cell(x, row)]
      if (keep.some(k => Math.abs(k.x + 0.5 - wx) < 2.4 && wy > k.y - 1.4 && wy < k.y + 4)) continue
      // Nothing grows in it, and nothing right in front of it that would hide it.
      if (site && Math.abs(wx - site.x) < half + 1 && wy > site.y - deep - 1 && wy < site.y + 2.4) continue
      if (here === 'sand' && chance > 0.965 && !crowded(wx, wy, 1.4)) {
        put('rock', wx, wy, Math.floor(chance * 900), true)
        continue
      }
      if (here === 'water' && !sea && chance > 0.74 && beside(x, row, ['grass'])) {
        put('reeds', wx, wy, Math.floor(chance * 900), false)
        continue
      }
      if (here !== 'grass') continue
      const what = growing(x, y)
      if (what === 'tree') {
        if (!beside(x, row, ['path', 'stairs']) && !crowded(wx, wy, 1.7)) put('tree', wx, wy, Math.floor(hash2(x, y, seed + 34) * 1000), true)
      } else if (what === 'rock') {
        if (!crowded(wx, wy, 1.3)) put('rock', wx, wy, Math.floor(chance * 9000), true)
      } else if (what === 'bush') {
        if (!crowded(wx, wy, 1.2) && !beside(x, row, ['path'])) put('bush', wx, wy, Math.floor(chance * 9000), true)
      } else if (what === 'flowers' && !crowded(wx, wy, 0.8)) put('flowers', wx, wy, Math.floor(chance * 9000), false)
    }
  }

  // Ensure every post remains reachable from `middle` after solid props were placed.
  for (const post of chosenPosts) {
    for (let dy = -1; dy <= 1; dy += 1) {
      for (let dx = -1; dx <= 1; dx += 1) {
        const tx = post.x + dx
        const ty = post.y + dy
        if (within(tx, ty) && ground[cell(tx, ty)] !== 'water' && ground[cell(tx, ty)] !== 'cliff') {
          blocked[cell(tx, ty)] = 0
        }
      }
    }
  }

  const posts = new Map<string, Tile>()
  const plots: Plot[] = ask.slots.map((slot, idx) => {
    const post = chosenPosts[idx] ?? middle
    posts.set(slot.slotId, post)
    return {
      slotId: slot.slotId,
      archetypeId: slot.archetypeId,
      x: post.x / W,
      y: post.y / H,
      tier: slot.tier,
      thorns: slot.thorns,
      door: post,
      stop: post,
      foot: { x: (post.x + 0.5) * TILE, y: (post.y + 0.5) * TILE },
    }
  })

  // Place the map exit on a reachable trail tile a short walk from center, away from camper posts.
  let exit: Tile = { x: middle.x, y: Math.min(H - 3, middle.y + 6) }
  let bestExitScore = Infinity
  for (let y = 3; y < H - 2; y += 1) {
    for (let x = 3; x < W - 3; x += 1) {
      if (blocked[cell(x, y)] || reach[cell(x, y)] > 25) continue
      const fromMiddle = Math.hypot(x - middle.x, y - middle.y)
      if (fromMiddle < 5 || fromMiddle > 11) continue
      const nearPost = chosenPosts.some(p => Math.hypot(p.x - x, p.y - y) < 4)
      if (nearPost) continue
      const onTrail = ground[cell(x, y)] === 'path' ? 0 : 4
      const preferSouth = y >= middle.y ? 0 : 2
      const score = Math.abs(fromMiddle - 7) + onTrail + preferSouth
      if (score < bestExitScore) {
        bestExitScore = score
        exit = { x, y }
      }
    }
  }

  const look = wildLookFor(ask, false)
  const map: TownMap = {
    width: W,
    height: H,
    setting: slope ? 'hillside' : 'crossroads',
    ground,
    blocked,
    plots,
    props,
    plaza: middle,
    arrival: middle,
  }
  const clearing = site ? { x: middle.x, y: middle.y + 1 - deep / 2, wide: Math.max(17, half + 7), deep: deep / 2 + 11 } : { x: middle.x, y: middle.y, wide: 17, deep: 13 }
  return { map, look, snowy: Boolean(grows.snowy), posts, middle, exit, sight: site, beyond: { ground: landAt, grows: growing, salt: sea !== null, clearing } }
}
