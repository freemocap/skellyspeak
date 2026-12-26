import { fractal2, hash2, noise2, sequence } from '@domain/noise'

import { postFor } from '@domain/post'
import { findRoute, type Tile } from '@domain/route'
import { layTown, type Ground, type Placed, type TownMap } from '@domain/town'
import type { RegionLook } from '@contracts'
import { paintingGround } from '@art/ground'
import { dressingStage, type StageItem } from '@art/stage'
import { hush, HUSHED } from '@art/thorns'
import { RAMPS, mix } from '@art/palette'
import type { Sprite } from '@art/pixels'
import { lots } from '../lots'
import type { Kind } from './earth'

/** Throwaway: a piece of land to walk around in, made up on the spot from what the map says about it. The painters are the
 * village's own. The same number always gives the same land. */
export interface Ask {
  seed: number; kind: Kind; /** 0 is flat, 1 a mountain top. */ high: number; /** Which way the sea is, if it is near. */ sea: { dx: number; dy: number; near: number } | null; /** 0 is none, 9 the largest. */ river: number
  /** The side of the ocean where cactus and agave are at home. */ west: boolean
  /** A village with these buildings, or none. */ village: string[] | null
  /** How many people are to be met. */ people: number
}
export interface Made { w: number; h: number; live: Uint32Array; pale: Uint32Array; wet: Uint8Array; /** Water moves: which pixels take which tones in each of its moments. */ waves: { at: Uint32Array; tone: Uint32Array }[]; blocked: Uint8Array; ground: Ground[]; items: StageItem[]; rag: Float32Array; arrival: Tile; posts: Tile[]; middle: Tile; snowy: boolean }

const W = 56, H = 40
type Grass = RegionLook['grass']
const GROWS: Record<Kind, { grass: Grass; trees: RegionLook['trees']; woods: number; rocks: number; bushes: number; flowers: number; snowy?: boolean }> = {
  jungle: { grass: 'lush', trees: ['palm', 'banana', 'oak', 'oak'], woods: .3, rocks: .008, bushes: .07, flowers: .06 }, temperate: { grass: 'meadow', trees: ['oak', 'birch', 'oak', 'maple'], woods: .17, rocks: .012, bushes: .05, flowers: .08 },
  taiga: { grass: 'alpine', trees: ['pine', 'pine', 'birch'], woods: .27, rocks: .02, bushes: .03, flowers: .03 }, savanna: { grass: 'dry', trees: ['olive', 'oak'], woods: .05, rocks: .014, bushes: .05, flowers: .03 },
  steppe: { grass: 'dry', trees: ['birch'], woods: .014, rocks: .012, bushes: .04, flowers: .12 }, desert: { grass: 'sand', trees: ['palm'], woods: .02, rocks: .035, bushes: .02, flowers: 0 },
  tundra: { grass: 'alpine', trees: ['pine'], woods: .006, rocks: .05, bushes: .04, flowers: .07 }, rock: { grass: 'alpine', trees: ['pine', 'cypress'], woods: .07, rocks: .07, bushes: .03, flowers: .04 },
  snowcap: { grass: 'alpine', trees: ['pine'], woods: .06, rocks: .06, bushes: 0, flowers: 0, snowy: true }, ice: { grass: 'alpine', trees: ['pine'], woods: 0, rocks: .035, bushes: 0, flowers: 0, snowy: true },
}
function lookFor(ask: Ask): RegionLook {
  const g = GROWS[ask.kind], pick = <X>(n: number, list: readonly X[]) => list[Math.floor(hash2(ask.seed, n, 91) * list.length)], warm = ['jungle', 'savanna', 'desert'].includes(ask.kind), cold = ['taiga', 'tundra', 'snowcap', 'ice', 'rock'].includes(ask.kind)
  const paints = pick(1, [['ochre', 'rose', 'white'], ['cobalt', 'rose', 'ochre'], ['mint', 'white', 'sky'], ['cream', 'ochre', 'rose']] as const), accents = pick(2, [['teal', 'red', 'gold'], ['orange', 'leaf', 'violet'], ['cobalt', 'orange', 'pink'], ['red', 'gold', 'teal']] as const)
  return {
    grass: g.grass, paving: ask.village ? pick(3, warm ? ['dirt', 'dirt', 'cobble'] : ['cobble', 'flagstone', 'dirt']) : 'dirt', stone: warm || !ask.village ? 'limestone' : 'stone', cliff: ask.kind === 'desert' ? 'limestone' : 'stone', wall: pick(4, cold ? ['timber', 'logs', 'stone'] : warm ? ['stucco', 'boards', 'stucco', 'lattice'] : ['stucco', 'timber', 'stone', 'brick']),
    paints: [...paints], roof: pick(5, cold ? ['steep', 'chalet', 'gable'] : ask.kind === 'desert' ? ['flat', 'dome'] : warm ? ['gable', 'thatch', 'flat'] : ['gable', 'gable', 'eaves']), roof_paint: pick(6, warm ? ['clay', 'thatch', 'clay'] : ['clay', 'slate', 'teal']), frame: 'wood', accents: [...accents], arched: warm, chimneys: cold,
    trees: [...g.trees, ...ask.west && ask.kind === 'desert' ? ['cactus', 'cactus', 'cactus'] as const : []], shrubs: ask.west && ['desert', 'savanna'].includes(ask.kind) ? ['agave', 'bush'] : ['bush'], lamp: 'iron', landmark: 'none', snowy_winter: Boolean(g.snowy),
  }
}

/** Land without a village: a shore, a river, a slope or a pond where the map has one, a trail, and room for a few people. */
function layWild(ask: Ask): { map: TownMap; posts: Tile[]; middle: Tile } {
  const { seed, sea } = ask, grows = GROWS[ask.kind], random = sequence(seed * 31 + 7), ground: Ground[] = Array.from({ length: W * H }, () => 'grass'), cell = (x: number, y: number) => y * W + x, within = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H
  const middle = { x: 27 + Math.round((random() - .5) * 4), y: 22 + Math.round((random() - .5) * 2) }, slope = ask.high > .3 && !(sea && sea.dy < .3)
  const brow = Array.from({ length: W }, (_, x) => 11 + Math.round((noise2(x / 7, 9, seed) - .5) * 4)).map((row, x, all) => x > 0 && x < W - 1 && all[x - 1] === all[x + 1] ? all[x - 1] : row)
  const side = random() < .5 ? -1 : 1, bed = middle.x + side * (12 + random() * 5), wide = .9 + ask.river * .17, phase = random() * 6, pond = !sea && !ask.river && ['temperate', 'jungle', 'taiga', 'tundra'].includes(ask.kind) && random() < .55 ? { x: middle.x - side * 17, y: middle.y + 7 - random() * 5, r: 3.4 + random() * 1.8 } : null
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const drift = (fractal2(x / 8, y / 8, seed + 3, 2) - .5) * .5
    if (slope) { if (y <= 1 || y === brow[x] || y === brow[x] + 1) ground[cell(x, y)] = 'cliff' }
    const low = !slope || y > brow[x] + 1
    if (ask.river && low && Math.abs(x - bed - Math.sin(y / 4.6 + phase) * 2.2 - (noise2(y / 5, 4, seed) - .5) * 3) < wide) ground[cell(x, y)] = 'water'
    if (pond && low && Math.hypot((x - pond.x) / 1.5, y - pond.y) < pond.r + drift * 5) ground[cell(x, y)] = 'water'
    if (sea && low) { const out = (x - middle.x) / 27 * sea.dx + (y - middle.y) / 18 * sea.dy + drift * .5; if (out > .5 + sea.near * .1) ground[cell(x, y)] = 'water'; else if (out > .33 + sea.near * .1 && ground[cell(x, y)] === 'grass') ground[cell(x, y)] = 'sand' }
  }
  const up = middle.x + (side > 0 ? -8 : 7); if (slope) for (let y = 2; y < H; y++) for (const x of [up, up + 1]) if (ground[cell(x, y)] === 'cliff') ground[cell(x, y)] = 'stairs'
  const trail = (from: Tile, to: Tile) => { const way = findRoute(W, H, from, to, (x, y) => { const g = ground[cell(x, y)]; return g === 'cliff' ? Infinity : g === 'path' || g === 'stairs' || g === 'dock' ? .5 : (g === 'water' ? 6 : 1.2) + noise2(x / 3, y / 3, seed + 5) * 2.4 }, false); for (const s of way ?? []) for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) if (within(s.x + dx, s.y + dy)) { const n = cell(s.x + dx, s.y + dy); if (ground[n] === 'grass' || ground[n] === 'sand') ground[n] = 'path'; else if (ground[n] === 'water') ground[n] = 'dock' } }
  // The trail comes in from two sides, never out of the sea.
  const ends = [{ x: 0, y: middle.y + Math.round((random() - .5) * 8) }, { x: W - 1, y: middle.y + Math.round((random() - .5) * 8) }, { x: middle.x + Math.round((random() - .5) * 16), y: H - 1 }, ...slope ? [] : [{ x: middle.x + Math.round((random() - .5) * 16), y: 0 }]].filter(e => ground[cell(e.x, e.y)] !== 'water').sort((a, b) => hash2(a.x, a.y, seed) - hash2(b.x, b.y, seed)).slice(0, 2)
  if (ask.kind !== 'ice') for (const e of ends) trail(e, middle); if (slope) trail({ x: up, y: 4 }, middle)
  const blocked = new Uint8Array(W * H); for (let i = 0; i < blocked.length; i++) if (ground[i] === 'water' || ground[i] === 'cliff') blocked[i] = 1

  // Everybody stands where one can get to them, some way from everybody else.
  const reach = new Float32Array(W * H).fill(Infinity), queue = [middle]; reach[cell(middle.x, middle.y)] = 0
  for (let i = 0; i < queue.length; i++) { const q = queue[i]; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const x = q.x + dx, y = q.y + dy; if (within(x, y) && !blocked[cell(x, y)] && reach[cell(x, y)] === Infinity) { reach[cell(x, y)] = reach[cell(q.x, q.y)] + 1; queue.push({ x, y }) } } }
  const posts: Tile[] = [], clear = (x: number, y: number) => { for (let d = -1; d <= 1; d++) for (let e = -1; e <= 2; e++) if (!within(x + e, y + d) || blocked[cell(x + e, y + d)] || ground[cell(x + e, y + d)] === 'path') return false; return true }
  for (let n = 0; n < ask.people; n++) {
    let best: Tile | null = null, least = Infinity; const wish = n === 0 ? 8.5 : 11.5
    for (let y = 5; y < H - 3; y++) for (let x = 4; x < W - 5; x++) { if (reach[cell(x, y)] > 60 || !clear(x, y)) continue; const from = [middle, ...posts].map(p => Math.hypot(p.x - x, p.y - y)), near = Math.min(...from); if (near < 7.5) continue; const score = Math.abs(near - wish) * 1.6 + hash2(x, y, seed + n * 7) * 5; if (score < least) { least = score; best = { x, y } } }
    if (best) posts.push(best)
  }
  const props: Placed[] = [], standing: { x: number; y: number }[] = [], keep = [middle, ...posts, ...posts.map(p => ({ x: p.x + 2, y: p.y }))]
  const put = (kind: Placed['kind'], x: number, y: number, variant: number, solid: boolean) => { props.push({ kind, x: Math.round(x * 16), y: Math.round(y * 16), variant, slotId: null }); if (solid) { const n = cell(Math.floor(x), Math.floor(y - .01)); if (n >= 0 && n < blocked.length) blocked[n] = 1 } standing.push({ x, y }) }
  const crowded = (x: number, y: number, r: number) => standing.some(o => Math.abs(o.x - x) < r && Math.abs(o.y - y) < r * .8), beside = (x: number, y: number, kinds: Ground[]) => { for (let d = -1; d <= 1; d++) for (let e = -1; e <= 1; e++) if (within(x + e, y + d) && kinds.includes(ground[cell(x + e, y + d)])) return true; return false }
  for (let y = 1; y <= H; y++) for (let x = 0; x < W; x++) {
    const chance = hash2(x, y, seed + 31), wx = x + .5 + (hash2(x, y, seed + 32) - .5) * .7, wy = y + (hash2(x, y, seed + 33) - .5) * .6, row = Math.min(H - 1, Math.max(0, Math.floor(wy - .01))), here = ground[cell(x, row)]
    if (keep.some(k => Math.abs(k.x + .5 - wx) < 2.4 && wy > k.y - 1.4 && wy < k.y + 4)) continue
    if (here === 'sand' && chance > .965 && !crowded(wx, wy, 1.4)) { put('rock', wx, wy, Math.floor(chance * 900), true); continue }
    if (here === 'water' && !sea && chance > .74 && beside(x, row, ['grass'])) { put('reeds', wx, wy, Math.floor(chance * 900), false); continue }
    if (here !== 'grass') continue
    const rim = Math.min(x, W - 1 - x, y, H - y), grove = noise2(x / 5, y / 5, seed + 41), wild = grows.woods * (rim < 2 ? 2.4 : rim < 4 ? 1.5 : grove > .6 ? 1.5 : .42)
    if (chance < wild && !beside(x, row, ['path', 'stairs']) && !crowded(wx, wy, 1.7)) put('tree', wx, wy, Math.floor(hash2(x, y, seed + 34) * 1000), true)
    else if (chance > 1 - grows.rocks && !crowded(wx, wy, 1.3)) put('rock', wx, wy, Math.floor(chance * 9000), true)
    else if (chance > 1 - grows.rocks - grows.bushes && !crowded(wx, wy, 1.2) && !beside(x, row, ['path'])) put('bush', wx, wy, Math.floor(chance * 9000), true)
    else if (chance > 1 - grows.rocks - grows.bushes - grows.flowers && !crowded(wx, wy, .8)) put('flowers', wx, wy, Math.floor(chance * 9000), false)
  }
  return { map: { width: W, height: H, setting: slope ? 'hillside' : 'crossroads', ground, blocked, plots: [], props, plaza: { x: -400, y: -400 }, arrival: middle }, posts, middle }
}

function layVillage(ask: Ask): { map: TownMap; posts: Tile[]; middle: Tile } {
  const kinds = ask.village!, first = ask.sea && ask.sea.dy > -.4 ? 'harbor' : ask.high > .3 ? 'hillside' : 'crossroads'
  // A number that leaves no room, or a door nobody can get to, is passed over for the next.
  for (let turn = 0; turn < 60; turn++) for (const setting of [first, 'crossroads'] as const) {
    const seed = ask.seed + turn * 101, slots = lots(setting, seed, kinds); if (!slots) continue
    try { const map = layTown({ setting, seed, slots }), houses = map.plots.filter(p => p.archetypeId !== 'plaza'), posts = houses.map(p => postFor(map, p)); if (posts.every(p => findRoute(map.width, map.height, map.arrival, p, (x, y) => map.blocked[y * map.width + x] ? Infinity : 1))) return { map, posts: posts.slice(0, ask.people), middle: map.arrival } } catch { /* the next number */ }
  }
  throw new Error('No room for this village.')
}

const WATERY = new Set<number>([...RAMPS.water, mix(RAMPS.water[3], RAMPS.water[2], .55)])
export function* makeZone(ask: Ask): Generator<void, Made, void> {
  const look = lookFor(ask), snowy = look.snowy_winter, { map, posts, middle } = ask.village ? layVillage(ask) : layWild(ask); yield
  const painted = yield* paintingGround(map, look, ask.seed, snowy), items = yield* dressingStage(map, look, ask.seed, snowy), { land, waves } = painted, live = land.data, pale = new Uint32Array(live.length); yield
  const { width: w, height: h } = map, wet = Uint8Array.from(map.ground, g => g === 'water' ? 1 : 0), pw = w * 16
  for (let i = 0; i < live.length; i++) pale[i] = wet[((i / pw) >> 4) * w + ((i % pw) >> 4)] && WATERY.has(live[i]) ? live[i] : hush(live[i], HUSHED); yield
  // Only what moves is kept of the waves.
  const moving: number[] = []; for (let i = 0; i < live.length; i++) if (waves.some(v => v.data[i] !== 0)) moving.push(i)
  const at = Uint32Array.from(moving), frames = waves.map(v => ({ at, tone: at.map(i => v.data[i] || live[i]) }))
  const rag = new Float32Array((w * 2 + 1) * (h * 2 + 1)); for (let j = 0; j <= h * 2; j++) for (let i = 0; i <= w * 2; i++) rag[j * (w * 2 + 1) + i] = (noise2(i / 8, j / 8, ask.seed + 21) - .5) * 2 + (noise2(i / 3.2, j / 3.2, ask.seed + 22) - .5) * .9
  return { w, h, live, pale, wet, waves: frames, blocked: map.blocked, ground: map.ground, items, rag, arrival: map.arrival, posts, middle, snowy }
}
/** Every buffer that can change hands without being copied. */
export const buffersOf = (m: Made): ArrayBuffer[] => [m.live.buffer, m.pale.buffer, m.rag.buffer, ...m.waves.map(v => v.tone.buffer)] as ArrayBuffer[]
export type { Sprite }

