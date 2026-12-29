import { hash2, noise2 } from '../../../../domain/world/noise'
import { foliage, plant, type Lobe } from '../flora'
import { RAMPS, type Ramp } from '../palette'
import { at, disc, line, outline, put, rect, shade, sprite, stamp } from '../pixels'
import { heap, type Drawn } from './heap'
import { grassOf } from './hills'
import { boulder, drawn, rolls, tree, type Piece, type Scene, type Where } from './scene'

/** Old woods, and the trees of the savanna. */

/** What lies on the ground in a wood where nobody tidies up. */
function log(moss: Ramp): Drawn {
  const art = sprite(58, 24)
  for (let y = 0; y < 13; y += 1) for (let x = 0; x < 44; x += 1) put(art, 5 + x, 7 + y, y < 4 + noise2(x / 4, 1, 7) * 4 - 2 ? shade(moss, 0.72 - y * 0.06 + (noise2(x / 2, y, 3) - 0.5) * 0.4) : shade(RAMPS.wood, 0.62 - y * 0.045 + (hash2(x >> 2, y, 5) - 0.5) * 0.24))
  disc(art, 49, 13, 5, 6.6, RAMPS.wood[4]); disc(art, 49, 13, 3.4, 4.6, RAMPS.wood[5]); disc(art, 49, 13, 1.8, 2.6, RAMPS.wood[4]); put(art, 49, 13, RAMPS.wood[2])
  for (const [x, y] of [[14, 6], [19, 5], [33, 6]]) { rect(art, x, y, 2, 3, RAMPS.cream[4]); rect(art, x - 2, y - 2, 6, 2, RAMPS.red[3]); put(art, x - 1, y - 2, RAMPS.cream[5]); put(art, x + 2, y - 1, RAMPS.cream[5]) }
  outline(art, RAMPS.black[1], RAMPS.wood[0])
  return drawn(art, 28, 20)
}
function fern(seed: number): Drawn {
  const art = sprite(26, 18)
  for (let n = 0; n < 7; n += 1) { const turn = Math.PI * (0.08 + n * 0.14), long = 9 + hash2(n, seed) * 3; for (let k = 0; k <= long; k += 1) { const x = Math.round(13 - Math.cos(turn) * k), y = Math.round(16 - Math.sin(turn) * k * 1.1 + (k / long) ** 2 * 5); put(art, x, y, RAMPS.leaf[4]); if (k > 1 && k < long - 1) { put(art, x, y - 1, RAMPS.leaf[3]); put(art, x, y + 1, RAMPS.leaf[2]) } } }
  return drawn(art, 13, 16)
}
function mushrooms(seed: number): Drawn {
  const art = sprite(20, 16)
  for (const [x, y, r] of [[6, 8, 4], [13, 6, 3], [15, 11, 2.4]]) { rect(art, x - 1, y, 2, 14 - y, RAMPS.cream[4]); for (let j = 0; j < r; j += 1) for (let i = -Math.round(r); i <= r; i += 1) if (Math.abs(i) <= r * Math.sqrt(1 - ((r - 1 - j) / r) ** 2)) put(art, x + i, y - Math.round(r) + j + 1, shade(seed % 2 ? RAMPS.red : RAMPS.orange, 0.8 - i / r * 0.3)); put(art, x - 1, y - 1, RAMPS.cream[5]) }
  outline(art, RAMPS.black[1], RAMPS.wood[0])
  return drawn(art, 10, 14)
}

/** A tree that has stood there for longer than anybody remembers, with roots that a child could hide between. */
function giant(where: Where): Drawn {
  const { seed, warm, snowy } = where, art = sprite(196, 214), crown = sprite(196, 214), cx = 98, roll = rolls(seed + 5), bark = warm ? RAMPS.shingle : RAMPS.wood, moss = snowy ? RAMPS.snow : RAMPS.leaf
  for (let y = 84; y < 208; y += 1) {
    const down = (y - 84) / 124, half = 15 + (1 - Math.min(1, down * 2.4)) * 7 + Math.max(0, down - 0.62) ** 2 * 190
    for (let x = -Math.ceil(half); x <= half; x += 1) {
      // Far down it stands on roots, with the dark between them.
      const gap = [[-19, 9, 20], [2, 7, 15], [17, 9, 22]].some(([at, wide, high]) => { const t = (x - at) / wide, up = 208 - y; return Math.abs(t) < 1 && up < high * Math.sqrt(1 - t * t) + (noise2(x / 2, at, seed) - 0.5) * 4 })
      if (gap) { put(art, cx + x, y, y > 204 ? RAMPS.wood[1] : RAMPS.black[1]); continue }
      const ridge = noise2((x + Math.sin(y / 17) * 3) / 2.6, y / 21, seed) - 0.5
      put(art, cx + x, y, x < -half * 0.1 && noise2(x / 5, y / 9, seed + 2) > 0.6 ? shade(moss, 0.62 + ridge * 0.6) : shade(bark, 0.6 - x / half * 0.34 + ridge * 0.7 - (y < 112 ? 0.3 : 0)))
    }
  }
  for (const [dx, y, tall] of [[3, 158, 13]]) { disc(art, cx + dx, y, 5.4, tall * 0.62, RAMPS.black[0]); disc(art, cx + dx + 1, y + 1, 3.6, tall * 0.5, RAMPS.black[1]) }
  outline(art, bark[0], bark[1])
  const lobes: Lobe[] = [{ x: cx, y: 64, r: 34, z: 8 }]
  for (let n = 0; n < 17; n += 1) { const turn = n / 17 * Math.PI * 2 + roll(n) * 0.4, far = n % 2 ? 0.74 : 1; lobes.push({ x: cx + Math.cos(turn) * 62 * far, y: 62 + Math.sin(turn) * 34 * far, r: 18 + roll(n + 20) * 11, z: Math.sin(turn) * 9 + roll(n + 40) * 6 }) }
  foliage(crown, lobes, warm ? RAMPS.lush : where.land === 'taiga' ? RAMPS.pine : RAMPS.oak, seed, 130)
  outline(crown, RAMPS.oak[0], RAMPS.oak[1])
  if (snowy) for (let x = 0; x < 196; x += 1) { let deep = 0; for (let y = 0; y < 120; y += 1) { if (!at(crown, x, y)) { deep = 0; continue } deep += 1; if (deep < 5 + noise2(x / 4, y / 9, seed) * 6) put(crown, x, y, RAMPS.snow[deep < 4 ? 5 : 4]) } }
  stamp(art, crown, 0, 0)
  // Vines hang down from it, and they move with it.
  if (!snowy) for (const [x, y, long] of [[52, 96, 34], [61, 100, 22], [128, 98, 40], [140, 94, 26], [84, 102, 18]]) for (let k = 0; k < long; k += 1) { put(art, x + Math.round(Math.sin(k / 7) * 1.4), y + k, RAMPS.leaf[k % 4 ? 2 : 4]); if (k % 5 === 2) put(art, x + 1 + Math.round(Math.sin(k / 7) * 1.4), y + k, RAMPS.leaf[3]) }
  return drawn(art, cx, 203)
}

export function forest(where: Where): Scene {
  const { seed } = where, roll = rolls(seed), conifers = where.land === 'taiga' || where.land === 'rock' || where.land === 'tundra' || where.snowy
  // Row behind row, the ones farther back larger, so that it goes on into the dark.
  const rows = [[150, 5, 1.3], [118, 6, 1.24], [86, 6, 1.16], [52, 6, 1.06], [22, 4, 0.96]] as const
  let nth = 0
  const pieces: Piece[] = rows.flatMap(([back, count, size]) => Array.from({ length: count }, (_, n) => {
    nth += 1
    const x = Math.round((n - (count - 1) / 2) * 300 / (count - 1) + (roll(nth) - 0.5) * 22 + (back % 4 ? 12 : -8))
    return tree(where, nth, x, back + Math.round((roll(nth + 50) - 0.5) * 12), size * (0.94 + roll(nth + 90) * 0.16))
  })).filter(({ x, back }) => back > 70 ? true : Math.abs(x) > (back > 40 ? 78 : 104))
  const more = (n: number, x: number, back: number, draw: () => Drawn): Piece => ({ key: `under-${n}`, x, back, draw })
  return {
    wide: 20, deep: 10,
    pieces: [
      ...pieces,
      { key: 'giant', x: -4, back: 52, sway: 0, shade: 120, draw: () => conifers ? drawn(plant('pine', seed + 119, 3, where.snowy)) : giant(where) },
      { key: 'log', x: 66, back: 20, shade: 40, draw: () => log(where.snowy ? RAMPS.snow : RAMPS.leaf) },
      ...where.snowy ? [] : [[-82, 18, 1], [-64, 8, 2], [-104, 10, 3], [96, 14, 4], [34, 28, 5], [-40, 30, 6], [116, 30, 7], [52, 8, 8]].map(([x, back, n]) => more(n, x, back, () => fern(seed + n))),
      ...where.snowy ? [] : [[-52, 14, 11], [84, 6, 12], [20, 22, 13]].map(([x, back, n]) => more(n, x, back, () => mushrooms(seed + n))),
      ...[[-96, 24, 1], [42, 14, 4]].map(([x, back, n]) => boulder(n, x, back, RAMPS.stone)),
    ],
  }
}

/** Pictures in the order in which they are shown, each of them drawn once. */
const taking = (order: readonly number[], draw: (frame: number) => Drawn): Drawn[] => { const made = [draw(0), draw(1)]; return order.map(nth => made[nth]) }

/** The tree that stands for all of the savanna: a crown as flat as a table, on limbs that spread like fingers. */
function umbrella(seed: number, size: number): Drawn {
  const wide = Math.round(132 * size), high = Math.round(104 * size), art = sprite(wide + 8, high + 6), crown = sprite(wide + 8, high + 6), cx = art.width >> 1, foot = high + 2, roll = rolls(seed)
  const limb = (x1: number, y1: number, x2: number, y2: number, thick: number) => { for (let w = 0; w < thick; w += 1) line(art, x1 + w - (thick >> 1), y1, x2 + Math.round((w - (thick >> 1)) * 0.6), y2, shade(RAMPS.wood, 0.72 - w / thick * 0.6)) }
  const fork = foot - Math.round(high * 0.42), top = Math.round(high * 0.34)
  limb(cx - 2, foot, cx, fork, Math.max(3, Math.round(7 * size)))
  for (const [out, lift, thick] of [[-0.4, 0, 4], [-0.17, -3, 3], [0.12, -4, 3], [0.38, 1, 4], [0.24, 0, 3], [-0.29, 1, 3]]) limb(cx, fork + 2, cx + Math.round(out * wide), top + lift + 5, Math.max(2, Math.round(thick * size)))
  outline(art, RAMPS.wood[0], RAMPS.wood[1])
  const lobes: Lobe[] = Array.from({ length: 15 }, (_, n) => { const out = (n - 7) / 7, layer = n % 3; return { x: cx + out * (wide * 0.44) + (roll(n) - 0.5) * 6, y: top - (1 - out * out) * high * 0.1 - layer * 4 * size + 4, r: (8 + roll(n + 20) * 4 + (1 - Math.abs(out)) * 3.4) * size, z: layer * 3 + roll(n + 40) * 2 } })
  foliage(crown, lobes, RAMPS.olive, seed, high * 0.5)
  outline(crown, RAMPS.olive[0], RAMPS.olive[1])
  stamp(art, crown, 0, 0)
  return drawn(art, cx, foot)
}

/** A house of earth that termites have built. */
const mound = (seed: number): Drawn => heap({ half: 16, deep: 18, edge: RAMPS.clay[0], step: 1, fades: 3, high: (x, back) => { const r = Math.hypot(x / 13, (back - 8) / 8); return r >= 1 ? 0 : 38 * (1 - r) ** 0.7 * (0.6 + noise2(x / 3.4, 1, seed) * 0.6) }, tone: ({ x, up, light }) => shade(RAMPS.clay, light * 0.94 + (noise2(x / 2, up / 3, seed) - 0.5) * 0.4) })

function giraffe(frame: number): Drawn {
  const art = sprite(44, 66), coat = RAMPS.ochre, spot = RAMPS.wood[3], dip = frame % 2
  for (const [x, long] of [[13, 25], [18, 24], [27, 24], [31, 25]]) { rect(art, x, 38, 3, long, coat[x % 2 ? 4 : 3]); rect(art, x, 60, 3, 3, RAMPS.wood[1]); for (let y = 40; y < 52; y += 5) put(art, x + 1, y, spot) }
  disc(art, 22, 34, 12, 7, coat[4]); disc(art, 23, 37, 10, 4, coat[3])
  for (let k = 0; k < 28; k += 1) { const x = 30 + Math.round(k * 0.2), y = 32 - k; rect(art, x, y, 6 - (k > 12 ? 1 : 0) - (k > 22 ? 1 : 0), 1, coat[4]); put(art, x, y, RAMPS.wood[2]) }
  rect(art, 35, 3 + dip, 7, 5, coat[4]); rect(art, 40, 5 + dip, 3, 3, coat[3]); put(art, 38, 4 + dip, RAMPS.black[0]); rect(art, 36, 0 + dip, 1, 3, RAMPS.wood[2]); rect(art, 38, 0 + dip, 1, 3, RAMPS.wood[2]); put(art, 34, 3 + dip, coat[3])
  for (const [x, y] of [[13, 31], [17, 29], [21, 32], [26, 30], [16, 35], [24, 36], [29, 34], [32, 27], [33, 21], [34, 15], [33, 24], [35, 10]]) rect(art, x, y, 3, 2, spot)
  line(art, 10, 32, 7, 44, RAMPS.wood[2]); rect(art, 6, 44, 2, 3, RAMPS.wood[1])
  outline(art, RAMPS.black[1], RAMPS.wood[0])
  return drawn(art, 23, 63)
}
function elephant(frame: number): Drawn {
  const art = sprite(62, 44), skin = RAMPS.grey, flap = frame % 2
  for (const [x, tone] of [[14, 2], [36, 2], [19, 3], [30, 3]]) { rect(art, x, 26, 7, 15, skin[tone]); rect(art, x, 39, 7, 2, skin[1]) }
  disc(art, 25, 19, 18, 12, skin[3]); disc(art, 23, 15, 14, 8, skin[4]); disc(art, 45, 15, 9, 9, skin[3]); disc(art, 44, 13, 7, 6, skin[4])
  disc(art, 39 - flap, 16, 5, 8, skin[2]); disc(art, 38 - flap, 15, 4, 6, skin[3])
  for (let k = 0; k < 20; k += 1) rect(art, 51 + Math.round(Math.sin(k / 6) * 2), 17 + k, 4 - (k > 12 ? 1 : 0), 1, skin[k % 4 ? 3 : 2])
  line(art, 49, 21, 55, 24, RAMPS.cream[5]); put(art, 48, 13, RAMPS.black[0]); line(art, 7, 18, 5, 29, skin[2]); put(art, 5, 30, RAMPS.black[2])
  outline(art, RAMPS.black[1], skin[0])
  return drawn(art, 30, 41)
}

export function acacia(where: Where): Scene {
  const { seed } = where, roll = rolls(seed), side = roll(1) < 0.5 ? -1 : 1, pool = side * 4
  const stands = (nth: number, x: number, back: number, size: number): Piece => ({ key: `acacia-${nth}`, x: side * x, back, sway: 0.7, shade: Math.round(70 * size), draw: () => umbrella(seed + nth * 13, size) })
  const grass = grassOf(where)
  return {
    wide: 20, deep: 10,
    ground: (right, back) => { const d = Math.hypot((right - pool) / 5.2, (back - 3.4) / 2.3) + (noise2(right / 3, back / 3, seed) - 0.5) * 0.3; return d < 0.8 ? 'water' : d < 1.12 ? 'sand' : null },
    pieces: [
      stands(1, -72, 64, 1.5), stands(2, 92, 122, 1.12), stands(3, -8, 142, 0.86), stands(4, 148, 58, 0.8), stands(5, -146, 128, 0.7),
      { key: 'giraffe', x: side * -22, back: 74, shade: 26, draw: () => taking([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0], giraffe) },
      { key: 'elephant', x: side * 118, back: 34, shade: 38, draw: () => taking([0, 0, 0, 0, 0, 1, 1, 0, 0, 0, 1, 1], elephant) },
      ...[[-128, 24, 1], [38, 104, 2]].map(([x, back, nth]) => ({ key: `mound-${nth}`, x: side * x, back, shade: 20, draw: () => mound(seed + nth) })),
      ...[[-100, 12], [-36, 18], [130, 12], [-150, 50], [14, 12], [54, 128], [-60, 118]].map(([x, back], nth) => tuft(nth, side * x, back, grass, seed)),
      ...[[-112, 18, 2], [100, 6, 4]].map(([x, back, nth]) => boulder(nth, side * x, back, RAMPS.shingle)),
    ],
  }
}
/** High grass, gone dry. */
const tuft = (nth: number, x: number, back: number, ramp: Ramp, seed: number): Piece => ({ key: `tuft-${nth}`, x, back, sway: 1, draw: () => { const art = sprite(24, 22); for (let n = 0; n < 16; n += 1) { const at = 4 + n, high = 8 + Math.round(hash2(n, nth, seed) * 11), bend = Math.round((hash2(n, nth, seed + 1) - 0.5) * 7); line(art, at, 20, at + bend, 20 - high, ramp[2 + n % 3]); if (n % 3 === 0) put(art, at + bend, 19 - high, RAMPS.gold[4]) } return drawn(art, 12, 20) } })
