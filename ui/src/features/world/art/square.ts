import { hash2, noise2 } from '../../../domain/world/noise'
import type { RegionLook } from '../../../generated/contracts'
import { building, type Building, type BuildingKind } from './buildings'
import { plant } from './flora'
import { lamp, paperLantern, type Prop } from './furniture'
import { CLEAR, RAMPS, mix, type Color, type Ramp } from './palette'
import { at, put, shade, sprite, stamp, type Sprite } from './pixels'
import { buildingLook } from './stage'

/** The square of a town, as somebody sees it who stands on it: the houses at its far side, the stones, and the broad steps that people
 * stand on. Everything is what the town has elsewhere too, only calmer the farther away it is, because the faces before it count. */

interface SquareShape {
  width: number
  height: number
  /** Where the houses stand on the ground. */
  ground: number
  /** The upper edge of each step, and how high its face is. */
  edges: readonly number[]
  riser: number
  /** Where people stand on them. */
  places?: readonly { x: number; row: number }[]
}
interface SquareArt {
  /** Everything but the sky, which stays clear. */
  town: Sprite
  /** What shines after dark, laid over the town. */
  glow: Sprite
  /** Where lamps throw their light, and how far. */
  lamps: readonly { x: number; y: number; reach: number }[]
  /** Where smoke comes out of a chimney. */
  smoke: readonly { x: number; y: number }[]
}

/** Which houses stand around a square, one after the other. */
const HOUSES: readonly BuildingKind[] = ['home', 'cafe', 'home', 'shop', 'home', 'workshop']
/** So much of the sky lies over what is far away. */
const HAZE = { house: 0.14, tree: 0.06, lamp: 0.04, hill: 0.55 }
const AIR = RAMPS.sky[4]
/** The least height that a house with an upper floor needs. */
const TALL = 104
/** The number of the house at the right of the middle. */
export const MIDDLE = 40
/** So far from somebody a lamp stands beside them. */
const BESIDE = 37

/** The houses, trees and lamps of a square, as pale as they are from far off. They do not depend on how large its picture is, so they are
 * kept when that changes. */
interface Street { house: (nth: number, tall: boolean) => Building; tree: (nth: number) => Sprite; lamp: Prop }
export function streetOf(look: RegionLook, seed: number): Street {
  const houses = new Map<string, Building>(), trees = new Map<number, Sprite>(), light = look.lamp === 'paper' ? paperLantern(RAMPS[look.accents[0]]) : lamp()
  const kept = <Key, Made>(all: Map<Key, Made>, name: Key, make: () => Made): Made => { const made = all.get(name) ?? make(); all.set(name, made); return made }
  return {
    house(nth, tall) {
      const kind = HOUSES[(nth + seed) % HOUSES.length], tier = tall && hash2(nth, 7, seed) > 0.45 ? 3 : 2
      return kept(houses, `${nth} ${tier}`, () => { const made = building(kind, tier, buildingLook(look, kind, nth + seed), seed + nth * 7); return { ...made, art: faint(made.art, HAZE.house) } })
    },
    tree: nth => kept(trees, nth, () => faint(plant(look.trees[(nth + seed) % look.trees.length], seed + nth * 13, 0.94 + hash2(nth, 3, seed) * 0.2), HAZE.tree)),
    lamp: { ...light, art: faint(light.art, HAZE.lamp) },
  }
}

/** All of it, for a picture of this size. */
export function squareOf(shape: SquareShape, look: RegionLook, seed: number, street = streetOf(look, seed)): SquareArt {
  const { width, height, ground } = shape, town = sprite(width, height), glow = sprite(width, height), smoke: { x: number; y: number }[] = []
  hills(town, shape, look, seed)
  /** What is between two houses, by the number of the one before it. */
  const gaps: { x: number; nth: number }[] = []
  // From the middle to both sides, so that the same houses are there however wide it is.
  for (const way of [-1, 1]) {
    let x = Math.round(width / 2) + (way < 0 ? 0 : 1)
    for (let nth = way < 0 ? MIDDLE - 1 : MIDDLE; way < 0 ? x > -12 : x < width + 12; nth += way) {
      const it = street.house(nth, ground >= TALL), half = it.half + 7, foot = ground - Math.round(hash2(nth, 9, seed) * 3), [left, top] = [x + way * half - it.anchor.x, foot - it.anchor.y]
      stamp(town, it.art, left, top); stamp(glow, it.glow, left, top)
      if (it.smoke) smoke.push({ x: x + way * half + it.smoke.x, y: foot + it.smoke.y })
      x += way * (half * 2 + 3 + Math.floor(hash2(nth, 5, seed) * 14))
      gaps.push({ x, nth })
    }
  }
  paving(town, shape, look, seed)
  for (const { x, nth } of gaps) {
    const tree = street.tree(nth)
    stamp(town, tree, x - (tree.width >> 1), ground + 4 + Math.round(hash2(nth, 4, seed) * 4) - tree.height)
  }
  const lamps = lampsFor(shape, gaps.filter(({ nth }) => nth % 2 === 0).map(({ x }) => x + (x < width / 2 ? 19 : -19))), { art, glow: shines, anchor } = street.lamp
  for (const { x, y } of lamps) { stamp(town, art, x - anchor.x, y - anchor.y); if (shines) stamp(glow, shines, x - anchor.x, y - anchor.y) }
  steps(town, shape, look, seed)
  return { town, glow, lamps, smoke }
}

/** A lamp near each of these places, where it does not look as if somebody in the row before it wore it on their head. */
function lampsFor({ width, ground, places = [] }: SquareShape, wanted: readonly number[]): SquareArt['lamps'] {
  const heads = places.filter(({ row }) => row === 0).map(({ x }) => x).sort((one, other) => one - other), lamps: { x: number; y: number; reach: number }[] = []
  const between = heads.length === 0 ? [] : [heads[0] - BESIDE, ...heads.slice(1).map((x, nth) => (x + heads[nth]) / 2), heads[heads.length - 1] + BESIDE]
  for (const place of wanted) {
    const x = Math.round(between.reduce((best, one) => Math.abs(one - place) < Math.abs(best - place) ? one : best, between[0] ?? place))
    // None of them is cut in two by the edge of the picture.
    if (x > 9 && x < width - 9 && lamps.every(lamp => Math.abs(lamp.x - x) > BESIDE)) lamps.push({ x, y: ground + 6, reach: 54 })
  }
  return lamps
}

/** As pale as things are from far off. */
function faint(art: Sprite, much: number): Sprite {
  const known = new Map<Color, Color>([[CLEAR, CLEAR]])
  return { ...art, data: art.data.map(tone => {
    const found = known.get(tone) ?? mix(tone, (AIR & 0xffffff | tone & 0xff000000) >>> 0, much)
    known.set(tone, found)
    return found
  }) }
}

/** What is behind the houses: two lines of hills, with woods on the nearer one. They are never so high that nothing is left of the sky. */
function hills(art: Sprite, { width, ground }: SquareShape, look: RegionLook, seed: number): void {
  const land = RAMPS[look.grass === 'sand' ? 'dry' : look.grass], most = Math.min(1, ground / 100)
  for (let x = 0; x < width; x += 1) {
    const far = ground - (48 + noise2(x / 46, 1, seed) * 26) * most, near = ground - (34 + noise2(x / 27, 5, seed + 3) * 18 + noise2(x / 3.4, 9, seed) * 3) * most
    for (let y = Math.floor(Math.min(far, near)); y < ground; y += 1) {
      put(art, x, y, y < near ? mix(land[3], AIR, HAZE.hill + 0.14) : mix(shade(land, 0.42 + (noise2(x / 3, y / 2.4, seed) - 0.5) * 0.5), AIR, HAZE.hill - 0.16))
    }
  }
}

// --- The ground ---

/** How wide and how high a stone is at the front of a step, and how much one differs from the next. */
const STONES = { cobble: { wide: 28, high: 11, differs: 0.1 }, flagstone: { wide: 42, high: 15, differs: 0.09 }, brick: { wide: 25, high: 9.5, differs: 0.11 }, dirt: { wide: 35, high: 13, differs: 0.1 } }
/** The same stones come again after so many. */
const AGAIN = 64
/** Every step is a floor of its own, laid with stones of no regular shape, which get smaller the farther away they are. */
function paving({ data }: Sprite, { width, height, ground, edges, riser }: SquareShape, look: RegionLook, seed: number): void {
  const { wide, high, differs } = STONES[look.paving], tones = tonesOf(stoneOf(look)), middle = width / 2
  const stones = (of: (column: number, row: number) => number) => Float32Array.from({ length: AGAIN * AGAIN }, (_, n) => of(n % AGAIN, Math.floor(n / AGAIN)))
  /** Where the middle of each stone is in its field, and how light it is: some places are more worn than others. */
  const [aside, down] = [1, 2].map(nth => stones((column, row) => 0.16 + hash2(column, row, seed + nth) * 0.68))
  const lights = stones((column, row) => 0.56 + (hash2(column, row, seed + 3) - 0.5) * differs + (noise2(column / 1.6, row / 2.2, seed) - 0.5) * 0.12)
  let row = 0
  for (const [nth, from] of [ground - 2, ...edges.map(edge => edge + riser)].entries()) {
    const to = edges[nth] ?? height, near = Math.min(1.5, 0.62 + (to - ground) / 330)
    for (let y = to - 1; y >= from; y -= 1) {
      // `size` is how large a stone is there, compared with one at the front.
      const size = near * (0.46 + 0.54 * (y - from) / Math.max(1, to - from)), w = wide * size, h = high * size * 1.6
      row += 1 / (high * size)
      // Only the rows on both sides of a line can have the nearest stone.
      const line = Math.floor(row - 0.5)
      for (let x = 0; x < width; x += 1) {
        const at = (x - middle) / w + 512, column = Math.floor(at)
        let best = Infinity, next = Infinity, whose = 0, lower = 0
        for (let b = line; b < line + 2; b += 1) for (let a = column - 1; a < column + 2; a += 1) {
          const n = (b & 63) * AGAIN + (a & 63), dx = (at - a - aside[n]) * w, dy = (row - b - down[n]) * h, far = dx * dx + dy * dy
          if (far < best) { next = best; best = far; whose = n; lower = dy } else if (far < next) next = far
        }
        const joint = Math.sqrt(next) - Math.sqrt(best) < 1.3
        data[y * width + x] = toned(tones, lights[whose] + (joint ? -0.1 : lower < -h * 0.31 ? 0.05 : 0), x, y)
      }
    }
  }
}
/** Where a town has no paving its square has some all the same. Bricks are faded, or else one would see nothing but them. */
const FADED = RAMPS.brick.map((tone, nth) => mix(tone, RAMPS.limestone[nth], 0.42)) as unknown as Ramp
const stoneOf = ({ paving, stone }: RegionLook): Ramp => paving === 'dirt' ? RAMPS.limestone : stone === 'brick' ? FADED : RAMPS[stone]
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5]
/** Between two tones of a ramp there are three more, so that a wide ground is as calm as it should be. */
const tonesOf = (ramp: Ramp): readonly Color[] => ramp.slice(0, 5).flatMap((tone, low) => [0, 1, 2, 3].map(share => mix(tone, ramp[low + 1], share / 4)))
const toned = (tones: readonly Color[], light: number, x: number, y: number): Color => tones[Math.max(0, Math.min(19, Math.floor(light * 20 + BAYER[(y & 3) * 4 + (x & 3)] / 40)))]

/** Under a step the ground is so dark, from row to row. */
const UNDER = [0.56, 0.42, 0.3, 0.2, 0.13, 0.08, 0.04]
/** Each step has a worn edge that catches the light, a face of long blocks in the shade, and a shadow under it. */
function steps(art: Sprite, { width, height, edges, riser }: SquareShape, look: RegionLook, seed: number): void {
  const stone = stoneOf(look), tones = tonesOf(stone)
  edges.forEach((edge, nth) => {
    let [joint, begins] = [Math.floor(hash2(nth, 1, seed) * 30), 0]
    for (let x = 0; x < width; x += 1) {
      if (x >= joint) { begins = joint; joint += 34 + Math.floor(hash2(x, nth, seed) * 26) }
      const block = hash2(begins, nth, seed + 4) - 0.5, chip = hash2(x >> 1, nth, seed + 5) > 0.95 ? 1 : 0
      for (const [y, much] of [[edge - 2, 0.4], [edge - 1, 0.7]]) put(art, x, y, mix(at(art, x, y), stone[4], much))
      put(art, x, edge, stone[5 - chip]); put(art, x, edge + 1, stone[4 - chip]); put(art, x, edge + 2, stone[1])
      for (let y = 3; y < riser; y += 1) {
        const light = 0.27 + block * 0.1 - (y / riser) * 0.1 + (noise2(x / 7, y / 2.4, seed + nth) - 0.5) * 0.14
        put(art, x, edge + y, x === begins ? mix(stone[0], stone[1], 0.6) : toned(tones, light, x, y))
      }
      UNDER.forEach((much, down) => { const y = edge + riser + down; if (y < height) put(art, x, y, mix(at(art, x, y), RAMPS.black[1], much)) })
    }
  })
}
