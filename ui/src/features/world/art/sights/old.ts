import { hash2, noise2 } from '../../../../domain/world/noise'
import { RAMPS, type Ramp } from '../palette'
import { disc, line, outline, put, rect, shade, sprite } from '../pixels'
import type { Drawn } from './heap'
import { NOTHING } from './hills'
import { finished, opening, overgrown, site, tower, wall, type Site } from './mason'
import { boulder, drawn, dry, nearestOf, tree, type Scene, type Where } from './scene'

/** What is left of what people built a long time ago, as they built it in that part of the world. */

/** A column: whole, or broken off at a height. */
function column(one: Site, cx: number, foot: number, high: number, ramp: Ramp, broken: boolean): void {
  rect(one.art, cx - 7, foot - 3, 15, 4, ramp[4]); rect(one.art, cx - 7, foot, 15, 1, ramp[2]); rect(one.art, cx - 6, foot - 5, 13, 2, ramp[3])
  for (let up = 5; up < high - (broken ? 0 : 6); up += 1) for (let x = -5; x <= 5; x += 1) { if (broken && up > high - 6 + (noise2((cx + x) / 2, 3, one.seed) - 0.5) * 9) continue; put(one.art, cx + x, foot - up, shade(ramp, 0.8 - (x + 5) * 0.06 - ((x + 5) % 3 === 2 ? 0.2 : 0) - (up % 14 === 0 ? 0.22 : 0))) }
  if (!broken) { rect(one.art, cx - 6, foot - high + 3, 13, 3, ramp[4]); rect(one.art, cx - 8, foot - high, 17, 3, ramp[5]); rect(one.art, cx - 8, foot - high + 2, 17, 1, ramp[2]) }
}
/** A temple that has lost its roof, with half of its columns down. */
function temple(where: Where): Drawn {
  const one = site(236, 146, where.seed), foot = 136, ramp = RAMPS.limestone, { art } = one
  for (const [step, wide] of [[0, 224], [1, 212], [2, 200]]) wall(one, 118 - wide / 2, foot - step * 5, wide, 5, ramp, { long: 19, tall: 5, light: 0.8 - step * 0.03, falls: 0.16 })
  for (const [n, high, broken] of [[0, 66, 0], [1, 66, 0], [2, 34, 1], [3, 52, 1], [4, 18, 1]] as const) column(one, 48 + n * 34, foot - 24, high, [ramp[0], ramp[1], ramp[2], ramp[2], ramp[3], ramp[4]], broken === 1)
  // What is left of its gable lies on the first three.
  for (const [n, high, broken] of [[0, 88, 0], [1, 88, 0], [2, 88, 0], [3, 44, 1], [4, 66, 1], [5, 26, 1]] as const) column(one, 32 + n * 34, foot - 14, high, ramp, broken === 1)
  wall(one, 22, foot - 102, 92, 9, ramp, { long: 23, tall: 9, light: 0.8 }); rect(art, 20, foot - 113, 95, 3, ramp[5]); rect(art, 20, foot - 111, 95, 1, ramp[2])
  for (let x = 24; x < 110; x += 8) { rect(art, x, foot - 108, 3, 6, ramp[2]); rect(art, x + 1, foot - 108, 1, 6, ramp[3]) }
  for (let up = 0; up < 24; up += 1) for (let x = Math.round(up * 2.1); x < 64 - (up > 6 ? (noise2(up / 3, 2, where.seed) * 22) : 0); x += 1) put(art, 22 + x, foot - 114 - up, shade(ramp, up > x / 2.1 - 3 ? 0.9 : 0.5 + (hash2(x >> 3, up >> 2, 5) - 0.5) * 0.2))
  overgrown(one, where.warm && !dry(where) ? RAMPS.lush : RAMPS.leaf, dry(where) ? 0.16 : 0.3)
  return finished(one, 118, foot)
}
/** Steps up to the sky, and the forest that has them back. */
function stepped(where: Where): Drawn {
  const one = site(250, 190, where.seed), foot = 180, ramp = RAMPS.limestone, { art } = one, floors = 6
  for (let n = 0; n < floors; n += 1) { const half = 112 - n * 15; wall(one, 125 - half, foot - n * 21, half * 2, 21, ramp, { long: 11, tall: 7, light: 0.66 + n * 0.02, falls: 0.3 }); rect(art, 125 - half - 1, foot - n * 21 - 20, half * 2 + 2, 2, ramp[5]); rect(art, 125 - half - 1, foot - n * 21 - 18, half * 2 + 2, 1, ramp[1]) }
  for (let up = 0; up < floors * 21; up += 1) for (let x = -17; x <= 17; x += 1) put(art, 125 + x, foot - up, Math.abs(x) > 13 ? shade(ramp, 0.86 - (x > 0 ? 0.24 : 0)) : shade(ramp, up % 4 === 0 ? 0.16 : up % 4 === 3 ? 0.86 : 0.6))
  wall(one, 97, foot - 126, 56, 30, ramp, { long: 9, tall: 6, light: 0.7 }); wall(one, 92, foot - 156, 66, 6, ramp, { long: 13, tall: 6, light: 0.84 })
  for (const x of [109, 125, 141]) opening(one, x, foot - 126, 4, 20, { frame: ramp[2], lit: false })
  for (let x = 0; x < 34; x += 1) for (let up = 0; up < 12 + noise2(x / 4, 4, where.seed) * 10; up += 1) if ((x + up) % 7 > 1) put(art, 108 + x, foot - 162 - up, shade(ramp, 0.7 - x / 34 * 0.24))
  overgrown(one, RAMPS.lush, 0.46)
  return finished(one, 125, foot)
}
/** Walls without a roof, and windows that only the sky looks through. */
function abbeyRuin(where: Where): Drawn {
  const one = site(236, 150, where.seed), foot = 142, stone = RAMPS.stone, { art } = one
  const crumbled = (left: number, wide: number, high: (x: number) => number, light: number) => { for (let x = 0; x < wide; x += 1) { const tall = Math.round(high(x) + (noise2((left + x) / 5, 1, where.seed) - 0.5) * 14 + (noise2((left + x) / 2, 2, where.seed) - 0.5) * 4); for (let up = 0; up < tall; up += 1) { const row = up >> 2, shift = row % 2 ? 4 : 0; put(art, left + x, foot - up, shade(stone, light - x / wide * 0.2 + ((x + shift) % 8 === 7 || up % 4 === 3 ? -0.2 : (hash2((x + shift) >> 3, row, where.seed) - 0.5) * 0.24))) } } }
  const sky = (cx: number, up: number, half: number, high: number) => { opening(one, cx, foot - up, half, high, { pointed: true, frame: stone[4], lit: false, inside: 0x00ff00ff }); one.art.data.forEach((tone, n) => { if (tone === 0x00ff00ff) one.art.data[n] = 0 }) }
  crumbled(40, 168, x => 46 - x * 0.12, 0.46); for (const x of [70, 100, 130, 160]) sky(x, 12, 6, 28)
  // The end wall still stands, with its great window.
  crumbled(12, 66, x => 118 - Math.abs(x - 33) * 1.1, 0.7)
  sky(45, 24, 15, 68); for (const x of [36, 45, 54]) rect(art, x, foot - 78, 2, 54, stone[3]); rect(art, 31, foot - 62, 29, 2, stone[3])
  crumbled(170, 32, x => 86 - x * 1.2, 0.66); sky(184, 44, 4, 20); opening(one, 184, foot, 6, 24, { pointed: true, frame: stone[4], lit: false })
  crumbled(78, 30, x => 34 - x * 0.9, 0.68); crumbled(140, 30, x => 10 + x * 0.6, 0.66); crumbled(202, 24, x => 26 - x, 0.6)
  overgrown(one, where.snowy ? RAMPS.snow : RAMPS.leaf, 0.42)
  return finished(one, 118, foot)
}
/** One round piece of a column, on its side. */
const drum = (ramp: Ramp): Drawn => { const art = sprite(26, 18); for (let y = 0; y < 13; y += 1) for (let x = 0; x < 16; x += 1) put(art, 3 + x, 2 + y, shade(ramp, 0.86 - y * 0.05 - (y % 3 === 2 ? 0.16 : 0))); disc(art, 19, 8, 4, 6.4, ramp[4]); disc(art, 19, 8, 2, 3.4, ramp[3]); outline(art, RAMPS.black[1], RAMPS.shingle[0]); return drawn(art, 12, 15) }

/** Two walls like mountains with a gate between them, and pictures all over. */
function pylon(where: Where): Drawn {
  const one = site(244, 150, where.seed), { art } = one, foot = 140, ramp = RAMPS.limestone
  wall(one, 96, foot, 52, 64, ramp, { long: 13, tall: 6, light: 0.6 })
  for (const [left, high, whole] of [[22, 108, true], [142, 108, false]] as const) for (let up = 0; up < high; up += 1) {
    const inset = Math.round(up * 0.11), wide = 80 - inset * 2, top = whole ? high : high - 8 - Math.max(0, noise2(up / 5, 3, where.seed)) * 2
    for (let x = 0; x < wide; x += 1) {
      if (!whole && up > top - 22 + (noise2((left + x) / 7, 4, where.seed) - 0.5) * 26 - x * 0.34 + 14) continue
      const row = Math.floor(up / 13), carved = up % 13 > 2 && up % 13 < 11 && up > 8 && up < high - 14 && hash2(Math.floor((x + inset) / 4), row * 7 + Math.floor((up % 13) / 3), where.seed) > 0.62
      put(art, left + inset + x, foot - up, shade(ramp, 0.78 - x / wide * 0.26 - (carved ? 0.26 : 0) - (up % 13 === 0 ? 0.14 : 0) + (x < 3 ? 0.16 : 0) - (x > wide - 4 ? 0.16 : 0)))
    }
    if (whole && up === high - 1) for (let k = 0; k < 7; k += 1) rect(art, left + inset - k, foot - high - k, wide + k * 2, 1, ramp[k > 4 ? 5 : k === 0 ? 1 : 3])
  }
  rect(art, 94, foot - 70, 56, 6, ramp[4]); rect(art, 94, foot - 70, 56, 1, ramp[5]); disc(art, 122, foot - 67, 3, 3, RAMPS.gold[4]); rect(art, 108, foot - 68, 11, 2, RAMPS.teal[3]); rect(art, 125, foot - 68, 11, 2, RAMPS.teal[3])
  rect(art, 110, foot - 50, 24, 51, RAMPS.black[1]); rect(art, 108, foot - 52, 28, 3, ramp[5]); rect(art, 107, foot - 50, 3, 51, ramp[4]); rect(art, 134, foot - 50, 3, 51, ramp[2])
  for (const [cx, high] of [[88, 92], [156, 58]]) { for (let up = 0; up < high; up += 1) { const half = 5 - up / 40; for (let x = -Math.round(half); x <= half; x += 1) put(art, cx + x, foot + 4 - up, shade(RAMPS.rose, 0.7 - x * 0.09 - (up % 9 > 5 && Math.abs(x) < 3 ? 0.2 : 0))) } if (high > 80) for (let k = 0; k < 8; k += 1) rect(art, cx - Math.round((7 - k) / 2.4), foot + 4 - high - k, Math.round((7 - k) / 1.2) + 1, 1, RAMPS.gold[4]) ; rect(art, cx - 8, foot + 1, 17, 5, ramp[3]); rect(art, cx - 8, foot + 1, 17, 1, ramp[5]) }
  // Whoever sat there for so long has lost some of his face.
  for (const cx of [70, 174]) { rect(art, cx - 9, foot - 14, 19, 19, ramp[3]); rect(art, cx - 9, foot - 14, 19, 2, ramp[5]); rect(art, cx - 6, foot - 30, 13, 17, ramp[4]); rect(art, cx + 3, foot - 30, 4, 17, ramp[2]); disc(art, cx, foot - 35, 5, 6, ramp[4]); rect(art, cx - 6, foot - 38, 13, 3, RAMPS.cobalt[3]); rect(art, cx - 8, foot - 6, 7, 11, ramp[4]); rect(art, cx + 2, foot - 6, 7, 11, ramp[3]) }
  return finished(one, 122, foot + 4)
}
/** Towers like buds of a lotus, and trees between them that never asked. */
function lotus(where: Where): Drawn {
  const one = site(250, 178, where.seed), { art } = one, foot = 168, ramp = where.warm ? RAMPS.shingle : RAMPS.stone, stone: Ramp = [ramp[0], ramp[1], ramp[2], ramp[3], ramp[4], RAMPS.limestone[4]]
  for (const [step, wide] of [[0, 230], [1, 212]]) wall(one, 125 - wide / 2, foot - step * 7, wide, 7, stone, { long: 15, tall: 7, light: 0.7 })
  const bud = (cx: number, base: number, half: number, high: number) => {
    wall(one, cx - half, base, half * 2 + 1, Math.round(high * 0.3), stone, { long: 9, tall: 5, light: 0.66 })
    const tiers = 6, from = base - Math.round(high * 0.3)
    for (let up = 0; up < high * 0.7; up += 1) { const share = up / (high * 0.7), tier = Math.floor(share * tiers), within = share * tiers - tier, reach = (half + 3) * (1 - (tier / tiers) ** 2.1) * (within < 0.22 ? 1.06 : 0.92); for (let x = -Math.round(reach); x <= reach; x += 1) put(art, cx + x, from - up, shade(stone, 0.72 - x / half * 0.26 - (within < 0.16 ? 0.24 : 0) - ((x + 60) % 5 === 0 ? 0.14 : 0) + (hash2((x + 60) >> 1, tier, where.seed) - 0.5) * 0.2)) }
    opening(one, cx, base, Math.max(2, Math.round(half * 0.32)), Math.round(high * 0.22), { frame: stone[4], lit: false }); rect(art, cx - Math.round(half * 0.62), from + 2, Math.round(half * 1.24), 2, stone[5])
  }
  bud(46, foot - 14, 17, 78); bud(204, foot - 14, 17, 78)
  wall(one, 26, foot - 14, 198, 28, stone, { light: 0.6, long: 11, tall: 5 }); for (let x = 36; x < 216; x += 11) if (Math.abs(x - 125) > 26) opening(one, x, foot - 14, 3, 17, { frame: stone[3], lit: false })
  rect(art, 24, foot - 43, 202, 3, stone[4])
  bud(125, foot - 14, 27, 142); for (let up = 0; up < 15; up += 1) rect(art, 113, foot - up, 24, 1, stone[up % 3 === 2 ? 5 : up % 3 ? 3 : 1])
  overgrown(one, where.warm ? RAMPS.lush : RAMPS.leaf, 0.34)
  return finished(one, 125, foot)
}
/** Walls of earth, which the rain has been taking back since. */
function earthen(where: Where): Drawn {
  const one = site(240, 140, where.seed), { art } = one, foot = 132, ramp = where.warm || dry(where) ? RAMPS.ochre : RAMPS.shingle, mud: Ramp = [RAMPS.limestone[0], RAMPS.limestone[1], ramp[1], ramp[2], RAMPS.limestone[3], RAMPS.limestone[4]]
  const piled = (left: number, wide: number, high: (x: number) => number, light: number) => { for (let x = 0; x < wide; x += 1) { const tall = high(x) + (noise2((left + x) / 9, 1, where.seed) - 0.5) * 20 + (noise2((left + x) / 3, 2, where.seed) - 0.5) * 4; for (let up = 0; up < tall; up += 1) put(art, left + x, foot - up, shade(mud, light - x / wide * 0.2 + (noise2((left + x) / 4, up / 2.4, where.seed + 3) - 0.5) * 0.34 - (up % 13 === 0 ? 0.12 : 0) + (up > tall - 3 ? 0.2 : 0) - (up < 4 ? 0.12 : 0))) } }
  piled(20, 200, x => 44 + Math.sin(x / 23) * 6, 0.5)
  piled(74, 62, x => 98 - Math.abs(x - 26) * 0.7, 0.62)
  for (const [x, y] of [[88, 74], [104, 74], [120, 70], [96, 50], [114, 50]]) opening(one, x, foot - y, 2, 8, { lit: false })
  for (const up of [40, 64]) for (let x = 78; x < 134; x += 9) { rect(art, x, foot - up, 2, 3, RAMPS.wood[2]); rect(art, x, foot - up, 2, 1, RAMPS.wood[4]) }
  tower(one, 34, foot, 17, 58, mud, { long: 30, tall: 13 }); tower(one, 198, foot, 19, 42, mud, { long: 30, tall: 13 })
  piled(52, 74, x => 26 - x * 0.1, 0.72); piled(142, 40, x => 20 + x * 0.3, 0.7)
  opening(one, 136, foot, 8, 30, { frame: mud[5], lit: false }); opening(one, 34, foot - 30, 2, 9, { lit: false }); opening(one, 78, foot, 5, 18, { frame: mud[5], lit: false })
  // Somebody has left a ladder.
  line(art, 160, foot, 168, foot - 34, RAMPS.wood[3]); line(art, 167, foot, 175, foot - 34, RAMPS.wood[2]); for (let up = 4; up < 34; up += 5) line(art, 160 + Math.round(up * 0.23), foot - up, 168 + Math.round(up * 0.23), foot - up, RAMPS.wood[4])
  if (!dry(where)) overgrown(one, RAMPS.leaf, 0.24)
  return finished(one, 120, foot)
}

/** Where which of them were built: whichever of these is the nearest to a place says how it looks there. */
const STYLES = [
  ...([[24, 32], [30, 31], [17, 33]] as const).map(at => [pylon, at] as const),
  ...([[38, 23], [36, 8], [40, -4], [35, 37], [41, 13], [38, 30]] as const).map(at => [temple, at] as const),
  ...([[54, -3], [50, 10], [48, 1], [52, 20], [47, 25]] as const).map(at => [abbeyRuin, at] as const),
  ...([[17, -91], [20, -99], [14, -87], [-9, -77], [-14, -71]] as const).map(at => [stepped, at] as const),
  ...([[13, 104], [20, 78], [12, 78], [-7.6, 110], [21, 95], [25, 85], [16, 106]] as const).map(at => [lotus, at] as const),
  ...([[16, -5], [32, 54], [40, 64], [36, -108], [40, -90], [24, 45], [-19, 30], [5, 10], [38, 90], [35, 110], [36, 137], [55, 60], [55, 100], [-25, 135], [-40, -68], [-15, -50]] as const).map(at => [earthen, at] as const),
]

export function ruins(where: Where, style = nearestOf(STYLES, where)): Scene {
  const jungle = where.land === 'jungle' || style === stepped || style === lotus, classic = style === temple || style === pylon, ramp = style === abbeyRuin ? RAMPS.stone : RAMPS.limestone
  return {
    wide: 18, deep: 9,
    pieces: [
      { key: 'ruin', x: 0, back: 36, behind: 60, draw: () => style(where) },
      ...[[-112, 14, 0], [94, 10, 1], [70, 18, 2]].map(([x, back, nth]) => ({ key: `drum-${nth}`, x, back, shade: classic ? 20 : 0, draw: () => classic ? drum(ramp) : NOTHING })),
      ...[[-140, 26, 1], [-122, 60, 2], [142, 22, 3], [128, 62, 4], ...jungle ? [[-88, 12, 5], [96, 30, 6], [-150, 92, 7], [150, 96, 8]] : []].map(([x, back, nth]) => tree(where, nth, x, back, 0.86 + nth % 4 * 0.1)),
      ...[[-92, 6, 1], [112, 16, 4], [-60, 16, 3], [34, 8, 5]].map(([x, back, nth]) => boulder(nth, x, back, ramp)),
      ...[[-46, 8], [58, 4], [120, 6]].map(([x, back], nth) => tree(where, 40 + nth, x, back, 1, { kind: 'bush' })),
    ],
  }
}
/** Steps up to the sky, wherever they are. */
export const steps = (where: Where): Scene => ruins(where, stepped)
