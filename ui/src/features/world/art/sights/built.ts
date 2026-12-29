import { noise2 } from '../../../../domain/world/noise'
import { ACCENTS, RAMPS, type Ramp } from '../palette'
import { disc, line, outline, put, rect, shade, sprite } from '../pixels'
import { heap, type Drawn } from './heap'
import { grassOf, rockOf } from './hills'
import { cone, dome, finished, gable, opening, site, teeth, tower, wall, type Site } from './mason'
import { boulder, drawn, dry, rolls, tree, type Piece, type Scene, type Where } from './scene'

/** Castles, and wherever else people hold out: to look at the stars, or through a winter. */


/** A hill to build on: grass on top, and rock where it is steep. */
const hill = (where: Where, half: number, middle: number, high: number): Piece => ({
  key: 'hill', x: 0, back: 0, behind: middle + half / 2,
  draw: () => {
    const { seed } = where, [grass, rock] = [grassOf(where), rockOf({ ...where, land: dry(where) ? 'desert' : 'rock' })]
    return heap({
      half: half + 8, deep: Math.round(middle + half / 1.4), edge: rock[0], step: 2, fades: 7,
      high: (x, back) => { const turn = Math.atan2((back - middle) * 1.75, x), r = Math.hypot(x, (back - middle) * 1.75) / half * (1 + (noise2(Math.cos(turn) * 2.6 + 5, Math.sin(turn) * 2.6 + 5, seed) - 0.5) * 0.3); return r >= 1 ? 0 : high * Math.min(1, (1 - r) * 3.6) ** 0.8 + (noise2(x / 9, back / 6, seed + 1) - 0.5) * 4 },
      tone: ({ x, back, up, light, wall: steep }) => (steep || light < 0.42) && up > 6 && up < high - 3 && noise2(x / 9, up / 8, seed + 3) > 0.36 ? shade(rock, light * 1.1 + (noise2(x / 3, up / 6, seed + 5) - 0.5) * 0.5) : shade(grass, 0.3 + light * 0.46 + (noise2(x / 3, back / 2, seed) - 0.5) * 0.34),
    })
  },
})
const pennant = ({ art }: Site, x: number, foot: number, cloth: Ramp, high = 15): void => { rect(art, x, foot - high, 1, high, RAMPS.wood[2]); for (let k = 0; k < 9; k += 1) for (let j = 0; j < 5 - Math.floor(k / 2); j += 1) put(art, x + 1 + k, foot - high + j + (k > 4 ? 1 : 0), shade(cloth, 0.8 - k * 0.05)) }

export function castle(where: Where): Scene {
  const { seed } = where, roll = rolls(seed), sandy = dry(where) || where.warm, stone = sandy ? RAMPS.limestone : RAMPS.stone, roof = sandy ? RAMPS.clay : [RAMPS.slate, RAMPS.cobalt, RAMPS.clay][Math.floor(roll(1) * 3)], cloth = [RAMPS.red, RAMPS.gold, RAMPS.teal][Math.floor(roll(2) * 3)]
  const draw = (): Drawn => {
    const one = site(230, 176, seed), foot = 168
    const spire = (cx: number, half: number, high: number, up: number, top: number) => { tower(one, cx, foot - up, half, high, stone); if (sandy) teeth(one, cx - half, foot - up - high, half * 2 + 1, stone, 3); else { rect(one.art, cx - half - 2, foot - up - high, half * 2 + 5, 2, stone[1]); cone(one, cx, foot - up - high, half + 3, top, roof); pennant(one, cx, foot - up - high - top, cloth, 10) } }
    // What stands behind the yard comes first.
    wall(one, 44, foot - 26, 142, 34, stone, { light: 0.5 })
    teeth(one, 44, foot - 60, 142, stone, 4, 0.54)
    spire(50, 9, 48, 28, 22); spire(182, 9, 52, 28, 24)
    // The keep, higher than everything else.
    wall(one, 88, foot - 18, 50, 90, stone, { light: 0.7, falls: 0.3 })
    teeth(one, 86, foot - 108, 54, stone, 4, 0.72)
    if (!sandy) { gable(one, 91, foot - 109, 44, 26, roof, 0.62); pennant(one, 113, foot - 134, cloth, 16) }
    spire(140, 8, 100, 18, 24)
    for (const [x, y] of [[100, 46], [114, 46], [126, 46], [100, 74], [114, 74], [126, 74]]) opening(one, x, foot - y, 2, 10, { frame: stone[1] })
    // The wall in front, with its gate.
    wall(one, 22, foot, 186, 34, stone, { light: 0.72, falls: 0.24 })
    teeth(one, 22, foot - 34, 186, stone, 4, 0.76)
    for (const x of [48, 66, 164, 182]) opening(one, x, foot - 14, 1, 9, { lit: false, frame: stone[1] })
    spire(20, 13, 58, 0, 32); spire(210, 13, 58, 0, 32)
    tower(one, 97, foot, 10, 50, stone); tower(one, 133, foot, 10, 50, stone)
    wall(one, 104, foot, 23, 44, stone, { light: 0.62 })
    teeth(one, 87, foot - 50, 21, stone, 3, 0.8); teeth(one, 123, foot - 50, 21, stone, 3, 0.72); teeth(one, 106, foot - 44, 19, stone, 3, 0.7)
    opening(one, 115, foot, 8, 27, { frame: stone[1], lit: false })
    for (let y = 9; y < 25; y += 4) for (let x = -7; x <= 7; x += 1) if (Math.abs(x) < 8 - Math.max(0, y - 18)) put(one.art, 115 + x, foot - y, RAMPS.wood[3])
    for (let x = -6; x <= 6; x += 4) for (let y = 7; y < 24 - Math.max(0, Math.abs(x) - 3); y += 1) put(one.art, 115 + x, foot - y, RAMPS.wood[2])
    for (const [cx, y] of [[20, 34], [210, 34], [97, 34], [133, 34], [140, 84], [50, 50], [182, 54]]) opening(one, cx, foot - y, 1, 8, { frame: stone[1] })
    return finished(one, 115, foot)
  }
  return {
    wide: 20, deep: 10,
    pieces: [
      hill(where, 152, 82, 34),
      { key: 'castle', x: 0, back: 66, up: 33, light: 84, rise: 40, draw },
      ...[[-134, 20, 1], [-112, 8, 2], [138, 16, 3], [116, 6, 4], [-150, 58, 5], [152, 60, 6]].map(([x, back, nth]) => tree(where, nth, x, back, 0.86 + nth % 3 * 0.1)),
      ...[[-60, 10, 1], [72, 12, 4], [-44, 5, 2]].map(([x, back, nth]) => boulder(nth, x, back, sandy ? RAMPS.limestone : RAMPS.stone)),
    ],
  }
}

export function observatory(where: Where): Scene {
  const { seed } = where
  const house = (half: number, high: number, slit: boolean): Drawn => {
    const one = site(half * 2 + 20, high + half * 2 + 20, seed), foot = high + half + 8, cx = half + 10, { art } = one
    tower(one, cx, foot, half, high, RAMPS.white, { long: 13, tall: 9 }); rect(art, cx - half - 2, foot - high - 1, half * 2 + 5, 3, RAMPS.silver[2]); rect(art, cx - half - 2, foot - high - 1, half * 2 + 5, 1, RAMPS.silver[5])
    dome(one, cx, foot - high - 1, half, half, RAMPS.silver, 0, 9)
    for (let x = -half + 6; x < half - 3; x += 9) { rect(art, cx + x, foot - Math.round(high * 0.66), 4, 6, RAMPS.cobalt[2]); rect(one.glow, cx + x, foot - Math.round(high * 0.66), 4, 6, ACCENTS.windowGlow) }
    if (slit) {
      // It is open toward the sky, and its glass looks out.
      for (let up = 0; up < half - 1; up += 1) { const reach = 5 * (1 - (up / half) ** 4), at = Math.round(cx + 6 + up * 0.1); for (let x = -Math.round(reach); x <= reach; x += 1) put(art, at + x, foot - high - 2 - up, RAMPS.black[Math.abs(x) > reach - 1 ? 3 : 1]) }
      for (let k = 0; k < 24; k += 1) for (let w = -3; w <= 3; w += 1) put(art, Math.round(cx + 5 + k * 0.56 + w * 0.8), Math.round(foot - high - 12 - k * 0.82 + w * 0.56), shade(RAMPS.grey, 0.86 - (w + 3) * 0.11))
      for (let w = -3; w <= 3; w += 1) put(art, Math.round(cx + 19 + w * 0.8), Math.round(foot - high - 32 + w * 0.56), RAMPS.dew[4])
      rect(one.glow, cx + 3, foot - high - 8, 7, 5, RAMPS.red[3])
    }
    rect(art, cx - 4, foot - 14, 9, 14, RAMPS.cobalt[1]); rect(art, cx - 3, foot - 13, 7, 13, RAMPS.cobalt[2])
    return finished(one, cx, foot)
  }
  return {
    wide: 18, deep: 9,
    pieces: [
      hill(where, 138, 74, 38),
      { key: 'great', x: -14, back: 74, up: 38, light: 60, rise: 30, draw: () => house(42, 34, true) },
      { key: 'small', x: 62, back: 66, up: 37, light: 34, rise: 16, draw: () => house(19, 18, false) },
      ...[[-122, 18, 1], [-134, 48, 2], [126, 14, 3], [136, 50, 4], [-92, 8, 5]].map(([x, back, nth]) => tree(where, nth, x, back, 0.86 + nth % 3 * 0.1)),
      ...[[84, 6, 1], [-46, 7, 4], [46, 11, 2]].map(([x, back, nth]) => boulder(nth, x, back, RAMPS.stone)),
    ],
  }
}

/** Where people live through a winter that has no day in it. */
export function station(where: Where): Scene {
  const { seed } = where
  const main = (): Drawn => {
    const one = site(200, 116, seed), { art, glow } = one, foot = 108
    for (let x = 18; x < 184; x += 27) { rect(art, x, foot - 26, 4, 27, RAMPS.grey[2]); rect(art, x, foot - 26, 1, 27, RAMPS.grey[4]); line(art, x + 2, foot - 24, x + 14, foot - 2, RAMPS.grey[2]) }
    for (let up = 0; up < 38; up += 1) for (let x = 0; x < 180; x += 1) { const round = up < 6 ? 6 - up : up > 31 ? up - 31 : 0; if (x < round || x >= 180 - round) continue; const seam = x % 45 === 44; put(art, 10 + x, foot - 26 - up, up > 26 ? shade(RAMPS.white, 0.86 - x / 180 * 0.3) : seam ? RAMPS.red[1] : shade(RAMPS.red, 0.7 - x / 180 * 0.2 - (up < 6 ? 0.24 : 0) + (up === 26 ? 0.2 : 0))) }
    for (let x = 24; x < 180; x += 15) if (x % 45 > 8) { rect(art, x, foot - 48, 9, 10, RAMPS.black[2]); rect(art, x + 1, foot - 47, 7, 8, RAMPS.gold[4]); rect(art, x + 1, foot - 47, 3, 3, RAMPS.gold[5]); rect(glow, x + 1, foot - 47, 7, 8, ACCENTS.windowHot) }
    rect(art, 88, foot - 51, 13, 25, RAMPS.black[2]); rect(art, 89, foot - 50, 11, 24, RAMPS.gold[3]); rect(art, 97, foot - 38, 1, 2, RAMPS.black[1]); for (let k = 0; k < 7; k += 1) rect(art, 88 + k * 4, foot - 25 + k * 4, 14, 1, RAMPS.grey[4]); line(art, 101, foot - 36, 128, foot - 9, RAMPS.gold[4])
    // Snow on its roof, a mast, and an ear for what comes from the sky.
    for (let x = 0; x < 170; x += 1) rect(art, 15 + x, foot - 65 - Math.round(noise2(x / 9, 1, seed) * 3), 1, 3 + Math.round(noise2(x / 9, 1, seed) * 3), RAMPS.snow[5])
    rect(art, 40, foot - 104, 2, 40, RAMPS.grey[3]); for (let y = 0; y < 38; y += 7) { line(art, 36, foot - 66 - y, 45, foot - 72 - y, RAMPS.grey[3]) } disc(art, 41, foot - 105, 1.6, 1.6, RAMPS.red[4]); disc(glow, 41, foot - 105, 2, 2, RAMPS.red[4])
    rect(art, 152, foot - 74, 3, 10, RAMPS.grey[2]); for (let y = -11; y <= 11; y += 1) { const bend = Math.round((1 - (y / 11) ** 2) * 6); rect(art, 150 - bend + (y >> 2), foot - 82 + y, 4 + (y > 0 ? 1 : 0), 1, shade(RAMPS.white, 0.8 - (y + 11) / 40)) } line(art, 152, foot - 82, 143, foot - 91, RAMPS.grey[2])
    return finished(one, 100, foot)
  }
  const ball = (): Drawn => { const one = site(66, 60, seed), foot = 52; dome(one, 33, foot, 27, 40, RAMPS.silver, 0, 0); for (let up = 0; up < 40; up += 1) for (let x = -27; x <= 27; x += 1) if (Math.abs(x) <= 27 * Math.sqrt(1 - (up / 40) ** 2) && ((x + up + 200) % 11 === 0 || (x - up + 200) % 11 === 0)) put(one.art, 33 + x, foot - up, RAMPS.silver[1]); rect(one.art, 28, foot - 12, 10, 13, RAMPS.black[2]); rect(one.art, 29, foot - 11, 8, 12, RAMPS.cobalt[3]); return finished(one, 33, foot) }
  const crawler = (): Drawn => { const one = site(56, 38, seed), { art, glow } = one; for (let y = 0; y < 14; y += 1) rect(art, 7 + (y < 3 ? 2 : 0), 12 + y, 40 - (y < 3 ? 6 : 0), 1, shade(RAMPS.orange, 0.74 - y * 0.03)); rect(art, 26, 5, 18, 9, RAMPS.orange[3]); rect(art, 28, 7, 6, 6, RAMPS.water[5]); rect(art, 36, 7, 6, 6, RAMPS.water[4]); rect(glow, 45, 17, 4, 3, ACCENTS.windowHot); rect(art, 45, 17, 3, 3, RAMPS.gold[5]); rect(art, 4, 26, 46, 8, RAMPS.black[2]); for (let x = 5; x < 50; x += 4) { rect(art, x, 27, 2, 6, RAMPS.black[4]) } for (const x of [11, 20, 29, 38, 45]) disc(art, x, 30, 2.6, 2.6, RAMPS.grey[4]); return finished(one, 28, 33) }
  const crates = (): Drawn => { const art = sprite(34, 28); for (const [x, y, tone] of [[2, 14, 'wood'], [15, 14, 'orange'], [8, 3, 'teal']] as const) { rect(art, x, y, 13, 11, RAMPS[tone][3]); rect(art, x, y, 13, 2, RAMPS[tone][5]); rect(art, x + 11, y, 2, 11, RAMPS[tone][2]); line(art, x + 1, y + 3, x + 10, y + 9, RAMPS[tone][2]) } outline(art, RAMPS.black[1], RAMPS.wood[0]); return drawn(art, 17, 25) }
  return {
    wide: 18, deep: 8,
    pieces: [
      { key: 'station', x: -18, back: 48, shade: 150, light: 92, rise: 40, draw: main },
      { key: 'ball', x: 118, back: 70, shade: 50, light: 40, rise: 14, draw: ball },
      { key: 'crawler', x: 92, back: 16, shade: 44, light: 34, rise: 16, draw: crawler },
      { key: 'crates', x: -112, back: 14, shade: 28, draw: crates },
      ...[[-138, 30, 1], [136, 26, 4], [-70, 8, 3]].map(([x, back, nth]) => boulder(nth, x, back, RAMPS.snow)),
    ],
  }
}
