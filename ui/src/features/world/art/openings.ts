import { hash2, noise2, sequence } from '../../../domain/world/noise'
import { ACCENTS, CLEAR, RAMPS, type Color, type Ramp, type RampName } from './palette'
import { at, disc, fromRows, glaze, line, put, rect, shade, stamp, type Sprite } from './pixels'

/** Doors, windows, awnings and signs: the parts that say what a building is for. */

export interface WindowPlan {
  x: number
  y: number
  width: number
  height: number
  frame: Ramp
  arched: boolean
  shutters?: Ramp
  /** Flower box colour, when somebody lives behind this window. */
  box?: Ramp
  /** Goods on display instead of plain glass. */
  goods?: number
}

export function window(target: Sprite, glow: Sprite, plan: WindowPlan): void {
  const { x, y, width, height, frame, arched } = plan
  if (plan.shutters) for (const side of [x - 6, x + width + 1]) {
    for (let row = 0; row < height + 1; row += 1) for (let column = 0; column < 5; column += 1)
      put(target, side + column, y + row, shade(plan.shutters, column === 0 ? 0.86 : column === 4 || row % 3 === 2 ? 0.26 : 0.6))
  }
  for (let row = -1; row <= height; row += 1) for (let column = -1; column <= width; column += 1) {
    const corner = arched && row < 3 && (column < 2 - row || column > width - 3 + row)
    if (corner && !(row >= 0 && column >= 0 && column < width && row > 0 && (column === 2 - row || column === width - 3 + row))) {
      if (row < 1 || column < 1 - row + 1 || column > width - 2 + row - 1) continue
    }
    const edge = row === -1 || column === -1 || row === height || column === width || corner
    if (edge) { put(target, x + column, y + row, frame[row === -1 || column === -1 ? 4 : 2]); continue }
    const mullion = !plan.goods && (column === Math.floor(width / 2) || row === Math.floor(height * 0.46))
    const shine = (column + row === 3 || column + row === 4) && column < width / 2
    put(target, x + column, y + row, mullion ? frame[3] : shine ? ACCENTS.glassShine : row < 2 ? ACCENTS.glassDark : ACCENTS.glassDay)
    if (!mullion) put(glow, x + column, y + row, row > height * 0.55 ? ACCENTS.windowHot : ACCENTS.windowGlow)
  }
  if (plan.goods !== undefined && plan.goods > 0) shelves(target, x, y, width, height, plan.goods)
  rect(target, x - 2, y + height + 1, width + 4, 1, frame[5])
  rect(target, x - 2, y + height + 2, width + 4, 1, frame[1])
  if (plan.box) flowerBox(target, x - 2, y + height + 1, width + 4, plan.box, x * 31 + y)
}

function flowerBox(target: Sprite, x: number, y: number, width: number, petals: Ramp, seed: number): void {
  rect(target, x, y + 1, width, 3, RAMPS.wood[3])
  rect(target, x, y + 3, width, 1, RAMPS.wood[1])
  for (let column = 0; column < width; column += 1) {
    const height = 2 + Math.floor(hash2(column, 1, seed) * 2)
    for (let row = 0; row < height; row += 1) put(target, x + column, y - row, RAMPS.leaf[hash2(column, row, seed) > 0.5 ? 3 : 2])
    if (column % 3 === 1) { put(target, x + column, y - height, petals[4]); put(target, x + column, y - height + 1, petals[3]) }
  }
}

const GOODS: readonly RampName[] = ['red', 'gold', 'leaf', 'orange', 'violet', 'cream', 'teal']

function shelves(target: Sprite, x: number, y: number, width: number, height: number, seed: number): void {
  for (const shelf of height > 13 ? [Math.floor(height * 0.5), height - 1] : [height - 1]) {
    rect(target, x, y + shelf, width, 1, RAMPS.wood[2])
    for (let column = 1; column < width - 2; column += 4) {
      const ramp = RAMPS[GOODS[Math.floor(hash2(column, shelf, seed) * GOODS.length)]]
      const tall = hash2(shelf, column, seed) > 0.5 ? 4 : 3
      rect(target, x + column, y + shelf - tall, 3, tall, ramp[3])
      rect(target, x + column, y + shelf - tall, 1, tall, ramp[4])
      put(target, x + column + 1, y + shelf - tall - 1, ramp[2])
    }
  }
}

export function door(target: Sprite, x: number, y: number, width: number, height: number, wood: Ramp, frame: Ramp, arched: boolean): void {
  for (let row = -2; row < height; row += 1) for (let column = -2; column < width + 2; column += 1) {
    const inset = arched ? Math.max(0, Math.round(width / 2 - Math.sqrt(Math.max(0, (width / 2) ** 2 - Math.max(0, width / 2 - row) ** 2)))) : 0
    const inDoor = row >= 0 && column >= inset && column < width - inset
    const outer = arched ? Math.max(0, Math.round((width / 2 + 2) - Math.sqrt(Math.max(0, (width / 2 + 2) ** 2 - Math.max(0, width / 2 - row) ** 2)))) - 2 : -2
    if (!inDoor) {
      if (column < outer || column >= width - outer) continue
      put(target, x + column, y + row, frame[column < width / 2 ? 4 : 2])
      continue
    }
    const plank = (column - 0) % 4 === 3
    const strap = !arched && (row === 4 || row === height - 6)
    put(target, x + column, y + row, strap ? wood[1] : shade(wood, plank ? 0.24 : 0.66 - (column / width) * 0.22 + (column % 4 === 0 ? 0.14 : 0) - (row < 2 ? 0.26 : 0)))
  }
  rect(target, x + width - 4, y + Math.round(height * 0.52), 2, 2, RAMPS.gold[4])
  put(target, x + width - 3, y + Math.round(height * 0.52) + 1, RAMPS.gold[2])
  rect(target, x - 3, y + height, width + 6, 2, RAMPS.stone[4])
  rect(target, x - 3, y + height + 1, width + 6, 1, RAMPS.stone[2])
}

/** A wide shadowed bay with a workbench inside. */
export function bay(target: Sprite, glow: Sprite, x: number, y: number, width: number, height: number, frame: Ramp): void {
  for (let row = -2; row < height; row += 1) for (let column = -2; column < width + 2; column += 1) {
    if (row < 0 || column < 0 || column >= width) { put(target, x + column, y + row, frame[row === -2 || column === -2 ? 4 : 2]); continue }
    put(target, x + column, y + row, shade(RAMPS.black, 0.12 + (row / height) * 0.3 + (column < 3 ? -0.1 : 0)))
    if (row > 2 && row < height - 4) put(glow, x + column, y + row, shade(RAMPS.orange, 0.3 + (row / height) * 0.5))
  }
  // Tools on the back wall.
  for (let column = 5; column < width - 4; column += 6) {
    line(target, x + column, y + 4, x + column, y + 9, RAMPS.wood[3])
    rect(target, x + column - 1, y + 4, 3, 2, RAMPS.silver[column % 12 < 6 ? 3 : 2])
  }
  rect(target, x + 3, y + height - 9, width - 6, 2, RAMPS.wood[4])
  rect(target, x + 3, y + height - 7, width - 6, 1, RAMPS.wood[2])
  rect(target, x + 4, y + height - 6, 2, 6, RAMPS.wood[2])
  rect(target, x + width - 6, y + height - 6, 2, 6, RAMPS.wood[2])
  // An anvil and a half-finished board.
  rect(target, x + 8, y + height - 12, 7, 2, RAMPS.silver[2]); rect(target, x + 10, y + height - 10, 3, 1, RAMPS.silver[1]); rect(target, x + 8, y + height - 13, 5, 1, RAMPS.silver[4])
  if (width > 26) rect(target, x + width - 14, y + height - 10, 9, 1, RAMPS.wood[5])
}

/** An open counter with produce piled on it. */
export function counter(target: Sprite, glow: Sprite, x: number, y: number, width: number, height: number, frame: Ramp, seed: number): void {
  const random = sequence(seed)
  rect(target, x - 1, y - 1, width + 2, height + 1, frame[2])
  for (let row = 0; row < height; row += 1) for (let column = 0; column < width; column += 1) {
    put(target, x + column, y + row, shade(RAMPS.shingle, 0.12 + (row / height) * 0.26))
    put(glow, x + column, y + row, row < 2 ? CLEAR : shade(RAMPS.orange, 0.42 + (row / height) * 0.4))
  }
  for (let column = 3; column < width - 4; column += 7) {
    const ramp = RAMPS[GOODS[Math.floor(random() * GOODS.length)]]
    rect(target, x + column, y + 2, 5, 3, ramp[2]); rect(target, x + column, y + 2, 5, 1, ramp[4])
  }
  rect(target, x, y + 5, width, 1, RAMPS.wood[2])
  const top = y + height
  rect(target, x - 3, top - 1, width + 6, 2, RAMPS.wood[5])
  rect(target, x - 3, top + 1, width + 6, 1, RAMPS.wood[2])
  for (let column = -2; column < width + 2; column += 1) for (let row = 2; row < 11; row += 1)
    put(target, x + column, top + row, shade(RAMPS.wood, (column + 2) % 5 === 4 ? 0.2 : 0.6 - (column / width) * 0.18))
  for (let column = 0; column < width - 5; column += 8) {
    const ramp = RAMPS[GOODS[Math.floor(random() * GOODS.length)]]
    rect(target, x + column, top - 3, 7, 3, RAMPS.wood[3]); rect(target, x + column, top - 1, 7, 1, RAMPS.wood[1])
    for (let piece = 0; piece < 7; piece += 1) {
      put(target, x + column + piece, top - 4, ramp[piece % 2 ? 4 : 3])
      if (piece > 0 && piece < 6) put(target, x + column + piece, top - 5, ramp[piece % 2 ? 3 : 5])
      if (piece > 1 && piece < 5) put(target, x + column + piece, top - 6, ramp[4])
    }
  }
}

export function awning(target: Sprite, x: number, y: number, width: number, depth: number, cloth: Ramp): void {
  const cream = RAMPS.cream
  const band = 5
  for (let row = 0; row < depth; row += 1) {
    const spread = Math.floor((row / depth) * 3)
    for (let column = -spread; column < width + spread; column += 1) {
      const stripe = Math.floor((column + 50) / band) % 2 === 0
      const light = 0.88 - (row / depth) * 0.4 - (column > width - 4 ? 0.14 : 0)
      put(target, x + column, y + row, shade(stripe ? cloth : cream, light))
    }
  }
  for (let column = -3; column < width + 3; column += 1) {
    const stripe = Math.floor((column + 50) / band) % 2 === 0
    const within = (column + 50) % band
    const drop = within === 0 || within === band - 1 ? 2 : 3
    for (let row = 0; row < drop; row += 1) put(target, x + column, y + depth + row, (stripe ? cloth : cream)[row === drop - 1 ? 2 : 3])
  }
  for (let column = -2; column < width + 2; column += 1) for (let row = 3; row < 7; row += 1) glaze(target, x + column, y + depth + row, row < 5 ? ACCENTS.deepShadow : ACCENTS.shadow)
}

const EMBLEMS = {
  shop: ['..ooo..', '.oyyyo.', 'oywywyo', 'oyyyyyo', 'oywywyo', '.ooooo.'],
  cafe: ['..s.s..', '.......', 'wwwwww.', 'wccccww', 'wcccc.w', 'wwwwww.', '.wwww..'],
  workshop: ['sssss..', 'sssssss', '..bb...', '..bb...', '..bb...', '..bb...'],
  home: ['..r.r..', '.rrrrr.', '.rrrrr.', '..rrr..', '...r...'],
  welcome: ['wwwwwww', 'wkkkkkw', 'wwwwwww', 'wkkkwww', 'wwwwwww', '.ww....', '.w.....'],
} as const

export type Emblem = keyof typeof EMBLEMS

/** A hanging board with a picture: readable without knowing any language. */
export function sign(target: Sprite, x: number, y: number, kind: Emblem, wood: Ramp): void {
  const picture = fromRows(EMBLEMS[kind], {
    o: RAMPS.orange[2], y: RAMPS.gold[3], w: RAMPS.cream[5], c: RAMPS.wood[2], s: RAMPS.silver[4], b: RAMPS.wood[4], r: RAMPS.red[3], k: RAMPS.black[1],
  })
  rect(target, x - 1, y - 3, 1, 3, RAMPS.black[1]); rect(target, x + 11, y - 3, 1, 3, RAMPS.black[1])
  rect(target, x - 2, y, 15, 12, wood[1])
  rect(target, x - 1, y + 1, 13, 10, wood[3])
  rect(target, x - 1, y + 1, 13, 1, wood[4])
  rect(target, x, y + 2, 11, 8, wood[2])
  stamp(target, picture, x + 2, y + 3)
}

export function lantern(target: Sprite, glow: Sprite, x: number, y: number, ramp: Ramp): void {
  put(target, x + 2, y - 1, RAMPS.black[1]); put(target, x + 2, y - 2, RAMPS.black[1])
  rect(target, x + 1, y, 3, 1, RAMPS.black[2])
  for (let row = 1; row < 7; row += 1) for (let column = 0; column < 5; column += 1) {
    if ((row === 1 || row === 6) && (column === 0 || column === 4)) continue
    put(target, x + column, y + row, ramp[column === 1 ? 5 : column === 4 ? 2 : row % 2 ? 4 : 3])
    put(glow, x + column, y + row, column > 0 && column < 4 ? ACCENTS.windowHot : ACCENTS.windowGlow)
  }
  rect(target, x + 1, y + 7, 3, 1, RAMPS.black[2])
  put(target, x + 2, y + 8, ramp[2])
}

/** A map of the village in a frame: water, woods, the road, and a pin where it hangs. */
export function wallMap(target: Sprite, x: number, y: number, width: number, height: number, frame: Ramp): void {
  rect(target, x - 2, y - 2, width + 4, height + 4, frame[1])
  rect(target, x - 2, y - 2, width + 3, 1, frame[5])
  rect(target, x - 1, y - 1, width + 2, height + 2, frame[3])
  for (let row = 0; row < height; row += 1) for (let column = 0; column < width; column += 1) {
    const shore = column * 0.8 + (height - row) - 5 - Math.sin(column * 0.9) * 1.2
    const wood = (column - width + 3) ** 2 + (row - 3) ** 2 < 11
    const road = Math.abs(row - height * 0.62 + (column - width / 2) * 0.28) < 0.9
    const land = wood ? RAMPS.leaf[(column + row) % 3 ? 3 : 2] : road ? RAMPS.dirt[4] : RAMPS.meadow[(column * 3 + row) % 5 ? 4 : 5]
    put(target, x + column, y + row, shore < 0 ? RAMPS.water[4] : shore < 1.4 ? RAMPS.sand[4] : land)
  }
  rect(target, x, y, width, 1, RAMPS.cream[5])
  const pin = { x: x + Math.floor(width / 2), y: y + Math.floor(height * 0.62) }
  put(target, pin.x, pin.y, RAMPS.black[0])
  rect(target, pin.x - 1, pin.y - 4, 3, 3, RAMPS.red[3])
  put(target, pin.x, pin.y - 1, RAMPS.red[2]); put(target, pin.x, pin.y - 5, RAMPS.red[4]); put(target, pin.x, pin.y - 3, RAMPS.cream[5])
}

/** Little flags on a cord, for a place that is expecting somebody. */
export function bunting(target: Sprite, x: number, y: number, width: number, cloths: readonly Ramp[]): void {
  for (let column = 0; column < width; column += 1) {
    const cord = y + Math.round(Math.sin(((column % 28) / 28) * Math.PI) * 3)
    put(target, x + column, cord, RAMPS.cream[4])
    const within = column % 6
    if (within === 5) continue
    const cloth = cloths[Math.floor(column / 6) % cloths.length]
    const drop = 5 - Math.abs(within - 2) * 2
    for (let row = 1; row <= drop; row += 1) put(target, x + column, cord + row, cloth[row === 1 ? 4 : within > 2 ? 2 : 3])
  }
}

/** A shrub in a clay pot, for either side of a door. */
export function pot(target: Sprite, x: number, bottom: number, petals: Ramp): void {
  disc(target, x + 4, bottom - 10, 4.4, 4.2, RAMPS.leaf[2])
  disc(target, x + 3.4, bottom - 11, 3.2, 3, RAMPS.leaf[3])
  for (const [dx, dy] of [[2, -13], [6, -11], [3, -9]]) { put(target, x + dx, bottom + dy, petals[4]); put(target, x + dx + 1, bottom + dy, petals[3]) }
  rect(target, x, bottom - 7, 9, 2, RAMPS.clay[4]); rect(target, x + 6, bottom - 7, 3, 2, RAMPS.clay[2])
  rect(target, x + 1, bottom - 5, 7, 5, RAMPS.clay[3]); rect(target, x + 5, bottom - 5, 3, 5, RAMPS.clay[2]); rect(target, x + 1, bottom - 5, 7, 1, RAMPS.clay[1])
}

/** Climbing leaves with a few blooms, up one side of a wall. */
export function climber(target: Sprite, x: number, bottom: number, height: number, petals: Ramp, seed: number): void {
  for (let up = 0; up < height; up += 1) {
    const spread = 3 + noise2(up / 4, 1, seed) * 5 + (up > height * 0.68 ? 4 : 0) - (up > height - 4 ? 3 : 0)
    for (let column = -Math.floor(spread * 0.4); column < spread; column += 1) {
      if (at(target, x + column, bottom - up) === CLEAR || hash2(column, up, seed) > 0.9) continue
      const bloom = hash2(column >> 1, up >> 1, seed + 3) > 0.86
      const light = 0.66 - (column / spread) * 0.34 + (hash2(column, up, seed + 5) - 0.5) * 0.5
      const tone: Color = bloom ? petals[(column + up) % 2 ? 4 : 3] : shade(RAMPS.leaf, light)
      put(target, x + column, bottom - up, tone)
    }
  }
}

export function barrel(target: Sprite, x: number, y: number): void {
  for (let row = 0; row < 12; row += 1) for (let column = 0; column < 10; column += 1) {
    if ((row === 0 || row === 11) && (column === 0 || column === 9)) continue
    const hoop = row === 3 || row === 8
    put(target, x + column, y + row, hoop ? RAMPS.grey[column < 3 ? 3 : 1] : shade(RAMPS.wood, 0.86 - column * 0.075 - (column % 3 === 2 ? 0.12 : 0)))
  }
  rect(target, x + 1, y, 8, 2, RAMPS.wood[5]); rect(target, x + 2, y, 6, 1, RAMPS.wood[2])
}

export function crate(target: Sprite, x: number, y: number, fill: Ramp): void {
  rect(target, x, y + 3, 12, 8, RAMPS.wood[3])
  for (const row of [3, 6, 9]) rect(target, x, y + row, 12, 1, RAMPS.wood[4])
  for (const row of [5, 8]) rect(target, x, y + row, 12, 1, RAMPS.wood[1])
  rect(target, x, y + 3, 1, 8, RAMPS.wood[5]); rect(target, x + 11, y + 3, 1, 8, RAMPS.wood[1])
  for (let piece = 0; piece < 4; piece += 1) {
    disc(target, x + 2 + piece * 2.6, y + 2, 1.5, 1.5, fill[3])
    put(target, x + 2 + Math.round(piece * 2.6) - 1, y + 1, fill[5])
  }
}
