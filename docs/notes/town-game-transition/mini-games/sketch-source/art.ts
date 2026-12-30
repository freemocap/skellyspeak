// The drawings that the game does not have yet, made with its own brushes and its own colors.
import { hash2, noise2 } from '../../../../../ui/src/domain/world/noise'
import { building } from '../../../../../ui/src/features/world/art/buildings'
import { crop, fence, lamp, noticeBoard, bench } from '../../../../../ui/src/features/world/art/furniture'
import { LETTERS } from '../../../../../ui/src/features/world/art/letters'
import { ACCENTS, RAMPS, color, mix, type Color, type Ramp } from '../../../../../ui/src/features/world/art/palette'
import { at, disc, fromRows, glaze, line, outline, put, rect, shade, sprite, stamp, type Sprite } from '../../../../../ui/src/features/world/art/pixels'
import { portrait } from '../../../../../ui/src/features/world/art/portraits'
import { bloom, leaf, thicket } from '../../../../../ui/src/features/world/art/thorns'

export const finish = (art: Sprite): Sprite => { outline(art, RAMPS.black[0], RAMPS.shingle[0]); return art }
export const PLATES: readonly Ramp[] = [RAMPS.red, RAMPS.gold, RAMPS.teal, RAMPS.violet, RAMPS.leaf, RAMPS.orange, RAMPS.cobalt, RAMPS.pink, RAMPS.mint, RAMPS.rose]

// --- The gym ---

/** The wall and the floor, with the people whose lines are lifted there in frames on the wall. */
export function gymRoom(w: number, h: number, looks: readonly unknown[]): Sprite {
  const art = sprite(w, h), floor = Math.round(h * 0.8), rail = Math.round(h * 0.5)
  for (let y = 0; y < floor; y += 1) for (let x = 0; x < w; x += 1) {
    if (y < rail) { const n = noise2(x / 11, y / 11, 4); put(art, x, y, n > 0.66 ? RAMPS.mint[3] : n < 0.3 ? RAMPS.mint[5] : RAMPS.mint[4]) }
    else put(art, x, y, x % 13 === 12 ? RAMPS.wood[2] : shade(RAMPS.wood, 0.5 + hash2(Math.floor(x / 13), 9) * 0.16 + (x % 13 === 0 ? 0.12 : 0) - (y - rail) / h * 0.3))
  }
  rect(art, 0, rail - 3, w, 4, RAMPS.red[3]); rect(art, 0, rail - 3, w, 1, RAMPS.red[4]); rect(art, 0, rail + 1, w, 1, RAMPS.red[1])
  for (let y = floor; y < h; y += 1) for (let x = 0; x < w; x += 1) {
    const [cx, cy] = [Math.floor(x / 16), Math.floor((y - floor) / 9)]
    put(art, x, y, x % 16 === 15 || (y - floor) % 9 === 8 ? RAMPS.slate[1] : shade(RAMPS.slate, 0.4 + ((cx + cy) % 2) * 0.12 + (noise2(x / 3, y / 3, 6) - 0.5) * 0.1))
  }
  rect(art, 0, floor - 4, w, 4, RAMPS.wood[2]); rect(art, 0, floor - 4, w, 1, RAMPS.wood[5]); rect(art, 0, floor, w, 1, RAMPS.black[0])
  for (let y = 0; y < 8; y += 1) for (let x = 0; x < w; x += 1) { glaze(art, x, y, color('1b1230', 80 - y * 10)); glaze(art, x, floor + y, color('1b1230', 70 - y * 9)) }
  // As many of them as fit on both sides of whoever lifts.
  const room = Math.floor((w / 2 - 118) / 50)
  looks.slice(0, Math.max(0, room * 2)).forEach((look, nth) => {
    const side = nth % 2 ? 1 : -1, x = Math.round(w / 2 + side * (140 + Math.floor(nth / 2) * 50)) - 20
    frame(art, x, Math.round(rail / 2) - 24, look, nth)
  })
  return art
}
function frame(art: Sprite, x: number, y: number, look: unknown, seed: number): void {
  const whole = portrait(look as never, { mouth: 'closed', blink: false }, seed + 3), small = sprite(34, 34)
  // Head and hat only, one pixel for one: a face does not get smaller, it is cut out.
  for (let b = 0; b < 34; b += 1) for (let a = 0; a < 34; a += 1) put(small, a, b, at(whole, a + 15, b + 9))
  rect(art, x + 2, y + 3, 40, 42, color('1b1230', 60)); rect(art, x, y, 40, 40, RAMPS.gold[1]); rect(art, x + 1, y + 1, 38, 38, RAMPS.gold[3]); rect(art, x + 1, y + 1, 38, 1, RAMPS.gold[5]); rect(art, x + 2, y + 2, 36, 36, RAMPS.gold[2])
  stamp(art, small, x + 3, y + 3)
}
/** A rack of dumbbells, from light to heavy. */
export function rack(): Sprite {
  const art = sprite(74, 50)
  for (const x of [3, 66]) { rect(art, x, 4, 5, 44, RAMPS.grey[2]); rect(art, x, 4, 1, 44, RAMPS.grey[4]); rect(art, x + 4, 4, 1, 44, RAMPS.grey[0]) }
  for (const [row, y] of [[0, 18], [1, 38]] as const) {
    rect(art, 3, y, 68, 4, RAMPS.grey[3]); rect(art, 3, y, 68, 1, RAMPS.grey[5]); rect(art, 3, y + 3, 68, 1, RAMPS.grey[1])
    for (let n = 0; n < 3; n += 1) {
      const r = 3.4 + (row * 3 + n) * 0.55, x = 16 + n * 21, paint = PLATES[[4, 2, 6, 3, 5, 0][row * 3 + n]]
      rect(art, x - 5, y - Math.round(r) - 1, 11, 3, RAMPS.silver[3]); rect(art, x - 5, y - Math.round(r) - 1, 11, 1, RAMPS.silver[5])
      for (const side of [-6, 6]) { disc(art, x + side, y - r - 0.2, 2.6 + row * 0.5, r, paint[2]); disc(art, x + side - 0.6, y - r - 0.8, 1.6 + row * 0.4, r - 1.2, paint[3]); put(art, x + side - 1, y - Math.round(r) - 2, paint[5]) }
    }
  }
  return finish(art)
}
/** What a lift is judged with: three lamps on one beam. */
export function lamps(lit: number): Sprite {
  const art = sprite(66, 24)
  rect(art, 2, 3, 62, 18, RAMPS.black[2]); rect(art, 2, 3, 62, 1, RAMPS.black[4]); rect(art, 2, 20, 62, 1, RAMPS.black[0])
  for (let n = 0; n < 3; n += 1) {
    const x = 13 + n * 20, on = n < lit
    disc(art, x, 12, 7.4, 7.4, RAMPS.black[0]); disc(art, x, 12, 6, 6, on ? RAMPS.gold[5] : RAMPS.red[0]); disc(art, x - 1, 11, 4, 4, on ? ACCENTS.white : RAMPS.red[1])
    if (!on) put(art, x - 3, 9, RAMPS.red[2])
  }
  return finish(art)
}
/** The bag, bent as far as it swings: each row of it is moved, and nothing is turned. */
export function bag(): Sprite {
  const art = sprite(40, 92)
  for (let y = 0; y < 88; y += 1) for (let x = -16; x < 16; x += 1) {
    const round = y < 8 ? Math.sqrt(1 - ((8 - y) / 8) ** 2) : y > 78 ? Math.sqrt(Math.max(0, 1 - ((y - 78) / 10) ** 2)) : 1
    if (Math.abs(x + 0.5) > 15.5 * Math.max(0.55, round)) continue
    const band = (y > 14 && y < 19) || (y > 66 && y < 71)
    put(art, 20 + x, 2 + y, shade(band ? RAMPS.cream : RAMPS.red, 0.72 - (x / 16) * 0.42 + (x > 9 ? -0.1 : 0)))
  }
  const skull = ['..#######..', '.#########.', '###########', '##..###..##', '##..###..##', '#####.#####', '.####.####.', '..#######..', '..#.#.#.#..']
  skull.forEach((row, y) => [...row].forEach((dot, x) => { if (dot === '#') put(art, 15 + x, 36 + y, RAMPS.cream[5]) }))
  return finish(art)
}

// --- The garden ---

export function meadow(w: number, h: number, beds: readonly { x: number; y: number }[]): Sprite {
  const art = sprite(w, h)
  for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) {
    const n = noise2(x / 34, y / 24, 5) + (((x + y) & 1) - 0.5) * 0.05
    put(art, x, y, RAMPS.lush[n > 0.62 ? 4 : n > 0.36 ? 3 : 2])
    if (hash2(x, y, 3) > 0.988) { put(art, x, y, RAMPS.lush[1]); put(art, x + 1, y - 1, RAMPS.lush[5]) }
  }
  // The way each beetle takes is worn a little.
  for (const bed of beds) for (let y = 30; y < bed.y - 6; y += 1) for (let x = -9; x < 10; x += 1) if (noise2((bed.x + x) / 5, y / 6, 8) > 0.34 + Math.abs(x) * 0.055) put(art, bed.x + x, y, RAMPS.dirt[(x + y) % 5 ? 4 : 5])
  for (const bed of beds) for (let y = -9; y < 9; y += 1) for (let x = -21; x < 22; x += 1) {
    if ((x / 21.5) ** 4 + (y / 9) ** 4 > 1) continue
    put(art, bed.x + x, bed.y + y, (y + 9) % 5 === 4 ? RAMPS.dirt[0] : shade(RAMPS.dirt, 0.34 + ((y + 9) % 5 === 0 ? 0.18 : 0) + (noise2((bed.x + x) / 2, y, 2) - 0.5) * 0.2))
  }
  return art
}
export const hedge = (variant: number) => thicket(variant % 3 ? 'high' : 'low', variant)
const PETALS = [RAMPS.pink, RAMPS.gold, RAMPS.red, RAMPS.violet, RAMPS.sky, RAMPS.orange]
/** A word that grows: a seed, a sprout, leaves, a bud, a flower. */
export function plantAt(stage: number, kind: number): { art: Sprite; x: number; y: number } {
  const art = sprite(34, 48), cx = 17, base = 45, petals = PETALS[kind % PETALS.length], tall = [0, 9, 18, 27, 32][stage]
  if (stage === 0) { disc(art, cx, base - 1, 5, 2.4, RAMPS.dirt[1]); disc(art, cx - 1, base - 2, 3.4, 1.4, RAMPS.dirt[3]); rect(art, cx - 1, base - 5, 2, 3, RAMPS.cream[4]); return { art: finish(art), x: cx, y: base } }
  for (let y = 0; y < tall; y += 1) { const x = cx + Math.round(Math.sin(y / 7 + kind) * 1.4); put(art, x, base - y, RAMPS.leaf[3]); put(art, x + 1, base - y, RAMPS.leaf[1]) }
  const top = { x: cx + Math.round(Math.sin(tall / 7 + kind) * 1.4), y: base - tall }
  if (stage === 1) { leaf(art, cx, base - 7, 1, RAMPS.leaf); leaf(art, cx, base - 9, -1, RAMPS.leaf) }
  for (let n = 1; stage > 1 && n <= stage; n += 1) { leaf(art, cx + 1, base - n * 7 + 2, n % 2 ? 1 : -1, RAMPS.leaf); leaf(art, cx, base - n * 7 + 4, n % 2 ? -1 : 1, RAMPS.leaf) }
  if (stage === 3) { disc(art, top.x, top.y, 3, 4, petals[1]); disc(art, top.x - 0.5, top.y - 0.5, 2, 3, petals[3]) }
  outline(art, RAMPS.black[0], RAMPS.shingle[0])
  if (stage === 4) for (const [dx, dy, large] of [[-7, 5, false], [7, 7, false], [0, 0, true]] as const) bloom(art, top.x + dx, top.y + dy, petals, large)
  return { art, x: cx, y: base }
}
const INKS = ['f6e6bd', 'e9c96a', '9fdcc6', 'a9cdf0', 'eeb0c6'].map(tone => color(tone))
/** A Babel beetle, seen from above on its way down. What nobody understood sticks to its back. */
export function beetle(kind: number, step: number): Sprite {
  const art = sprite(30, 34), dark = RAMPS.bramble
  for (const side of [-1, 1]) for (let n = 0; n < 3; n += 1) {
    const lift = (n + step + (side > 0 ? 1 : 0)) % 2 ? 2 : 0, y = 12 + n * 6
    line(art, 15 + side * 8, y, 15 + side * 12, y - 1 + lift, dark[1]); line(art, 15 + side * 12, y - 1 + lift, 15 + side * 13, y + 3 + lift, dark[2])
  }
  disc(art, 15, 15, 9.4, 11, dark[2]); disc(art, 14.4, 14.2, 8.4, 9.8, dark[3]); disc(art, 12.4, 10.6, 4.4, 5, dark[4])
  rect(art, 15, 5, 1, 20, dark[0])
  disc(art, 15, 26.4, 5, 3.8, dark[2]); disc(art, 14.6, 26, 3.8, 2.8, dark[3])
  for (const side of [-1, 1]) { rect(art, side < 0 ? 11 : 17, 27, 2, 2, ACCENTS.white); put(art, side < 0 ? 12 : 17, 28, RAMPS.black[0]); line(art, 15 + side * 2, 29, 15 + side * 5, 32, dark[3]) }
  outline(art, dark[0], dark[0])
  for (const [n, x, y] of [[0, 7, 6], [1, 16, 12], [2, 8, 16]] as const) {
    const rows = LETTERS[(kind * 5 + n * 7) % LETTERS.length].small, tone = INKS[(kind + n) % INKS.length]
    rows.slice(0, 8).forEach((row, b) => [...row].slice(0, 8).forEach((dot, a) => { if (dot === '#' && ((x + a - 15) / 9) ** 2 + ((y + b - 15) / 10.4) ** 2 < 1) put(art, x + a, y + b, tone) }))
  }
  return art
}
/** What it turns into once it has been understood. */
export function butterfly(kind: number, open: boolean): Sprite {
  const art = sprite(26, 20), wing = PETALS[(kind + 1) % PETALS.length]
  const wide = open ? 1 : 0.45
  for (const side of [-1, 1]) {
    disc(art, 13 + side * 6 * wide, 7, 5.6 * wide, 5.4, wing[2]); disc(art, 13 + side * 5.6 * wide, 6.4, 4.2 * wide, 4, wing[4]); put(art, Math.round(13 + side * 6 * wide), 6, ACCENTS.white)
    disc(art, 13 + side * 4.6 * wide, 14, 4 * wide, 3.6, wing[2]); disc(art, 13 + side * 4.4 * wide, 13.6, 2.8 * wide, 2.4, wing[3])
  }
  rect(art, 12, 5, 2, 11, RAMPS.black[1]); put(art, 11, 3, RAMPS.black[1]); put(art, 14, 3, RAMPS.black[1])
  return finish(art)
}
export const scrapOf = (kind: number, n: number): Sprite => { const rows = LETTERS[(kind * 5 + n * 7) % LETTERS.length].small; return fromRows(rows.map(row => row.replaceAll('#', 'x')), { x: INKS[(kind + n) % INKS.length] }) }
export const shadowOf = (wide: number): Sprite => { const art = sprite(wide, Math.max(3, Math.round(wide / 3.2))); disc(art, wide / 2 - 0.5, art.height / 2 - 0.5, wide / 2 - 0.6, art.height / 2 - 0.4, color('171638', 86)); return art }

// --- The street that leads to all of them ---

const LOOK = { wall: 'stucco', roof: 'flat', roofPaint: 'clay', frame: 'wood', arched: true, chimney: false } as const
function sized(art: Sprite, width: number, height: number, x: number, y: number): Sprite { const whole = sprite(width, height); stamp(whole, art, x, y); return whole }
export const GYM_SIGN = ['..........................', '.mm....................mm.', '.mMm..................mMm.', 'mmMmssssssssssssssssssmMmm', 'mmMmSSSSSSSSSSSSSSSSSSmMmm', '.mMm..................mMm.', '.mm....................mm.']
/** The gym from outside: a big sign, and the bag that hangs beside the door. */
export function gymHouse(): Sprite {
  const house = building('home', 2, { ...LOOK, paint: 'mint', accent: 'red' } as never, 11).art
  const art = sized(house, 176, 176, 0, 0), wood = RAMPS.wood
  rect(art, 52, 111, 62, 17, wood[1]); rect(art, 53, 112, 60, 15, wood[3]); rect(art, 53, 112, 60, 1, wood[5]); rect(art, 55, 114, 56, 11, wood[2])
  stamp(art, fromRows(GYM_SIGN, { m: RAMPS.red[4], M: RAMPS.red[2], s: RAMPS.silver[5], S: RAMPS.silver[2] }), 70, 116)
  const post = sprite(34, 62)
  rect(post, 26, 2, 4, 57, RAMPS.grey[2]); rect(post, 26, 2, 1, 57, RAMPS.grey[4]); rect(post, 8, 2, 22, 3, RAMPS.grey[3]); rect(post, 8, 2, 22, 1, RAMPS.grey[5]); rect(post, 20, 58, 13, 3, RAMPS.grey[1])
  rect(post, 11, 5, 1, 9, RAMPS.silver[2])
  for (let y = 0; y < 34; y += 1) for (let x = -6; x < 7; x += 1) if (y > 1 && y < 32 || Math.abs(x) < 5) put(post, 11 + x, 14 + y, shade(y === 5 || y === 27 ? RAMPS.cream : RAMPS.red, 0.7 - x * 0.06))
  stamp(art, finish(post), 126, 107)
  return art
}
export const cafeHouse = (): Sprite => building('cafe', 2, { ...LOOK, paint: 'rose', accent: 'teal' } as never, 5).art
export function gardenPlot(): Sprite {
  const art = sprite(164, 176), base = 164
  for (let row = 0; row < 3; row += 1) for (let y = 0; y < 12; y += 1) for (let x = 0; x < 104; x += 1) put(art, 30 + x, base - 46 + row * 16 + y, y === 0 ? RAMPS.dirt[4] : y > 9 ? RAMPS.dirt[0] : shade(RAMPS.dirt, 0.36 + (noise2(x / 2, y + row * 20, 2) - 0.5) * 0.2))
  for (let row = 0; row < 3; row += 1) for (let n = 0; n < 6; n += 1) {
    if (row === 1) { const { art: flower, x, y } = plantAt([4, 3, 4, 2, 4, 3][n], n); stamp(art, flower, 40 + n * 17 - x, base - 46 + row * 16 + 9 - y) } else stamp(art, crop(n + row, 1 + ((n + row) % 3)).art, 32 + n * 17, base - 46 + row * 16 - 11)
  }
  const [rail] = [fence(false).art]
  for (let n = 0; n < 7; n += 1) if (n !== 3) stamp(art, rail, 19 + n * 18, base - 14)
  stamp(art, thicket('low', 4).art, 112, base - 84)
  return art
}
export function square(): Sprite {
  const art = sprite(164, 176), base = 164
  for (let y = -13; y < 12; y += 1) for (let x = -62; x < 62; x += 1) if ((x / 62) ** 2 + (y / 12.5) ** 2 < 1) { const [a, b] = [Math.floor((x + (Math.floor((y + 20) / 6) % 2) * 5 + 200) / 11), Math.floor((y + 20) / 6)]; put(art, 82 + x, base - 8 + y, (x + (b % 2) * 5 + 200) % 11 === 10 || (y + 20) % 6 === 5 ? RAMPS.limestone[1] : shade(RAMPS.limestone, 0.58 + hash2(a, b, 4) * 0.22)) }
  const board = noticeBoard(), light = lamp(), seat = bench()
  stamp(art, light.art, 132 - light.anchor.x, base - 8 - light.anchor.y); stamp(art, board.art, 78 - board.anchor.x, base - 12 - board.anchor.y); stamp(art, seat.art, 40 - seat.anchor.x, base - 2 - seat.anchor.y)
  return art
}
export function street(w: number, h: number, path: readonly { y: number; height: number }[]): Sprite {
  const art = sprite(w, h)
  for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) {
    const n = noise2(x / 40, y / 26, 5) + (((x + y) & 1) - 0.5) * 0.04
    put(art, x, y, RAMPS.dry[n > 0.62 ? 4 : n > 0.34 ? 3 : 2]); if (hash2(x, y, 3) > 0.992) { put(art, x, y, RAMPS.dry[1]); put(art, x + 2, y, RAMPS.dry[1]) }
  }
  for (const { y: top, height } of path) for (let y = top; y < top + height; y += 1) for (let x = 0; x < w; x += 1) {
    const edge = 3 + noise2(x / 13, top, 7) * 5
    if (y < top + edge || y > top + height - edge) continue
    // Cobbles: the nearest two of a jittered grid, and mortar where they are equally near.
    let [near, second, id] = [99, 99, 0]
    for (let b = -1; b < 2; b += 1) for (let a = -1; a < 2; a += 1) {
      const [cx, cy] = [Math.floor(x / 12) + a, Math.floor(y / 9) + b], far = Math.hypot(x - (cx + 0.2 + hash2(cx, cy, 1) * 0.6) * 12, (y - (cy + 0.2 + hash2(cx, cy, 2) * 0.6) * 9) * 1.25)
      if (far < near) { second = near; near = far; id = hash2(cx, cy, 3) } else if (far < second) second = far
    }
    put(art, x, y, second - near < 1.5 ? RAMPS.limestone[1] : shade(RAMPS.limestone, 0.5 + id * 0.3 + (near < 2.4 ? 0.08 : 0)))
  }
  return art
}
export const blend = (from: Color, to: Color, t: number) => mix(from, to, t)
