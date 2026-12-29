import { noise2 } from '../../../../domain/world/noise'
import type { PlantKind } from '../flora'
import { boat, lighthouse as tower } from '../furniture'
import { RAMPS, type Ramp } from '../palette'
import { line, outline, put, rect, shade, sprite } from '../pixels'
import { rangeSprite } from '../relief'
import { thingSprite } from '../things'
import { heap, type Drawn } from './heap'
import { grassOf, NOTHING, rockOf } from './hills'
import { boulder, drawn, rolls, tree, type Piece, type Scene, type Where } from './scene'

/** Everything to see that lies at the water, or in it. The water is that of the land itself, so it moves. */

const afloat = (key: string, x: number, back: number, paint: Ramp, sail: boolean): Piece => ({ key, x, back, bobbing: true, draw: () => { const { art, anchor } = boat(paint, sail); return { art, ax: anchor.x, ay: anchor.y } } })
const reeds = (nth: number, x: number, back: number, seed: number): Piece => ({ ...tree({ trees: ['reeds'], seed, land: '', warm: true, snowy: false } as unknown as Where, 60 + nth, x, back, 1, { kind: 'reeds' }), shade: 0 })

/** A canoe, of wood or painted, seen from its side. */
function canoeSprite(paint: Ramp, seats: number): Drawn {
  const art = sprite(64, 20), cx = 32
  for (let y = 0; y < 9; y += 1) { const half = 29 - y ** 1.5 * 0.42; for (let x = -Math.round(half); x <= half; x += 1) { const sheer = Math.round((Math.abs(x) / 29) ** 3 * 6); put(art, cx + x, 8 + y - sheer, y === 0 ? RAMPS.wood[5] : y === 1 ? RAMPS.wood[2] : shade(paint, 0.72 - x / 29 * 0.24 - y * 0.05)) } }
  for (let n = 0; n < seats; n += 1) { const x = cx - 14 + n * 13; rect(art, x, 8, 5, 2, RAMPS.wood[4]) }
  line(art, cx - 6, 5, cx + 19, 11, RAMPS.wood[4]); rect(art, cx + 18, 10, 5, 3, RAMPS.wood[3])
  outline(art, RAMPS.black[1], RAMPS.wood[0])
  return drawn(art, cx, 16)
}

/** Planks on posts, out into the water. */
function pier(long: number, wide = 22): Drawn {
  const art = sprite(wide + 6, long + 12), left = 3
  for (let y = 0; y < long; y += 1) for (let x = 0; x < wide; x += 1) { const plank = Math.floor(y / 5), seam = y % 5 === 4; put(art, left + x, 2 + y, shade(RAMPS.wood, seam ? 0.1 : 0.62 + ((plank * 7) % 5) * 0.05 - (x === wide - 1 ? 0.2 : 0) + (x === 0 ? 0.16 : 0))) }
  for (const y of [2, Math.round(long / 2), long - 6]) for (const x of [left - 2, left + wide - 2]) { rect(art, x, y - 2, 4, 13, RAMPS.wood[2]); rect(art, x, y - 2, 1, 13, RAMPS.wood[4]); rect(art, x, y - 2, 4, 1, RAMPS.wood[5]) }
  outline(art, RAMPS.black[1], RAMPS.wood[0])
  return drawn(art, art.width >> 1, long + 1)
}

export function lake(where: Where): Scene {
  const { seed, land, warm } = where, roll = rolls(seed), side = roll(1) < 0.5 ? -1 : 1, [rock, grass] = [rockOf(where), grassOf(where)], snow = warm ? 1 : land === 'taiga' || land === 'tundra' || land === 'rock' ? 0.55 : 0.72
  const peak = (x: number, reach: number, high: number, nth: number) => ({ x: side * x, y: -218 - nth * 4, reach, high, seed: seed + nth * 31, snow, rock, grass })
  return {
    wide: 24, deep: 12,
    ground: (right, back) => Math.hypot(right / 12.2, (back - 5.3) / 4.8) + (noise2(right / 4, back / 3, seed) - 0.5) * 0.36 < 1 ? 'water' : null,
    pieces: [
      { key: 'far', x: 0, back: 0, behind: 218, draw: () => rangeSprite([peak(-58, 82, 112, 1), peak(34, 62, 74, 2), peak(-134, 54, 58, 3), peak(108, 70, 92, 4), peak(160, 40, 44, 5)], seed) },
      { key: 'pier', x: side * 58, back: 4, behind: 60, draw: () => pier(54) },
      afloat('sail', -side * 46, 86, RAMPS[roll(2) < 0.5 ? 'red' : 'teal'], true),
      { key: 'canoe', x: side * 22, back: 38, bobbing: true, draw: () => canoeSprite(RAMPS.orange, 2) },
      ...[[-172, 34, 1], [-150, 16, 2], [-186, 70, 3], [164, 22, 4], [184, 48, 5], [178, 96, 6], [-164, 132, 7], [158, 150, 8], [-96, 178, 9], [84, 176, 10], [6, 180, 11]].map(([x, back, nth]) => tree(where, nth, x, back, 0.86 + (nth % 4) * 0.09)),
      ...[[-112, 14], [-96, 10], [-126, 24], [118, 14], [104, 9], [-30, 6], [136, 30]].map(([x, back], nth) => reeds(nth, x, back, seed)),
      ...[[-74, 6, 1], [82, 8, 4], [-8, 5, 3]].map(([x, back, nth]) => boulder(nth, x, back, rock === RAMPS.lush ? RAMPS.stone : rock)),
    ],
  }
}

export function island(where: Where): Scene {
  const { seed, warm } = where, roll = rolls(seed), sand = RAMPS.sand, green = warm ? RAMPS.lush : grassOf(where), kinds: readonly PlantKind[] = warm ? ['palm', 'palm', 'banana'] : ['pine', 'pine', 'birch']
  const [reach, middle] = [104, 118]
  const shore = (x: number, back: number) => { const turn = Math.atan2((back - middle) * 1.9, x); return Math.hypot(x, (back - middle) * 1.9) / reach * (1 + (noise2(Math.cos(turn) * 2 + 7, Math.sin(turn) * 2 + 7, seed) - 0.5) * 0.44) }
  const isle = (): Drawn => heap({
    half: 128, deep: 190, edge: RAMPS.water[1], step: 2, fades: 0, lined: false,
    high: (x, back) => { const r = shore(x, back); return r >= 1 ? 0 : 1 + (1 - r) * 5 + Math.max(0, 0.72 - r) ** 1.2 * 104 * (0.75 + noise2(x / 24, back / 18, seed + 2) * 0.5) },
    tone: ({ x, back, light }) => {
      const r = shore(x, back), edge = 0.72 + (noise2(x / 6, back / 5, seed + 3) - 0.5) * 0.12
      if (r > 0.955) return RAMPS.water[5]
      if (r > edge) return shade(sand, (r > 0.9 ? 0.34 : 0.66) + (noise2(x / 3, back / 2, seed) - 0.5) * 0.2)
      return shade(green, light * 0.92 + 0.04 + (noise2(x / 3, back / 2, seed) - 0.5) * 0.4)
    },
  })
  return {
    wide: 24, deep: 13, sea: true,
    pieces: [
      { key: 'isle', x: 0, back: 0, behind: 190, draw: isle },
      ...[[-38, 116, 1, 22], [-14, 128, 2, 38], [16, 122, 3, 40], [40, 112, 4, 20], [4, 142, 5, 40], [-58, 104, 6, 5], [64, 108, 7, 4], [30, 140, 8, 30]].map(([x, back, nth, up]) => tree(where, nth, x + Math.round((roll(nth) - 0.5) * 8), back, 0.9 + roll(nth + 9) * 0.3, { kind: kinds[nth % kinds.length], up })),
      { key: 'pier', x: 82, back: 0, behind: 40, draw: () => pier(40) },
      afloat('sail', -94, 58, RAMPS.red, true),
      afloat('boat', 44, 26, RAMPS.teal, false),
      ...[[-54, 82, 1, 0], [70, 88, 4, 0]].map(([x, back, nth]) => boulder(nth, x, back, RAMPS.stone)),
    ],
  }
}

export function oasis(where: Where): Scene {
  const { seed } = where, roll = rolls(seed)
  const thing = (key: string, kind: string, x: number, back: number): Piece => ({ key, x, back, shade: 30, draw: () => { const made = thingSprite(kind, seed); return made ? made.frames.map(art => ({ art, ax: made.ax, ay: made.ay })) : NOTHING } })
  return {
    wide: 20, deep: 10,
    ground: (right, back) => { const d = Math.hypot(right / 7.4, (back - 4.4) / 3.3) + (noise2(right / 3, back / 3, seed) - 0.5) * 0.3; return d < 1 ? 'water' : null },
    pieces: [
      ...Array.from({ length: 17 }, (_, n) => { const turn = n / 17 * Math.PI * 2 + roll(n) * 0.3, back = 76 - Math.sin(turn) * (66 + roll(n + 20) * 12); return tree(where, n, Math.round(Math.cos(turn) * (128 + roll(n + 40) * 26)), Math.max(5, Math.round(back)), 0.92 + roll(n + 60) * 0.4, { kind: 'palm' }) }).filter(({ x, back }) => back > 34 || Math.abs(x) > 74),
      ...[[-92, 14], [-78, 10], [88, 12], [102, 20], [-40, 128], [30, 130], [64, 124]].map(([x, back], nth) => reeds(nth, x, back, seed)),
      ...[[-58, 10], [58, 8], [-112, 30], [118, 36], [6, 136]].map(([x, back], nth) => tree(where, 40 + nth, x, back, 1, { kind: nth % 2 ? 'bush' : 'agave' })),
      thing('tent', 'tent', -118, 12), thing('jar', 'well', 116, 8),
    ],
  }
}

/** A river that people go down in canoes. */
export function canoe(where: Where): Scene {
  const { seed } = where, bank = (right: number) => 2.2 + Math.sin(right / 4.6 + seed % 7) * 0.9, paints = [RAMPS.red, RAMPS.gold, RAMPS.teal, RAMPS.wood]
  return {
    wide: 22, deep: 9,
    ground: (right, back) => back > bank(right) && back < bank(right + 2) + 4.2 ? 'water' : null,
    pieces: [
      { key: 'pier', x: -40, back: 14, behind: 70, draw: () => pier(48) },
      ...[[8, 64, 0], [64, 78, 1], [-104, 70, 2]].map(([x, back, nth]) => ({ key: `afloat-${nth}`, x, back, bobbing: true, draw: () => canoeSprite(paints[nth], 2) })),
      ...[[48, 14, 3], [70, 23, 1], [94, 12, 0]].map(([x, back, nth]) => ({ key: `ashore-${nth}`, x, back, shade: 44, draw: () => canoeSprite(paints[nth], 2) })),
      ...[[-150, 14, 1], [-166, 40, 2], [150, 20, 3], [168, 46, 4], [-140, 134, 5], [-92, 140, 6], [-40, 136, 7], [12, 142, 8], [70, 138, 9], [122, 140, 10], [160, 132, 11], [-168, 128, 12]].map(([x, back, nth]) => tree(where, nth, x, back, 0.86 + (nth % 4) * 0.1)),
      ...[[-118, 26], [-96, 30], [118, 30], [28, 32], [138, 118], [-60, 118]].map(([x, back], nth) => reeds(nth, x, back, seed)),
      ...[[-78, 12, 2], [18, 10, 5]].map(([x, back, nth]) => boulder(nth, x, back, RAMPS.stone)),
    ],
  }
}

export function lighthouse(where: Where): Scene {
  const { seed } = where, rock = rockOf({ ...where, land: 'rock' }), grass = grassOf(where), [reach, middle] = [96, 92]
  const edge = (x: number, back: number) => { const turn = Math.atan2((back - middle) * 1.7, x); return Math.hypot(x, (back - middle) * 1.7) / reach * (1 + (noise2(Math.cos(turn) * 2.6 + 7, Math.sin(turn) * 2.6 + 7, seed) - 0.5) * 0.5) }
  const cliff = (): Drawn => heap({
    half: 120, deep: 156, edge: RAMPS.black[1], step: 2, fades: 0,
    high: (x, back) => { const r = edge(x, back); return r >= 1 ? 0 : 30 * Math.min(1, (1 - r) * 5) ** 0.5 + (noise2(x / 6, back / 4, seed + 2) - 0.5) * 6 + 2 },
    tone: ({ x, back, up, light, wall }) => up < 3 ? RAMPS.water[5] : !wall && up > 17 ? shade(grass, 0.42 + light * 0.34 + (noise2(x / 3, back / 2, seed) - 0.5) * 0.34) : shade(rock, light + (noise2(x / 3, up / 7, seed + 5) - 0.5) * 0.5 - (up < 7 ? 0.2 : 0)),
  })
  return {
    wide: 20, deep: 10, sea: true,
    pieces: [
      { key: 'cliff', x: 0, back: 0, behind: 150, draw: cliff },
      { key: 'tower', x: 12, back: 96, up: 30, light: 96, rise: 98, draw: () => { const { art, glow, anchor } = tower(RAMPS.red); return { art, ax: anchor.x, ay: anchor.y, ...glow ? { glow } : {} } } },
      { key: 'house', x: -38, back: 88, up: 30, light: 40, rise: 10, draw: cottage },
      { key: 'steps', x: 48, back: 2, behind: 46, draw: () => pier(42, 16) },
      afloat('boat', 88, 26, RAMPS.teal, false),
      ...[[-84, 30, 1], [-66, 24, 4], [76, 52, 3], [-104, 62, 5], [104, 74, 2]].map(([x, back, nth]) => boulder(nth, x, back, rock)),
      ...[[-60, 100], [44, 104]].map(([x, back], nth) => tree(where, nth, x, back, 1, { kind: 'bush', up: 28 })),
    ],
  }
}

/** Where whoever keeps the light lives. */
function cottage(): Drawn {
  const art = sprite(46, 38), glow = sprite(46, 38), wall = RAMPS.white, roof = RAMPS.red
  for (let y = 0; y < 17; y += 1) for (let x = 0; x < 36; x += 1) put(art, 5 + x, 19 + y, shade(wall, 0.84 - x / 36 * 0.3 - (y > 14 ? 0.2 : 0)))
  for (let y = 0; y < 14; y += 1) for (let x = -20 + Math.floor((13 - y) * 0.4); x < 20 - Math.floor((13 - y) * 0.4); x += 1) put(art, 23 + x, 6 + y, shade(roof, 0.72 - x / 40 * 0.3 - (y % 4 === 3 ? 0.26 : 0)))
  rect(art, 33, 1, 5, 8, RAMPS.brick[3]); rect(art, 33, 1, 5, 1, RAMPS.brick[5]); rect(art, 37, 2, 1, 7, RAMPS.brick[1])
  rect(art, 12, 24, 7, 12, RAMPS.cobalt[2]); rect(art, 13, 25, 5, 11, RAMPS.cobalt[3]); put(art, 17, 30, RAMPS.gold[4])
  for (const x of [23, 32]) { rect(art, x, 24, 6, 6, RAMPS.wood[2]); rect(art, x + 1, 25, 4, 4, RAMPS.water[4]); rect(glow, x + 1, 25, 4, 4, RAMPS.gold[4]) }
  outline(art, RAMPS.black[0], RAMPS.shingle[0])
  return { ...drawn(art, 23, 36), glow }
}

/** Hot water that comes out of the ground, down over terraces. */
export function spring(where: Where): Scene {
  const { seed } = where, stone = RAMPS.limestone, warm = RAMPS.teal
  const pools = [{ x: 14, back: 112, wide: 62, up: 40 }, { x: -52, back: 84, wide: 58, up: 28 }, { x: 48, back: 70, wide: 60, up: 18 }, { x: -14, back: 42, wide: 74, up: 8 }]
  const inside = ({ x: at, back: from, wide }: (typeof pools)[number], x: number, back: number) => Math.hypot((x - at) / wide, (back - from) * 2 / wide) + (noise2(x / 14, back / 9, seed) - 0.5) * 0.3
  const terraces = (): Drawn => heap({
    half: 140, deep: 158, edge: stone[0], step: 2, fades: 4,
    high: (x, back) => pools.reduce((most, pool) => { const d = inside(pool, x, back); return Math.max(most, d < 0.84 ? pool.up : d < 1 ? pool.up + 4 : d < 1.16 ? pool.up * (1.16 - d) / 0.16 : 0) }, 0),
    tone: ({ x, back, up, light, wall }) => {
      const pool = pools.filter(one => inside(one, x, back) < 0.84).sort((a, b) => b.up - a.up)[0]
      if (pool && !wall && Math.abs(up - pool.up) < 1.5) { const d = inside(pool, x, back); return d > 0.74 ? warm[2] : noise2(x / 7, back / 2, seed) > 0.68 ? warm[5] : warm[d < 0.4 ? 3 : 4] }
      return shade(stone, light * 1.1 + 0.06 + (noise2(x / 2.4, up / 5, seed) - 0.5) * 0.4)
    },
  })
  return {
    wide: 18, deep: 10,
    pieces: [
      { key: 'pools', x: 0, back: 0, behind: 140, draw: terraces },
      ...pools.flatMap(({ x, back, up, wide }, nth) => [-0.4, 0.35].map((out, m) => ({ key: `steam-${nth}-${m}`, x: Math.round(x + wide * out), back, smoke: { x: 0, y: -Math.round(up * 0.86) - 2 }, draw: () => NOTHING }))),
      ...[[-128, 40, 1], [-136, 78, 2], [128, 36, 3], [134, 92, 4], [-92, 134, 5], [92, 138, 6], [-20, 150, 7], [44, 148, 8]].map(([x, back, nth]) => tree(where, nth, x, back, 0.86 + (nth % 4) * 0.09)),
      ...[[-90, 16, 1], [-74, 8, 5], [72, 12, 2], [100, 20, 4]].map(([x, back, nth]) => boulder(nth, x, back, stone)),
    ],
  }
}
