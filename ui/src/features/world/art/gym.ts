import { hash2, noise2 } from '../../../domain/world/noise'
import type { GymMedal, PersonLook } from '../../../generated/contracts'
import { ACCENTS, RAMPS, color, type Ramp } from './palette'
import { at, disc, fromRows, glaze, outline, put, rect, shade, sprite, stamp, type Sprite } from './pixels'
import { portrait } from './portraits'

/** What stands in the gym, and what it looks like in there. Whoever lifts is drawn by himself, in front of all this. */

const finish = (art: Sprite): Sprite => { outline(art, RAMPS.black[0], RAMPS.shingle[0]); return art }

/** What the plates are painted in, each another one than its neighbors. */
export const PLATES: readonly Ramp[] = [RAMPS.red, RAMPS.gold, RAMPS.teal, RAMPS.violet, RAMPS.leaf, RAMPS.orange, RAMPS.cobalt, RAMPS.pink, RAMPS.mint, RAMPS.rose]

/** From where on it is floor, from where on the floor is of wood, and how far up the boards on the wall go, each as a share of the height. */
const [FLOOR, PLANKS, BOARDS] = [0.8, 0.9, 0.5]
/** So much of the middle belongs to whoever lifts. */
const MIDDLE = 118
const FRAME = { size: 40, apart: 50 }

/** Somebody whose lines are lifted here, in a frame on the wall. */
export interface Framed { look: PersonLook; seed: number }

/** The wall and the floor, with as many of these people on the wall as fit beside the one who lifts. */
export function gymRoom(width: number, height: number, people: readonly Framed[]): Sprite {
  const art = sprite(width, height), floor = Math.round(height * FLOOR), rail = Math.round(height * BOARDS)
  for (let y = 0; y < floor; y += 1) for (let x = 0; x < width; x += 1) {
    if (y < rail) { const spot = noise2(x / 11, y / 11, 4); put(art, x, y, RAMPS.mint[spot > 0.66 ? 3 : spot < 0.3 ? 5 : 4]) }
    else put(art, x, y, x % 13 === 12 ? RAMPS.wood[2] : shade(RAMPS.wood, 0.5 + hash2(Math.floor(x / 13), 9) * 0.16 + (x % 13 === 0 ? 0.12 : 0) - (y - rail) / height * 0.3))
  }
  rect(art, 0, rail - 3, width, 4, RAMPS.red[3]); rect(art, 0, rail - 3, width, 1, RAMPS.red[4]); rect(art, 0, rail + 1, width, 1, RAMPS.red[1])
  for (let y = floor; y < height; y += 1) for (let x = 0; x < width; x += 1) {
    const [column, row] = [Math.floor(x / 16), Math.floor((y - floor) / 9)]
    put(art, x, y, x % 16 === 15 || (y - floor) % 9 === 8 ? RAMPS.slate[1] : shade(RAMPS.slate, 0.4 + ((column + row) % 2) * 0.12 + (noise2(x / 3, y / 3, 6) - 0.5) * 0.1))
  }
  rect(art, 0, floor - 4, width, 4, RAMPS.wood[2]); rect(art, 0, floor - 4, width, 1, RAMPS.wood[5]); rect(art, 0, floor, width, 1, RAMPS.black[0])
  for (let y = 0; y < 8; y += 1) for (let x = 0; x < width; x += 1) { glaze(art, x, y, color('1b1230', 80 - y * 10)); glaze(art, x, floor + y, color('1b1230', 70 - y * 9)) }
  planks(art, planksFrom(height))
  const beside = Math.max(0, Math.floor((width / 2 - MIDDLE) / FRAME.apart))
  people.slice(0, beside * 2).forEach((person, nth) => {
    const x = Math.round(width / 2 + (nth % 2 ? 1 : -1) * (MIDDLE + 22 + Math.floor(nth / 2) * FRAME.apart)) - FRAME.size / 2
    hang(art, x, Math.round(rail / 2) - 24, person)
  })
  return art
}

/** The row in which the floor of wood begins, that one lifts and boxes on. */
export const planksFrom = (height: number): number => Math.round(height * PLANKS)
/** It lies on the other floor, and the nearer its planks are the wider they look. */
function planks(art: Sprite, from: number): void {
  const { width, height } = art, wood = RAMPS.wood
  rect(art, 0, from - 1, width, 1, RAMPS.black[0]); rect(art, 0, from, width, 1, wood[5]); rect(art, 0, from + 1, width, 1, wood[4])
  for (let top = from + 2, nth = 0; top < height; nth += 1) {
    const high = 4 + nth * 2
    for (let y = top; y < Math.min(height, top + high); y += 1) for (let x = 0; x < width; x += 1) {
      const along = x + (nth % 2) * 37, plank = Math.floor(along / 68), end = along % 68, edge = y === top + high - 1
      put(art, x, y, edge || end === 0 ? wood[1] : end === 1 ? wood[4] : shade(wood, 0.52 + (hash2(plank, nth, 14) - 0.5) * 0.14 + (y === top ? 0.12 : 0)))
      if ((end === 4 || end === 64) && y === top + (high >> 1) - 1) { put(art, x, y, RAMPS.gold[3]); if (nth > 0) put(art, x, y + 1, RAMPS.gold[2]) }
    }
    top += high
  }
}

function hang(art: Sprite, x: number, y: number, { look, seed }: Framed): void {
  const { size } = FRAME, whole = portrait(look, { mouth: 'closed', blink: false }, seed)
  // Head and hat only, one pixel for one: a face does not get smaller, it is cut out.
  const face = sprite(size - 6, size - 6)
  for (let b = 0; b < face.height; b += 1) for (let a = 0; a < face.width; a += 1) put(face, a, b, at(whole, a + 15, b + 9))
  rect(art, x + 2, y + 3, size, size + 2, color('1b1230', 60))
  rect(art, x, y, size, size, RAMPS.gold[1]); rect(art, x + 1, y + 1, size - 2, size - 2, RAMPS.gold[3]); rect(art, x + 1, y + 1, size - 2, 1, RAMPS.gold[5]); rect(art, x + 2, y + 2, size - 4, size - 4, RAMPS.gold[2])
  stamp(art, face, x + 3, y + 3)
}

/** A rack of dumbbells, from light to heavy. */
export function dumbbells(): Sprite {
  const art = sprite(74, 50)
  for (const x of [3, 66]) { rect(art, x, 4, 5, 44, RAMPS.grey[2]); rect(art, x, 4, 1, 44, RAMPS.grey[4]); rect(art, x + 4, 4, 1, 44, RAMPS.grey[0]) }
  for (const [row, y] of [[0, 18], [1, 38]] as const) {
    rect(art, 3, y, 68, 4, RAMPS.grey[3]); rect(art, 3, y, 68, 1, RAMPS.grey[5]); rect(art, 3, y + 3, 68, 1, RAMPS.grey[1])
    for (let nth = 0; nth < 3; nth += 1) {
      const heavy = row * 3 + nth, r = 3.4 + heavy * 0.55, x = 16 + nth * 21, paint = PLATES[[4, 2, 6, 3, 5, 0][heavy]]
      rect(art, x - 5, y - Math.round(r) - 1, 11, 3, RAMPS.silver[3]); rect(art, x - 5, y - Math.round(r) - 1, 11, 1, RAMPS.silver[5])
      for (const side of [-6, 6]) { disc(art, x + side, y - r - 0.2, 2.6 + row * 0.5, r, paint[2]); disc(art, x + side - 0.6, y - r - 0.8, 1.6 + row * 0.4, r - 1.2, paint[3]); put(art, x + side - 1, y - Math.round(r) - 2, paint[5]) }
    }
  }
  return finish(art)
}

/** What a lift is judged with, as at a contest: three lamps on one beam. */
export function lampsOf(lit: number): Sprite {
  const art = sprite(66, 24)
  rect(art, 2, 3, 62, 18, RAMPS.black[2]); rect(art, 2, 3, 62, 1, RAMPS.black[4]); rect(art, 2, 20, 62, 1, RAMPS.black[0])
  for (let nth = 0; nth < 3; nth += 1) {
    const x = 13 + nth * 20, on = nth < lit
    disc(art, x, 12, 7.4, 7.4, RAMPS.black[0]); disc(art, x, 12, 6, 6, on ? RAMPS.gold[5] : RAMPS.red[0]); disc(art, x - 1, 11, 4, 4, on ? ACCENTS.white : RAMPS.red[1])
    if (!on) put(art, x - 3, 9, RAMPS.red[2])
  }
  return finish(art)
}

const METALS: Record<GymMedal, Ramp> = { bronze: RAMPS.clay, silver: RAMPS.silver, gold: RAMPS.gold }
/** A medal on its ribbon. */
export function medalOf(kind: GymMedal): Sprite {
  const art = sprite(22, 30), metal = METALS[kind]
  for (let y = 0; y < 13; y += 1) for (const side of [-1, 1]) {
    const x = 11 + side * (6 - Math.round(y * 0.42)) - (side < 0 ? 2 : 1)
    rect(art, x, 1 + y, 4, 1, RAMPS.red[side < 0 ? 3 : 2]); put(art, x + 1, 1 + y, RAMPS.cream[5])
  }
  disc(art, 11, 20, 8, 8, metal[1]); disc(art, 11, 20, 7, 7, metal[3]); disc(art, 10.4, 19.4, 5.6, 5.6, metal[4]); disc(art, 11, 20, 4.4, 4.4, metal[2])
  stamp(art, fromRows(['..s..', '.sss.', 'sssss', '.sss.', '.s.s.'], { s: metal[5] }), 9, 18)
  for (const [x, y] of [[6, 16], [7, 15], [8, 14]]) put(art, x, y, ACCENTS.white)
  return finish(art)
}
