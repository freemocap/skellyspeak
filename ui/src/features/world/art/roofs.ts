import { hash2, noise2 } from '../../../domain/world/noise'
import type { RoofStyle } from '../../../generated/contracts'
import { ACCENTS, CLEAR, RAMPS, type Color, type Ramp } from './palette'
import { at, disc, glaze, put, rect, shade, type Sprite } from './pixels'

/** Overlapping rounded tiles; `along` runs down the slope, `across` follows the eave. */
function tile(ramp: Ramp, along: number, across: number, light: number, seed: number): Color {
  const row = Math.floor(along / 5)
  const inRow = along - row * 5
  const shifted = across + (row % 2) * 3 + 600
  const column = Math.floor(shifted / 6)
  const inColumn = shifted % 6
  let tone = light + (hash2(column, row, seed) - 0.5) * 0.24
  if (inRow === 4) tone -= inColumn === 2 || inColumn === 3 ? 0.12 : 0.42
  else if (inColumn === 0) tone -= 0.2
  else if (inRow === 0) tone += 0.14
  return shade(ramp, tone)
}

/** The slope facing the viewer, under a ridge that runs left to right. */
function gable(target: Sprite, cx: number, bottom: number, half: number, height: number, ramp: Ramp, seed: number): void {
  const top = bottom - height
  for (let y = 0; y < height; y += 1) {
    const reach = half - Math.max(0, 5 - Math.floor(y / 2))
    for (let x = -reach; x < reach; x += 1) {
      const light = 0.72 - (x / half) * 0.13 - (y / height) * 0.16
      put(target, cx + x, top + y, tile(ramp, y, x, light, seed))
    }
    // Barge boards close both ends.
    for (const [x, tone] of [[-reach, 5], [-reach + 1, 3], [reach - 1, 1], [reach - 2, 2]] as const) put(target, cx + x, top + y, ramp[tone])
  }
  const ridge = half - 5
  for (let x = -ridge; x < ridge; x += 1) {
    const joint = (x + 600) % 7 === 0
    put(target, cx + x, top - 1, ramp[joint ? 3 : 5])
    put(target, cx + x, top, ramp[joint ? 2 : 4])
    put(target, cx + x, top + 1, ramp[2])
  }
  rect(target, cx - half, bottom, half * 2, 1, ramp[1])
}

/** Two slopes under a ridge that runs away from the viewer. The gable end below
 * is left open for the wall painter. */
function chalet(target: Sprite, cx: number, bottom: number, half: number, height: number, depth: number, ramp: Ramp, seed: number, trim: Ramp): void {
  const pitch = height / half
  for (let x = -half; x < half; x += 1) {
    const away = x < 0 ? -x - 1 : x
    const front = Math.round(bottom - height + away * pitch)
    for (let y = front - depth; y < front; y += 1) {
      const light = (x < 0 ? 0.76 : 0.42) - (away / half) * 0.12
      put(target, cx + x, y, tile(ramp, away, y, light, seed))
    }
    for (let edge = 0; edge < 4; edge += 1) put(target, cx + x, front + edge, trim[edge === 0 ? 5 : edge === 3 ? 1 : x < 0 ? 4 : 3])
    if (away < 1) for (let y = front - depth; y < front; y += 1) put(target, cx + x, y, ramp[5])
  }
}

function steep(target: Sprite, cx: number, bottom: number, half: number, height: number, ramp: Ramp, seed: number): void {
  const top = bottom - height
  for (let y = 0; y < height; y += 1) {
    const flare = y > height - 7 ? (y - height + 7) * 0.7 : 0
    const reach = Math.round(half - 5 - (1 - y / height) * 5 + flare)
    for (let x = -reach; x < reach; x += 1) {
      const seam = (x + 700) % 8
      const light = 0.66 - (x / half) * 0.16 - (y / height) * 0.12 + (noise2(x / 5, y / 12, seed) - 0.5) * 0.24
      put(target, cx + x, top + y, seam === 0 ? shade(ramp, light + 0.26) : seam === 1 ? shade(ramp, light - 0.3) : shade(ramp, light))
    }
    put(target, cx - reach, top + y, ramp[5])
    put(target, cx + reach - 1, top + y, ramp[1])
  }
  rect(target, cx - half + 8, top - 2, half * 2 - 16, 1, ramp[5])
  rect(target, cx - half + 8, top - 1, half * 2 - 16, 2, ramp[2])
  rect(target, cx - half, bottom, half * 2, 1, ramp[1])
}

/** Ribbed clay tiles on a slope that sags towards the eaves and lifts at the corners. */
function eaves(target: Sprite, cx: number, bottom: number, half: number, height: number, ramp: Ramp): void {
  const top = bottom - height
  const crest = half * 0.7
  const lift = (x: number) => Math.round(7 * Math.min(1, Math.abs(x) / half) ** 5)
  for (let x = -half; x <= half; x += 1) {
    const edge = bottom - lift(x)
    // The slope is concave: the side boundary sweeps out only near the bottom.
    const start = Math.abs(x) <= crest ? top : top + (height - 8) * Math.min(1, ((Math.abs(x) - crest) / (half - crest)) ** 0.55)
    for (let y = Math.round(start); y < edge; y += 1) {
      const down = (y - top) / height
      const rib = (x + 700) % 5
      const light = [0.16, 0.5, 0.86, 0.62, 0.36][rib] - (x / half) * 0.12 + (down - 0.5) * 0.16 - (Math.round(y - top) % 6 === 5 ? 0.14 : 0)
      put(target, cx + x, y, shade(ramp, light))
    }
    const rib = (x + 700) % 5
    put(target, cx + x, edge, ramp[rib === 2 ? 5 : rib === 0 ? 1 : 4])
    put(target, cx + x, edge + 1, ramp[rib === 2 ? 4 : 1])
    put(target, cx + x, edge + 2, ramp[1])
  }
  const reach = Math.round(crest)
  for (let x = -reach - 3; x <= reach + 3; x += 1) {
    const horn = Math.max(0, Math.abs(x) - reach + 2)
    put(target, cx + x, top - 3 - horn, ramp[5])
    put(target, cx + x, top - 2 - horn, ramp[3])
    put(target, cx + x, top - 1 - horn, ramp[2])
    put(target, cx + x, top, ramp[1])
  }
}

function thatch(target: Sprite, cx: number, bottom: number, half: number, height: number, ramp: Ramp, seed: number): void {
  const top = bottom - height
  for (let x = -half; x <= half; x += 1) {
    const side = Math.abs(x) / half
    const crown = top + Math.round(height * 0.62 * side ** 3.4)
    const fringe = bottom + 3 + Math.round((hash2(x, 2, seed) - 0.5) * 4) - Math.round(side ** 4 * 4)
    for (let y = crown; y < fringe; y += 1) {
      const down = (y - top) / height
      const straw = noise2(x / 1.1, y / 6, seed) - 0.5
      const layer = (y - top + Math.round(noise2(x / 5, 1, seed) * 3)) % 13
      const light = 0.76 - (x / half) * 0.2 - down * 0.22 + straw * 0.5 - (layer === 12 ? 0.34 : layer === 0 ? -0.12 : 0) - (y > fringe - 4 ? 0.22 : 0)
      put(target, cx + x, y, shade(ramp, light))
    }
  }
  // A woven ridge holds the straw down.
  const reach = Math.round(half * 0.62)
  for (let x = -reach; x <= reach; x += 1) for (let y = 0; y < 5; y += 1) {
    const weave = (x + y + 600) % 6 < 2 || (x - y + 600) % 6 < 2
    put(target, cx + x, top + y + Math.round(height * 0.62 * (Math.abs(x) / half) ** 3.4), weave ? RAMPS.wood[3] : RAMPS.wood[1])
  }
}

/** A flat roof seen just over its parapet. */
function flat(target: Sprite, cx: number, bottom: number, half: number, paint: Ramp, seed: number, stepped: boolean): void {
  const depth = 13
  for (let y = 0; y < depth; y += 1) for (let x = -half; x < half; x += 1) {
    const wallTop = y < 2 || x < -half + 2 || x >= half - 2
    const floor = 0.5 + (noise2(x / 6, y / 3, seed) - 0.5) * 0.24 - (y < 5 ? 0.16 : 0) - (x > half - 7 ? 0.14 : 0)
    put(target, cx + x, bottom - depth + y, wallTop ? paint[y < 1 || x < -half + 1 ? 5 : 4] : shade(paint, floor))
  }
  for (let x = -half - 1; x <= half; x += 1) {
    const merlon = stepped && (x + 600) % 10 < 6
    const raise = merlon ? 3 : 0
    for (let y = -raise; y < 4; y += 1) put(target, cx + x, bottom + y, paint[y === -raise ? 5 : y === 3 ? 2 : 4])
  }
}

function dome(target: Sprite, cx: number, bottom: number, radius: number, ramp: Ramp, drum: Ramp): void {
  rect(target, cx - radius, bottom - 5, radius * 2, 5, drum[4])
  rect(target, cx - radius, bottom - 5, radius * 2, 1, drum[5])
  rect(target, cx + radius - 4, bottom - 5, 4, 5, drum[3])
  for (let y = -radius; y <= 0; y += 1) for (let x = -radius; x < radius; x += 1) {
    const reach = ((x + 0.5) / radius) ** 2 + (y / radius) ** 2
    if (reach > 1) continue
    const nx = x / radius
    const ny = y / radius
    const light = 0.5 - nx * 0.36 - ny * 0.42 + Math.sqrt(1 - reach) * 0.14
    put(target, cx + x, bottom - 5 + y, shade(ramp, light))
  }
  rect(target, cx - 1, bottom - 5 - radius - 4, 2, 4, drum[4])
  disc(target, cx, bottom - 5 - radius - 5, 1.5, 1.5, RAMPS.gold[4])
}

export interface RoofPlan {
  style: RoofStyle
  /** Centre of the building and the line where the roof meets the wall. */
  cx: number
  eave: number
  /** Half the wall's width; the roof decides its own overhang. */
  half: number
  height: number
  ramp: Ramp
  wall: Ramp
  trim: Ramp
  seed: number
  stepped?: boolean
}

/** Draw the roof and return the highest row it reaches. */
export function roof(target: Sprite, plan: RoofPlan): number {
  const { style, cx, eave, half, height, ramp, seed } = plan
  switch (style) {
    case 'gable': gable(target, cx, eave + 3, half + 5, height, ramp, seed); return eave + 2 - height
    case 'chalet': chalet(target, cx, eave + 5, half + 7, Math.round(height * 0.62), Math.round(height * 0.62), ramp, seed, plan.trim); return eave + 5 - Math.round(height * 1.24)
    case 'steep': steep(target, cx, eave + 3, half + 6, Math.round(height * 1.18), ramp, seed); return eave + 1 - Math.round(height * 1.18)
    case 'eaves': eaves(target, cx, eave + 4, half + 9, height, ramp); return eave - height
    case 'thatch': thatch(target, cx, eave + 3, half + 7, Math.round(height * 1.08), ramp, seed); return eave + 3 - Math.round(height * 1.08)
    case 'flat': flat(target, cx, eave, half, plan.wall, seed, plan.stepped ?? false); return eave - 13
    case 'dome': {
      flat(target, cx, eave, half, plan.wall, seed, false)
      const radius = Math.min(19, Math.round(half * 0.42))
      dome(target, cx, eave - 5, radius, ramp, plan.wall)
      return eave - 16 - radius
    }
  }
}

/** How far the wall of a front-facing gable rises above the eave line at `x`. */
export function gableEnd(style: RoofStyle, half: number, height: number, x: number): number {
  if (style !== 'chalet') return 0
  const rise = Math.round(height * 0.62)
  return Math.max(0, Math.round(rise - 5 - Math.abs(x) * (rise / (half + 7))))
}

export function chimney(target: Sprite, x: number, top: number, height: number, ramp: Ramp): void {
  for (let y = 0; y < height; y += 1) for (let column = 0; column < 8; column += 1) {
    const seam = y % 4 === 3 || (column + (Math.floor(y / 4) % 2) * 3) % 5 === 4
    put(target, x + column, top + y, shade(ramp, (seam ? 0.3 : 0.66) - column * 0.045))
  }
  rect(target, x - 1, top - 2, 10, 1, ramp[5])
  rect(target, x - 1, top - 1, 10, 1, ramp[3])
  rect(target, x + 2, top - 3, 4, 1, RAMPS.black[1])
  for (let column = 0; column < 8; column += 1) glaze(target, x + column, top, ACCENTS.shadow)
}

/** A window poking out of the slope, for buildings with a lived-in attic. */
export function dormer(target: Sprite, glow: Sprite, x: number, top: number, paint: Ramp, ramp: Ramp): void {
  rect(target, x, top + 5, 13, 10, paint[4])
  rect(target, x + 11, top + 5, 2, 10, paint[2])
  rect(target, x + 3, top + 7, 7, 7, RAMPS.wood[1])
  rect(target, x + 4, top + 8, 5, 5, ACCENTS.glassDay)
  rect(target, x + 4, top + 8, 2, 2, ACCENTS.glassShine)
  rect(glow, x + 4, top + 8, 5, 5, ACCENTS.windowGlow)
  for (let row = 0; row < 7; row += 1) {
    const reach = Math.round(row * 1.35)
    for (let column = -reach; column <= reach; column += 1) put(target, x + 6 + column, top + row, ramp[row === 6 ? 1 : column < 0 ? 4 : 3])
    put(target, x + 6 - reach, top + row, ramp[5])
  }
  if (at(target, x + 6, top) === CLEAR) put(target, x + 6, top, ramp[5])
}
