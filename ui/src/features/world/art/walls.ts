import { hash2, noise2 } from '../../../domain/world/noise'
import type { WallStyle } from '../../../generated/contracts'
import { ACCENTS, RAMPS, type Color, type Ramp } from './palette'
import { glaze, line, put, rect, shade, type Sprite } from './pixels'

type Surface = (x: number, y: number) => Color

const stucco = (paint: Ramp, height: number, seed: number): Surface => (x, y) => {
  const wash = noise2(x / 8, y / 6, seed) - 0.5
  const damp = Math.max(0, y - (height - 5) + noise2(x / 3, 1, seed) * 3) * 0.09
  return shade(paint, 0.7 + wash * 0.36 - damp)
}

const stone = (paint: Ramp, seed: number): Surface => (x, y) => {
  const course = Math.floor(y / 6)
  const stagger = Math.floor(hash2(course, 7, seed) * 9)
  const block = Math.floor((x + stagger) / 10)
  const inX = (x + stagger) - block * 10
  const inY = y - course * 6
  if (inY === 5 || inX === 9) return shade(paint, 0.26)
  const tone = 0.56 + hash2(block, course, seed) * 0.3
  return shade(paint, tone + (inY === 0 || inX === 0 ? 0.16 : 0) - (inY === 4 || inX === 8 ? 0.12 : 0))
}

const brick = (paint: Ramp, seed: number): Surface => (x, y) => {
  const course = Math.floor(y / 4)
  const inX = (x + (course % 2) * 4) % 8
  if (y % 4 === 3 || inX === 7) return paint[5]
  const tone = 0.42 + hash2(Math.floor((x + (course % 2) * 4) / 8), course, seed) * 0.32
  return shade(paint, tone + (y % 4 === 0 ? 0.12 : 0))
}

const boards = (paint: Ramp, seed: number): Surface => (x, y) => {
  const plank = Math.floor(y / 4)
  const joint = Math.floor(hash2(plank, 3, seed) * 40) + 6
  const wear = (noise2(x / 9, plank * 3, seed) - 0.5) * 0.24
  if (y % 4 === 3) return shade(paint, 0.34)
  return shade(paint, (x % 46 === joint ? 0.4 : 0.76) + wear + (y % 4 === 0 ? 0.12 : 0))
}

const logs = (paint: Ramp, width: number, seed: number): Surface => (x, y) => {
  const log = Math.floor(y / 6)
  const profile = [0.58, 0.86, 0.72, 0.56, 0.38, 0.08][y % 6]
  const grain = (noise2(x / 6, log * 5 + y / 3, seed) - 0.5) * 0.3
  // Notched log ends stand proud at both corners.
  if ((x < 5 || x >= width - 5) && y % 6 < 5) return shade(paint, x === 0 || x === width - 1 || y % 6 === 0 ? 0.5 : 0.92 - Math.abs(y % 6 - 2) * 0.12)
  return shade(paint, profile + grain)
}

function beams(target: Sprite, left: number, top: number, width: number, height: number, wood: Ramp): void {
  const upright = (x: number) => { for (let y = top; y < top + height; y += 1) { put(target, x, y, wood[3]); put(target, x + 1, y, wood[2]); put(target, x + 2, y, wood[1]) } }
  const rail = (y: number) => { for (let x = left; x < left + width; x += 1) { put(target, x, y, wood[3]); put(target, x, y + 1, wood[2]); put(target, x, y + 2, wood[1]) } }
  const bays = Math.max(2, Math.round(width / 22))
  const mid = top + Math.round(height * 0.56)
  for (let bay = 0; bay < bays; bay += 1) {
    const from = left + Math.round((bay * (width - 3)) / bays)
    const to = left + Math.round(((bay + 1) * (width - 3)) / bays)
    if (bay === 0 || bay === bays - 1) {
      const rising = bay === 0
      for (const shift of [0, 1, 2]) line(target, from + shift, rising ? top + height - 1 : mid, to + shift, rising ? mid : top + height - 1, wood[3 - shift])
    }
  }
  rail(mid)
  rail(top)
  rail(top + height - 3)
  for (let bay = 0; bay <= bays; bay += 1) upright(left + Math.round((bay * (width - 3)) / bays))
}

/** Sliding screens over a planked base, set between dark posts. */
function screens(target: Sprite, left: number, top: number, width: number, height: number, wood: Ramp, paper: Ramp): void {
  const base = top + Math.round(height * 0.68)
  for (let y = top; y < top + height; y += 1) {
    for (let x = left; x < left + width; x += 1) {
      const along = (x - left) % 18
      if (y >= base) put(target, x, y, shade(wood, y === base ? 0.86 : along % 4 === 3 ? 0.2 : 0.54))
      else if (along < 2 || y < top + 2) put(target, x, y, shade(wood, along === 0 ? 0.6 : 0.36))
      else put(target, x, y, along % 4 === 1 || (y - top) % 7 === 0 ? shade(wood, 0.46) : shade(paper, 0.78 - (y - top) * 0.006))
    }
  }
}

/** One lit wall. Left edge catches the light, right edge and the band under the
 * eaves fall into shadow, and the foot of the wall sits in contact shade. */
export function wall(
  target: Sprite, left: number, top: number, width: number, height: number,
  style: WallStyle, paint: Ramp, frame: Ramp, seed: number, eaves = 6,
): void {
  const surface = style === 'stone' ? stone(paint, seed)
    : style === 'brick' ? brick(paint, seed)
      : style === 'boards' ? boards(paint, seed)
        : style === 'logs' ? logs(paint, width, seed)
          : stucco(paint, height, seed)
  for (let y = 0; y < height; y += 1)
    for (let x = 0; x < width; x += 1) put(target, left + x, top + y, surface(x, y))
  if (style === 'timber') beams(target, left, top, width, height, frame)
  if (style === 'lattice') screens(target, left, top, width, height, frame, paint)
  for (let y = 0; y < height; y += 1) {
    glaze(target, left + width - 1, top + y, ACCENTS.deepShadow)
    glaze(target, left + width - 2, top + y, ACCENTS.shadow)
    glaze(target, left + width - 3, top + y, ACCENTS.shadow)
  }
  for (let x = 0; x < width; x += 1) {
    for (let y = 0; y < eaves; y += 1) glaze(target, left + x, top + y, y < eaves - 2 ? ACCENTS.deepShadow : ACCENTS.shadow)
    glaze(target, left + x, top + height - 1, ACCENTS.shadow)
  }
}

/** A plinth of rough stones, so walls stand on something. */
export function footing(target: Sprite, left: number, top: number, width: number, height: number, seed: number): void {
  const ramp = RAMPS.stone
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
    const block = Math.floor((x + Math.floor(y / 4) * 3) / 7)
    const seam = (x + Math.floor(y / 4) * 3) % 7 === 6 || y % 4 === 3
    put(target, left + x, top + y, shade(ramp, seam ? 0.12 : 0.48 + hash2(block, y >> 2, seed) * 0.34 - (x / width) * 0.14))
  }
}

export function cornice(target: Sprite, left: number, top: number, width: number, paint: Ramp): void {
  rect(target, left - 1, top, width + 2, 1, paint[5])
  rect(target, left - 1, top + 1, width + 2, 1, paint[4])
  rect(target, left, top + 2, width, 1, paint[2])
}
