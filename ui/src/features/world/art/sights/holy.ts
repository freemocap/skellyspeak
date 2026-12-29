import { hash2 } from '../../../../domain/world/noise'
import type { PlantKind } from '../flora'
import { ACCENTS, RAMPS } from '../palette'
import { disc, line, outline, put, rect, shade, sprite } from '../pixels'
import type { Drawn } from './heap'
import { dome, finished, gable, opening, site, tower, wall } from './mason'
import { ruins } from './old'
import { boulder, drawn, dry, nearestOf, rolls, tree, type Scene, type Where } from './scene'

/** Where people come to pray, as they have built it in that part of the world. */

/** One roof above the other, each with its corners turned up. */
function pagoda(where: Where): Drawn {
  const one = site(132, 214, where.seed), { art, glow } = one, foot = 206, cx = 66, floors = 5, roof = RAMPS.slate
  wall(one, cx - 44, foot, 88, 9, RAMPS.stone, { long: 11, tall: 5, light: 0.74 }); for (let up = 0; up < 9; up += 1) rect(art, cx - 9, foot - up, 18, 1, RAMPS.stone[up % 3 === 2 ? 5 : up % 3 ? 3 : 2])
  for (let n = 0; n < floors; n += 1) {
    const [half, base, out] = [28 - n * 3.4, foot - 9 - n * 33, 48 - n * 5.4]
    for (let up = 0; up < 20; up += 1) for (let x = -Math.round(half); x <= half; x += 1) { const post = Math.abs((x + half) % (half / 2)) < 2 || Math.abs(x) > half - 2; put(art, cx + x, base - up, post || up > 16 || up < 2 ? shade(RAMPS.red, 0.7 - x / half * 0.26) : shade(RAMPS.cream, 0.8 - x / half * 0.24)) }
    for (const at of [-0.5, 0, 0.5]) { const x = Math.round(at * half * 1.0); rect(art, cx + x - 2, base - 13, 5, 9, RAMPS.wood[1]); rect(art, cx + x - 1, base - 12, 3, 7, RAMPS.gold[3]); rect(glow, cx + x - 1, base - 12, 3, 7, ACCENTS.windowHot) }
    rect(art, cx - Math.round(half) - 4, base - 1, Math.round(half) * 2 + 9, 1, RAMPS.red[2]); for (let x = -Math.round(half) - 4; x <= half + 4; x += 4) rect(art, cx + x, base - 4, 1, 3, RAMPS.red[3]); rect(art, cx - Math.round(half) - 4, base - 5, Math.round(half) * 2 + 9, 1, RAMPS.red[4])
    for (let up = 0; up < 14; up += 1) { const reach = out * (1 - (up / 14) ** 0.62 * 0.5); for (let x = -Math.round(reach); x <= reach; x += 1) { const turned = Math.round((Math.abs(x) / out) ** 5 * 7 * (1 - up / 14)); put(art, cx + x, base - 19 - up - turned, up === 0 ? roof[1] : shade(roof, 0.66 - x / out * 0.24 - ((x + 90) % 4 === 0 ? 0.24 : 0) + (up > 11 ? 0.2 : 0))) } }
    for (const side of [-1, 1]) { rect(art, cx + side * Math.round(out), base - 24, 1, 4, RAMPS.gold[4]); put(glow, cx + side * Math.round(out), base - 21, ACCENTS.windowHot) }
  }
  const top = foot - 9 - floors * 33 - 1; rect(art, cx, top - 25, 1, 27, RAMPS.gold[3]); for (let n = 0; n < 5; n += 1) rect(art, cx - 3 + (n >> 1), top - 5 - n * 4, 7 - (n >> 1) * 2, 2, RAMPS.gold[4]); disc(art, cx, top - 26, 1.6, 2, RAMPS.gold[5])
  return finished(one, cx, foot)
}
function gateway(): Drawn {
  const art = sprite(86, 74), red = RAMPS.red
  for (const x of [16, 62]) { for (let y = 14; y < 70; y += 1) for (let i = 0; i < 7; i += 1) put(art, x + i, y, shade(red, 0.82 - i * 0.1)); rect(art, x - 1, 64, 9, 7, RAMPS.black[2]); rect(art, x - 1, 64, 9, 1, RAMPS.black[4]) }
  rect(art, 10, 24, 66, 5, red[3]); rect(art, 10, 24, 66, 1, red[4]); rect(art, 10, 28, 66, 1, red[1]); rect(art, 40, 14, 6, 11, red[3]); rect(art, 41, 15, 4, 8, RAMPS.gold[4])
  for (let x = 0; x < 82; x += 1) { const lift = Math.round(((x - 40.5) / 41) ** 4 * 6); rect(art, 2 + x, 9 - lift, 1, 5, red[x < 40 ? 4 : 3]); rect(art, 2 + x, 6 - lift + 1, 1, 3, RAMPS.black[x < 40 ? 3 : 2]) }
  outline(art, RAMPS.black[0], red[0])
  return drawn(art, 43, 70)
}
const lantern = (): Drawn => { const art = sprite(18, 30), glow = sprite(18, 30), stone = RAMPS.stone; rect(art, 5, 25, 8, 3, stone[3]); rect(art, 7, 15, 4, 10, stone[4]); rect(art, 10, 15, 1, 10, stone[2]); rect(art, 4, 13, 10, 2, stone[4]); rect(art, 5, 8, 8, 5, stone[3]); rect(art, 7, 9, 4, 3, RAMPS.gold[4]); rect(glow, 7, 9, 4, 3, ACCENTS.windowHot); rect(art, 3, 6, 12, 2, stone[4]); rect(art, 5, 4, 8, 2, stone[3]); rect(art, 8, 2, 2, 2, stone[5]); outline(art, RAMPS.black[1], stone[0]); return { ...drawn(art, 9, 27), glow } }
/** A tower that swells like a flame, rib by rib, with a porch before it. */
function flame(where: Where): Drawn {
  const one = site(190, 200, where.seed), { art } = one, foot = 190, stone = [RAMPS.rose, RAMPS.limestone, RAMPS.ochre][Math.floor(rolls(where.seed)(4) * 3)]
  for (const [step, wide] of [[0, 178], [1, 164], [2, 150]]) wall(one, 95 - wide / 2, foot - step * 6, wide, 6, stone, { long: 12, tall: 6, light: 0.78 })
  const rise = (cx: number, base: number, half: number, high: number) => {
    for (let up = 0; up < high; up += 1) { const share = up / high, reach = half * (1 - share ** 2.4 * 0.72) * (up % 9 < 2 ? 1.04 : 0.96); for (let x = -Math.round(reach); x <= reach; x += 1) { const rib = Math.abs(((x / reach + 1) * 3.5) % 1 - 0.5) > 0.36; put(art, cx + x, base - up, shade(stone, 0.76 - x / half * 0.26 - (up % 9 < 2 ? 0.22 : 0) - (rib ? 0.16 : 0) + (hash2((x + 60) >> 2, up >> 3, where.seed) - 0.5) * 0.14)) } }
    disc(art, cx, base - high - 3, half * 0.42, 4, stone[4]); disc(art, cx, base - high - 3, half * 0.42, 1.4, stone[2]); disc(art, cx, base - high - 9, 3, 3.6, RAMPS.gold[4]); rect(art, cx, base - high - 17, 1, 6, RAMPS.gold[5])
  }
  rise(42, foot - 18, 13, 62); rise(148, foot - 18, 13, 62)
  rise(95, foot - 18, 33, 142)
  wall(one, 58, foot - 18, 74, 34, stone, { long: 9, tall: 5, light: 0.72 }); for (let n = 0; n < 5; n += 1) { rect(art, 54 + n * 5, foot - 53 - n * 5, 82 - n * 10, 5, stone[n % 2 ? 3 : 4]); rect(art, 54 + n * 5, foot - 53 - n * 5, 82 - n * 10, 1, stone[5]) }
  for (const x of [62, 78, 108, 124]) { rect(art, x, foot - 48, 5, 31, stone[4]); rect(art, x + 4, foot - 48, 1, 31, stone[2]) }
  opening(one, 95, foot - 18, 8, 26, { pointed: true, frame: RAMPS.gold[4], inside: RAMPS.wood[1] }); for (let up = 0; up < 18; up += 1) rect(art, 84, foot - up, 23, 1, stone[up % 3 === 2 ? 5 : up % 3 ? 3 : 1])
  return finished(one, 95, foot)
}
/** A bell of gold on white terraces. */
function bell(where: Where): Drawn {
  const one = site(200, 206, where.seed), { art } = one, foot = 196, gold = RAMPS.gold, white = RAMPS.white
  for (const [step, wide, high] of [[0, 184, 12], [12, 156, 12], [24, 128, 12]]) { wall(one, 100 - wide / 2, foot - step, wide, high, white, { long: 16, tall: 12, light: 0.84 }); rect(art, 99 - wide / 2, foot - step - high + 1, wide + 2, 2, gold[4]) }
  for (const [x, up] of [[14, 12], [186, 12], [30, 24], [170, 24], [46, 36], [154, 36]]) { for (let k = 0; k < 24; k += 1) { const half = Math.max(0, k < 8 ? 4 : 4 * (1 - (k - 8) / 16)); rect(art, x - Math.round(half), foot - up - k, Math.round(half) * 2 + 1, 1, gold[k % 4 ? 4 : 3]) } }
  const half = 48
  for (let up = 0; up < 150; up += 1) { const share = up / 150, reach = share < 0.12 ? half : share < 0.46 ? half * (1 - ((share - 0.12) / 0.34) ** 1.7 * 0.62) : share < 0.52 ? half * 0.42 : Math.max(0.5, half * 0.34 * (1 - (share - 0.52) / 0.48) ** 1.1); for (let x = -Math.round(reach); x <= reach; x += 1) { const across = x / Math.max(1, reach); put(art, 100 + x, foot - 36 - up, shade(gold, 0.66 - across * 0.36 + (Math.abs(across + 0.4) < 0.12 ? 0.24 : 0) - (share < 0.12 ? (up % 6 === 0 ? 0.26 : 0) : share > 0.52 && up % 5 === 0 ? 0.26 : 0))) } }
  disc(art, 100, foot - 190, 3, 3, gold[5]); opening(one, 100, foot - 36, 7, 22, { pointed: true, frame: gold[5], inside: RAMPS.red[1] }); for (let up = 0; up < 36; up += 1) rect(art, 90, foot - up, 21, 1, white[up % 3 === 2 ? 5 : up % 3 ? 4 : 2])
  return finished(one, 100, foot)
}

/** Which of them stands where: whichever of these places is the nearest says. */
const HOLY = [
  ...([[35, 135], [35, 112], [26, 118], [37, 127], [17, 107], [42, 122]] as const).map(at => ['pagoda', at] as const),
  ...([[20, 78], [12, 78], [26, 84], [19, 86], [28, 77]] as const).map(at => ['flame', at] as const),
  ...([[17, 97], [15, 101], [21, 94], [28, 90], [1, 100]] as const).map(at => ['bell', at] as const),
  ...([[13.4, 103.9], [-7.6, 110]] as const).map(at => ['lotus', at] as const),
  ...([[25, 33], [29, 33]] as const).map(at => ['pylon', at] as const),
]

export function shrine(where: Where): Scene {
  const style = nearestOf(HOLY, where), far = style === 'pagoda'
  if (style === 'lotus' || style === 'pylon') return ruins(where)
  const kinds: readonly PlantKind[] = where.snowy ? ['pine'] : far ? where.warm ? ['bamboo', 'pine'] : ['blossom', 'pine', 'maple', 'blossom'] : where.trees
  return {
    wide: 17, deep: 9,
    ground: (right, back) => Math.abs(right) <= 1 && back < 5 ? 'path' : null,
    pieces: [
      { key: 'shrine', x: 0, back: 88, shade: 92, light: 70, rise: 60, draw: () => far ? pagoda(where) : style === 'bell' ? bell(where) : flame(where) },
      ...far ? [{ key: 'gate', x: 0, back: 12, shade: 50, draw: gateway }] : [],
      ...[[-34, 34, 0], [34, 34, 1], [-34, 62, 2], [34, 62, 3]].map(([x, back, nth]) => ({ key: `lantern-${nth}`, x, back, shade: 10, light: 34, rise: 18, draw: lantern })),
      ...[[-72, 22, 1], [74, 20, 2], [-110, 56, 3], [112, 54, 4], [-100, 100, 5], [104, 104, 6], [-126, 92, 7], [128, 90, 8], [-114, 20, 9], [118, 18, 10]].map(([x, back, nth]) => tree(where, nth, x, back, 0.96 + nth % 3 * 0.12, { kind: kinds[nth % kinds.length] })),
      ...[[-54, 10, 1], [56, 8, 4]].map(([x, back, nth]) => boulder(nth, x, back, RAMPS.stone)),
    ],
  }
}

export function abbey(where: Where): Scene {
  const { seed } = where, roll = rolls(seed), stone = where.warm ? RAMPS.limestone : roll(1) < 0.5 ? RAMPS.stone : RAMPS.limestone, roof = where.warm ? RAMPS.clay : RAMPS.slate
  const draw = (): Drawn => {
    const one = site(226, 178, seed), foot = 168, { art, glow } = one
    // The wing around the garden, and then the church before it.
    wall(one, 138, foot - 6, 80, 32, stone, { light: 0.6 }); gable(one, 134, foot - 38, 88, 18, roof, 0.7)
    for (let x = 150; x < 214; x += 14) opening(one, x, foot - 6, 4, 20, { frame: stone[4] })
    wall(one, 50, foot, 108, 54, stone, { light: 0.68 }); gable(one, 46, foot - 54, 116, 34, roof, 0.34)
    for (let x = 72; x < 156; x += 20) { opening(one, x, foot - 14, 4, 30, { pointed: true, frame: stone[4], inside: RAMPS.cobalt[1] }); wall(one, x + 7, foot, 6, 44, stone, { light: 0.8, long: 6 }); rect(art, x + 7, foot - 44, 6, 2, stone[5]) }
    wall(one, 18, foot, 40, 100, stone, { light: 0.74, falls: 0.32 }); for (const up of [34, 68, 99]) { rect(art, 16, foot - up, 44, 2, stone[5]); rect(art, 16, foot - up + 2, 44, 1, stone[1]) }
    for (const x of [30, 46]) opening(one, x, foot - 74, 4, 20, { pointed: true, frame: stone[5] })
    for (let up = 0; up < 46; up += 1) { const half = 23 * (1 - up / 46); for (let x = -Math.round(half); x <= half; x += 1) put(art, 38 + x, foot - 101 - up, shade(roof, 0.74 - x / 23 * 0.34 - (up % 4 === 0 ? 0.24 : 0))) }
    rect(art, 38, foot - 156, 1, 10, RAMPS.gold[4]); rect(art, 36, foot - 153, 5, 1, RAMPS.gold[4])
    disc(art, 38, foot - 53, 9, 9, stone[1]); disc(art, 38, foot - 53, 7.6, 7.6, RAMPS.cobalt[2]); for (let n = 0; n < 8; n += 1) line(art, 38, foot - 53, 38 + Math.round(Math.cos(n * Math.PI / 4) * 7), foot - 53 + Math.round(Math.sin(n * Math.PI / 4) * 7), n % 2 ? RAMPS.gold[4] : RAMPS.red[3]); disc(glow, 38, foot - 53, 7.4, 7.4, ACCENTS.windowGlow)
    opening(one, 38, foot, 7, 25, { pointed: true, frame: stone[5], inside: RAMPS.wood[2], lit: false }); rect(art, 38, foot - 20, 1, 20, RAMPS.wood[1])
    return finished(one, 113, foot)
  }
  return {
    wide: 18, deep: 9,
    pieces: [
      { key: 'abbey', x: 0, back: 52, shade: 0, light: 80, rise: 30, draw },
      ...[[-134, 22, 1], [-140, 66, 2], [138, 18, 3], [132, 70, 4], [-98, 10, 5], [104, 12, 6]].map(([x, back, nth]) => tree(where, nth, x, back, 0.9 + nth % 3 * 0.1, nth % 2 && !where.snowy ? { kind: 'cypress' } : {})),
      ...[[-60, 24], [10, 20], [40, 22], [70, 20]].map(([x, back], nth) => tree(where, 40 + nth, x, back, 1, { kind: where.snowy ? 'bush' : nth % 2 ? 'flowers' : 'bush' })),
      ...[[-24, 10, 1], [84, 6, 4]].map(([x, back, nth]) => boulder(nth, x, back, stone)),
    ],
  }
}

/** Built of earth, with beams in it for whoever has to climb up and mend it after the rain. */
function earth(where: Where): Drawn {
  const one = site(236, 160, where.seed), { art } = one, foot = 150, mud = [RAMPS.limestone[0], RAMPS.shingle[2], RAMPS.ochre[1], RAMPS.limestone[2], RAMPS.limestone[3], RAMPS.limestone[4]] as const
  wall(one, 14, foot, 208, 66, mud, { long: 40, tall: 33, light: 0.72, falls: 0.26 })
  for (let x = 14; x < 222; x += 13) { for (let up = 0; up < 78; up += 1) { const half = up < 66 ? 2.4 : 2.4 * (1 - (up - 66) / 12); rect(art, x - Math.round(half) + 5, foot - up, Math.round(half * 2) + 1, 1, shade(mud, 0.86 - x / 222 * 0.26)) } }
  for (const [cx, high] of [[52, 104], [118, 124], [184, 104]]) {
    for (let up = 0; up < high; up += 1) { const half = 17 - up / high * 4; for (let x = -Math.round(half); x <= half; x += 1) put(art, cx + x, foot - up, shade(mud, 0.82 - (x + half) / (half * 2) * 0.4 - (Math.abs(x) === Math.round(half * 0.4) ? 0.14 : 0))) }
    for (let up = 0; up < 17; up += 1) { const half = 13 * (1 - up / 17) ** 0.8; rect(art, cx - Math.round(half), foot - high - up, Math.round(half * 2) + 1, 1, shade(mud, 0.8 - up * 0.01)) }
    rect(art, cx, foot - high - 21, 1, 5, RAMPS.gold[4]); disc(art, cx, foot - high - 22, 2, 2.4, RAMPS.cream[5])
    for (let up = 26; up < high - 4; up += 16) for (const x of [-11, -5, 1, 7]) { rect(art, cx + x, foot - up, 4, 2, RAMPS.wood[2]); rect(art, cx + x, foot - up, 4, 1, RAMPS.wood[4]) }
    opening(one, cx, foot, 6, 24, { frame: mud[5], inside: RAMPS.wood[1] })
  }
  for (let up = 30; up < 60; up += 16) for (let x = 78; x < 214; x += 13) if (Math.abs(x - 118) > 19 && Math.abs(x - 184) > 19) { rect(art, x, foot - up, 4, 2, RAMPS.wood[2]); rect(art, x, foot - up, 4, 1, RAMPS.wood[4]) }
  return finished(one, 118, foot)
}
/** In the dry land south of the great desert they are of earth. */
const EARTH = [['earth', [14, -4]], ['tile', [20, -12]], ['tile', [36, 10]], ['tile', [30, 32]]] as const

export function mosque(where: Where): Scene {
  const { seed } = where, roll = rolls(seed), stone = dry(where) ? RAMPS.limestone : RAMPS.white, tile = [RAMPS.teal, RAMPS.cobalt, RAMPS.mint][Math.floor(roll(1) * 3)]
  const draw = (): Drawn => {
    const one = site(244, 196, seed), foot = 186, { art, glow } = one, mid = 122
    const minaret = (cx: number) => {
      tower(one, cx, foot, 8, 62, stone); tower(one, cx, foot - 62, 6, 56, stone); tower(one, cx, foot - 118, 4, 24, stone)
      for (const [up, half] of [[60, 11], [116, 9]]) { rect(art, cx - half, foot - up - 2, half * 2 + 1, 3, stone[5]); rect(art, cx - half, foot - up + 1, half * 2 + 1, 1, stone[1]); for (let x = -half; x <= half; x += 3) rect(art, cx + x, foot - up - 6, 1, 4, stone[4]); rect(art, cx - half, foot - up - 7, half * 2 + 1, 1, stone[4]) }
      for (let k = 0; k < 2; k += 1) rect(art, cx - 6, foot - 84 - k * 14, 13, 3, tile[3 + k])
      dome(one, cx, foot - 141, 6, 11, tile, 0.7); rect(art, cx, foot - 157, 1, 6, RAMPS.gold[4]); put(art, cx - 1, foot - 157, RAMPS.gold[4]); opening(one, cx, foot - 122, 1, 10, {}); opening(one, cx, foot - 66, 1, 12, {})
    }
    for (const cx of [70, 174]) dome(one, cx, foot - 58, 21, 26, tile, 0.4, 7)
    wall(one, 32, foot, 180, 52, stone, { light: 0.78, long: 9, tall: 5 }); wall(one, 28, foot - 52, 188, 6, stone, { light: 0.9, long: 14, tall: 6 }); for (let x = 30; x < 214; x += 6) { rect(art, x, foot - 61, 3, 4, stone[4]); put(art, x + 1, foot - 62, stone[5]) }
    for (const x of [46, 66, 178, 198]) { opening(one, x, foot, 7, 38, { pointed: true, frame: tile[3], inside: RAMPS.black[2] }) }
    wall(one, 82, foot - 56, 80, 26, stone, { light: 0.76 }); rect(art, 80, foot - 84, 84, 3, stone[5]); for (let x = 88; x < 160; x += 10) opening(one, x, foot - 62, 2, 14, { frame: tile[2] })
    dome(one, mid, foot - 84, 40, 50, tile, 0.42, 11); rect(art, mid, foot - 146, 1, 13, RAMPS.gold[4]); disc(art, mid, foot - 141, 2, 2, RAMPS.gold[5]); disc(art, mid, foot - 147, 2.4, 2.4, RAMPS.gold[4]); disc(art, mid + 1, foot - 148, 1.7, 1.7, 0)
    // Its great gate, all in tiles.
    wall(one, 98, foot, 48, 76, stone, { light: 0.9, long: 10, tall: 6 })
    for (let up = 4; up < 72; up += 1) for (let x = 3; x < 45; x += 1) if (x < 7 || x > 40 || up > 66) put(art, 98 + x, foot - up, tile[(x + up) % 4 === 0 ? 5 : (x - up + 99) % 4 === 0 ? 2 : 3])
    opening(one, mid, foot, 14, 58, { pointed: true, frame: RAMPS.gold[3], inside: tile[1] }); opening(one, mid, foot, 7, 26, { pointed: true, frame: RAMPS.gold[4], inside: RAMPS.wood[1], lit: false })
    for (const [x, y] of [[-6, 36], [0, 42], [6, 36], [-3, 33], [3, 33]]) put(art, mid + x, foot - y, RAMPS.gold[4])
    minaret(16); minaret(228)
    glow.data.forEach((tone, n) => { if (tone && Math.abs(n % 244 - mid) < 15 && foot - Math.floor(n / 244) < 30) glow.data[n] = RAMPS.gold[3] })
    return finished(one, mid, foot)
  }
  return {
    wide: 18, deep: 9,
    ground: (right, back) => Math.abs(right) <= 6 && back >= 1 && back < 4 ? 'plaza' : Math.abs(right) <= 1 && back < 1 ? 'path' : null,
    pieces: [
      { key: 'mosque', x: 0, back: 62, shade: 0, light: 86, rise: 40, draw: nearestOf(EARTH, where) === 'earth' ? () => earth(where) : draw },
      ...[[-86, 20, 1], [86, 20, 2], [-138, 30, 3], [138, 30, 4], [-142, 84, 5], [142, 84, 6], [-60, 14, 7], [60, 14, 8]].map(([x, back, nth]) => tree(where, nth, x, back, nth > 6 ? 0.7 : 0.94, { kind: dry(where) || where.warm ? nth > 6 ? 'bush' : 'palm' : nth > 6 ? 'bush' : 'cypress' })),
    ],
  }
}

