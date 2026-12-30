import { hash2 } from '../../../domain/world/noise'
import type { RoofStyle, WallStyle } from '../../../generated/contracts'
import { ACCENTS, CLEAR, RAMPS, type Ramp, type RampName } from './palette'
import { at, disc, line, outline, put, rect, sprite, type Sprite } from './pixels'
import { awning, barrel, bay, bunting, climber, counter, crate, door, lantern, pot, sign, wallMap, window } from './openings'
import { chimney, dormer, gableEnd, roof } from './roofs'
import { cornice, footing, wall } from './walls'

export type BuildingKind = 'shop' | 'home' | 'cafe' | 'workshop' | 'welcome' | 'gym'

/** Everything a region decides about one building. Geometry comes from what the
 * building is and how far it has been improved. */
export interface BuildingLook {
  wall: WallStyle
  paint: RampName
  roof: RoofStyle
  roofPaint: RampName
  /** Beams, doors and window frames. */
  frame: RampName
  /** Awnings, shutters and flowers. */
  accent: RampName
  arched: boolean
  chimney: boolean
}

export interface Building {
  art: Sprite
  /** Only the parts that shine after dark, laid over `art` as daylight goes. */
  glow: Sprite
  /** The point of the sprite that stands on the ground, at the middle of the front wall. */
  anchor: { x: number; y: number }
  /** Where people stand to talk at this building, relative to the anchor. */
  door: number
  smoke: { x: number; y: number } | null
  half: number
  /** How far the ridge of the roof is above the ground. */
  ridge: number
}

const WIDTH = 164
const HEIGHT = 176
const CX = 82
const BASE = 166

interface Shape { half: number; storey: number; upper: number; roof: number }

const SHAPES: Record<BuildingKind, readonly Shape[]> = {
  shop: [{ half: 32, storey: 31, upper: 0, roof: 24 }, { half: 44, storey: 35, upper: 0, roof: 34 }, { half: 52, storey: 34, upper: 26, roof: 38 }],
  home: [{ half: 29, storey: 30, upper: 0, roof: 32 }, { half: 38, storey: 32, upper: 0, roof: 38 }, { half: 46, storey: 31, upper: 25, roof: 40 }],
  cafe: [{ half: 27, storey: 31, upper: 0, roof: 24 }, { half: 41, storey: 34, upper: 0, roof: 34 }, { half: 50, storey: 33, upper: 26, roof: 34 }],
  workshop: [{ half: 32, storey: 30, upper: 0, roof: 26 }, { half: 45, storey: 33, upper: 0, roof: 36 }, { half: 52, storey: 33, upper: 24, roof: 40 }],
  welcome: [{ half: 31, storey: 31, upper: 0, roof: 27 }, { half: 43, storey: 34, upper: 0, roof: 36 }, { half: 51, storey: 33, upper: 26, roof: 40 }],
  gym: [{ half: 38, storey: 40, upper: 0, roof: 30 }],
}

export function building(kind: BuildingKind, tier: number, look: BuildingLook, seed: number): Building {
  const art = sprite(WIDTH, HEIGHT)
  const glow = sprite(WIDTH, HEIGHT)
  const shape = SHAPES[kind][Math.max(1, Math.min(SHAPES[kind].length, tier)) - 1]
  const paint: Ramp = RAMPS[look.paint]
  const tiles: Ramp = RAMPS[look.roofPaint]
  const wood: Ramp = RAMPS[look.frame]
  const accent: Ramp = RAMPS[look.accent]
  const { half } = shape
  const wallHeight = shape.storey + shape.upper
  const top = BASE - wallHeight
  const floor = BASE - shape.storey

  // The wall, continued up into the gable when the roof leaves one open.
  const rise = gableEnd(look.roof, half, shape.roof, 0)
  const face = sprite(WIDTH, HEIGHT)
  wall(face, CX - half, top - rise, half * 2, wallHeight + rise, look.wall, paint, wood, seed, rise > 0 ? 0 : 7)
  for (let y = top - rise; y < BASE; y += 1) for (let x = CX - half; x < CX + half; x += 1)
    if (y >= top - gableEnd(look.roof, half, shape.roof, x - CX)) put(art, x, y, at(face, x, y))
  if (look.wall !== 'logs' && look.wall !== 'stone') footing(art, CX - half, BASE - 4, half * 2, 4, seed)
  if (shape.upper > 0) {
    if (look.wall === 'timber' || look.wall === 'lattice' || look.wall === 'logs') {
      rect(art, CX - half - 2, floor - 2, half * 2 + 4, 1, wood[4]); rect(art, CX - half - 2, floor - 1, half * 2 + 4, 2, wood[2]); rect(art, CX - half - 2, floor + 1, half * 2 + 4, 1, wood[1])
    } else cornice(art, CX - half, floor - 2, half * 2, paint)
  }

  const peak = roof(art, {
    style: look.roof, cx: CX, eave: top, half, height: shape.roof, ramp: tiles, wall: paint, trim: wood, seed,
    stepped: look.arched && look.wall === 'stucco',
  })

  const pane = (x: number, y: number, width: number, height: number, extra: { shutters?: Ramp; box?: Ramp; goods?: number } = {}) =>
    window(art, glow, { x, y, width, height, frame: wood, arched: look.arched, ...extra })
  const upstairs = (columns: number, box: boolean) => {
    for (let index = 0; index < columns; index += 1) {
      const x = CX - half + Math.round(((index + 0.5) * half * 2) / columns) - 5
      pane(x, top + 8, 10, 11, { shutters: columns < 4 ? accent : undefined, box: box ? RAMPS.pink : undefined })
    }
  }
  const enter = (x: number, width = 12, height = 21) => door(art, x - Math.floor(width / 2), BASE - height, width, height, wood, look.wall === 'stucco' || look.wall === 'brick' ? RAMPS.cream : wood, look.arched)
  let entrance = 0
  let smoke: Building['smoke'] = null
  const vent = (x: number) => {
    if (!look.chimney || look.roof === 'flat' || look.roof === 'dome') return
    const y = peak - (look.roof === 'chalet' ? -4 : 6)
    chimney(art, x, y, 20, look.wall === 'brick' ? RAMPS.stone : RAMPS.brick)
    smoke = { x: x + 4 - CX, y: y - 4 - BASE }
  }

  if (kind === 'home') {
    vent(CX + Math.round(half * 0.42))
    if (tier <= 1) {
      entrance = -11
      enter(CX + entrance)
      pane(CX + 6, BASE - 21, 12, 11, { shutters: accent, box: RAMPS.red })
    } else {
      enter(CX, 13, 22)
      for (const side of [-1, 1]) pane(CX + side * Math.round(half * 0.6) - 6, BASE - 22, 12, 12, { shutters: accent, box: side < 0 ? RAMPS.red : RAMPS.gold })
      if (tier === 3) {
        upstairs(2, false)
        balcony(art, CX - 11, floor - 10, 22, wood)
        pane(CX - 5, top + 7, 10, 14)
      }
      climber(art, CX - half + 3, BASE - 4, wallHeight - 4, RAMPS.blossom, seed)
      lantern(art, glow, CX + 9, BASE - 25, RAMPS.gold)
    }
  } else if (kind === 'shop') {
    if (tier <= 1) {
      entrance = 17
      counter(art, glow, CX - 25, BASE - 24, 29, 13, wood, seed)
      awning(art, CX - 28, top + 2, 35, 8, accent)
      enter(CX + entrance)
      barrel(art, CX - half - 8, BASE - 11)
      crate(art, CX + half - 3, BASE - 10, RAMPS.leaf)
    } else {
      enter(CX, 14, 23)
      const wide = tier === 2 ? 20 : 24
      for (const side of [-1, 1]) pane(CX + side * Math.round(half * 0.58) - wide / 2, BASE - 20, wide, 14, { goods: seed + side * 7 + 40 })
      awning(art, CX - half + 5, floor + 4, half * 2 - 10, 8, accent)
      if (tier === 3) {
        upstairs(4, false)
        banner(art, CX, floor + 1, accent)
      }
      crate(art, CX - half + 1, BASE - 9, RAMPS.orange)
      crate(art, CX + half - 13, BASE - 9, RAMPS.red)
      for (const side of [-1, 1]) lantern(art, glow, CX + side * (half - 1) - 2, floor + 17, RAMPS.gold)
    }
    sign(art, CX + (tier <= 1 ? half - 4 : 16), top - (tier <= 1 ? 6 : -shape.upper + 1) + (tier <= 1 ? 0 : -12), 'shop', wood)
  } else if (kind === 'cafe') {
    vent(CX - Math.round(half * 0.5))
    if (tier <= 1) {
      entrance = 15
      counter(art, glow, CX - 21, BASE - 24, 24, 13, wood, seed + 5)
      awning(art, CX - 23, top + 2, 29, 8, accent)
      enter(CX + entrance)
    } else {
      entrance = -Math.round(half * 0.56)
      enter(CX + entrance, 13, 23)
      pane(CX - 6, BASE - 22, half - 2, 15)
      for (let x = 0; x < half - 2; x += 9) put(art, CX - 2 + x, BASE - 9, accent[4])
      awning(art, CX - 10, floor + 4, half + 6, 8, accent)
      lantern(art, glow, CX + entrance + 9, BASE - 26, RAMPS.gold)
      if (tier === 3) {
        upstairs(3, true)
        lights(art, glow, CX - half - 4, floor - 1, half * 2 + 8)
      }
    }
    sign(art, CX - half + (tier <= 1 ? -5 : 2), tier <= 1 ? top + 1 : floor - 8, 'cafe', wood)
  } else if (kind === 'welcome') {
    vent(CX + Math.round(half * 0.55))
    const flags = [accent, RAMPS.gold, RAMPS.cream]
    if (tier <= 1) {
      entrance = 10
      enter(CX + entrance)
      wallMap(art, CX - half + 6, BASE - 21, 20, 13, wood)
      bunting(art, CX - half + 1, top + 1, half * 2 - 2, flags)
      lantern(art, glow, CX + entrance + 9, BASE - 22, RAMPS.gold)
    } else {
      enter(CX, 14, 23)
      wallMap(art, CX - half + 8, BASE - 22, tier === 2 ? 20 : 26, 14, wood)
      pane(CX + 15, BASE - 22, tier === 2 ? 18 : 24, 13, { box: RAMPS.pink })
      bunting(art, CX - half + 2, floor + 2, half * 2 - 4, flags)
      for (const side of [-1, 1]) pot(art, CX + side * 13 - 4, BASE, side < 0 ? RAMPS.gold : RAMPS.red)
      if (tier === 3) {
        upstairs(4, false)
        for (const side of [-1, 1]) lantern(art, glow, CX + side * (half - 1) - 2, floor + 16, RAMPS.gold)
      }
    }
    sign(art, CX + entrance - 5, floor - 13, 'welcome', wood)
  } else if (kind === 'gym') {
    enter(CX, 14, 22)
    for (const side of [-1, 1]) pane(CX + side * 23 - 7, BASE - 21, 14, 12)
    dumbbellBoard(art, CX, BASE - 39, wood)
    punchingBag(art, CX + half + 14, BASE)
  } else {
    vent(CX + Math.round(half * 0.5))
    if (tier <= 1) bay(art, glow, CX - 21, BASE - 22, 36, 22, wood)
    else {
      bay(art, glow, CX - half + 7, BASE - 24, tier === 2 ? 40 : 46, 24, wood)
      entrance = Math.round(half * 0.32)
      enter(CX + entrance, 13, 22)
      pane(CX + half - 17, BASE - 21, 11, 12)
      if (tier === 3) { upstairs(4, false); clock(art, glow, CX, top + 13, wood) }
    }
    if (look.roof !== 'flat' && look.roof !== 'dome' && look.roof !== 'chalet' && tier === 2) dormer(art, glow, CX - 7, peak + 8, paint, tiles)
    sign(art, CX + half - (tier <= 1 ? 10 : 24), tier <= 1 ? top + 6 : floor - 7, 'workshop', wood)
  }

  outline(art, RAMPS.black[0], RAMPS.shingle[0])
  // Light the ground stays dark for: keep the glow inside the finished silhouette.
  for (let index = 0; index < glow.data.length; index += 1) if (art.data[index] === CLEAR) glow.data[index] = CLEAR
  keepVisibleGlow(art, glow)
  return { art, glow, anchor: { x: CX, y: BASE }, door: entrance, smoke, half, ridge: BASE - peak }
}

/** Glass can end up behind an awning or a sign; those pixels must not shine. */
function keepVisibleGlow(art: Sprite, glow: Sprite): void {
  const cloth = new Set<number>([...RAMPS.cream.slice(0, 5), ...RAMPS.black.slice(0, 2)])
  for (let index = 0; index < glow.data.length; index += 1)
    if (glow.data[index] !== CLEAR && cloth.has(art.data[index])) glow.data[index] = CLEAR
}

/** What it is stands over the door without a word: a board with a dumbbell. */
function dumbbellBoard(target: Sprite, x: number, y: number, wood: Ramp): void {
  rect(target, x - 31, y, 62, 15, wood[1]); rect(target, x - 30, y + 1, 60, 13, wood[3]); rect(target, x - 30, y + 1, 60, 1, wood[5]); rect(target, x - 28, y + 3, 56, 9, wood[2])
  rect(target, x - 10, y + 7, 20, 1, RAMPS.silver[5]); rect(target, x - 10, y + 8, 20, 1, RAMPS.silver[2])
  for (const side of [-1, 1]) for (const [far, tall] of [[11, 5], [12, 7], [13, 7], [14, 3]]) {
    const column = x + side * far - (side > 0 ? 1 : 0)
    rect(target, column, y + 8 - Math.ceil(tall / 2), 1, tall, RAMPS.red[far === 13 ? 2 : 4])
  }
}

/** A bag on a stand beside the house, which can be told from afar. */
function punchingBag(target: Sprite, x: number, ground: number): void {
  const steel = RAMPS.grey
  rect(target, x + 11, ground - 58, 4, 57, steel[2]); rect(target, x + 11, ground - 58, 1, 57, steel[4])
  rect(target, x - 7, ground - 58, 22, 3, steel[3]); rect(target, x - 7, ground - 58, 22, 1, steel[5]); rect(target, x + 5, ground - 3, 13, 3, steel[1])
  rect(target, x - 4, ground - 55, 1, 9, RAMPS.silver[2])
  for (let row = 0; row < 34; row += 1) for (let column = -6; column < 7; column += 1) {
    if ((row < 2 || row > 31) && Math.abs(column) > 4) continue
    put(target, x - 4 + column, ground - 46 + row, (row === 5 || row === 27 ? RAMPS.cream : RAMPS.red)[column < -2 ? 4 : column < 3 ? 3 : 2])
  }
}

function balcony(target: Sprite, x: number, y: number, width: number, wood: Ramp): void {
  for (let column = 0; column < width; column += 1) {
    put(target, x + column, y, wood[5])
    put(target, x + column, y + 1, wood[3])
    if (column % 3 === 0) for (let row = 2; row < 8; row += 1) put(target, x + column, y + row, wood[row < 3 ? 2 : 4])
    put(target, x + column, y + 8, wood[4])
    put(target, x + column, y + 9, wood[1])
  }
}

function banner(target: Sprite, x: number, y: number, cloth: Ramp): void {
  for (let row = 0; row < 15; row += 1) for (let column = -6; column < 7; column += 1) {
    if (row > 11 && Math.abs(column) < (row - 11) * 2) continue
    put(target, x + column, y - 20 + row, cloth[column === -6 || column === 6 ? 5 : column < -2 ? 4 : column > 3 ? 2 : 3])
  }
  for (const [dx, dy] of [[0, 3], [-1, 4], [1, 4], [0, 4], [-2, 5], [2, 5], [0, 5], [-1, 5], [1, 5], [0, 6], [-1, 6], [1, 6], [0, 7]]) put(target, x + dx, y - 20 + dy, RAMPS.gold[4])
}

function lights(target: Sprite, glow: Sprite, x: number, y: number, width: number): void {
  for (let column = 0; column < width; column += 1) {
    const sag = Math.round(Math.sin(((column % 26) / 26) * Math.PI) * 4)
    put(target, x + column, y + sag, RAMPS.black[1])
    if (column % 6 === 3) {
      const ramp = [RAMPS.gold, RAMPS.red, RAMPS.teal][Math.floor(column / 6) % 3]
      rect(target, x + column, y + sag + 1, 2, 2, ramp[4])
      rect(glow, x + column, y + sag + 1, 2, 2, ACCENTS.windowHot)
    }
  }
}

function clock(target: Sprite, glow: Sprite, x: number, y: number, wood: Ramp): void {
  disc(target, x, y, 7.4, 7.4, wood[1])
  disc(target, x, y, 6.4, 6.4, wood[4])
  disc(target, x, y, 5.2, 5.2, RAMPS.cream[5])
  disc(glow, x, y, 5.2, 5.2, ACCENTS.windowGlow)
  for (const [dx, dy] of [[0, -5], [5, 0], [0, 5], [-5, 0]]) put(target, x + dx, y + dy, RAMPS.black[1])
  line(target, x, y, x, y - 3, RAMPS.black[0])
  line(target, x, y, x + 2, y + 1, RAMPS.red[2])
}

/** A plot nobody has built on yet: weeds, stakes and a board waiting for a plan. */
export function vacantLot(seed: number, wood: Ramp): Building {
  const art = sprite(WIDTH, HEIGHT)
  const left = CX - 40
  for (let index = 0; index < 5; index += 1) {
    const x = left + index * 20
    const lean = Math.round((hash2(index, 1, seed) - 0.5) * 3)
    line(art, x, BASE - 2, x + lean, BASE - 13, wood[3])
    line(art, x + 1, BASE - 2, x + 1 + lean, BASE - 13, wood[1])
    put(art, x + lean, BASE - 14, wood[5])
    if (index < 4 && hash2(index, 2, seed) > 0.24) {
      for (let step = 0; step <= 20; step += 1) put(art, x + step, BASE - 9 + Math.round(Math.sin((step / 20) * Math.PI) * 3), RAMPS.cream[step % 3 === 0 ? 3 : 2])
    }
  }
  // The board: a drawing of a little house, no words needed.
  const board = { x: CX - 13, y: BASE - 32 }
  rect(art, board.x + 4, board.y + 16, 3, 16, wood[2]); rect(art, board.x + 20, board.y + 16, 3, 16, wood[1])
  rect(art, board.x, board.y, 27, 18, wood[2])
  rect(art, board.x + 1, board.y + 1, 25, 16, RAMPS.cream[4])
  rect(art, board.x + 1, board.y + 16, 25, 1, RAMPS.cream[2])
  for (let row = 0; row < 5; row += 1) rect(art, board.x + 13 - row - 1, board.y + 3 + row, row * 2 + 3, 1, RAMPS.red[3])
  rect(art, board.x + 9, board.y + 8, 9, 6, RAMPS.cobalt[4])
  rect(art, board.x + 12, board.y + 10, 3, 4, RAMPS.wood[3])
  outline(art, RAMPS.black[0], RAMPS.shingle[0])
  // Weeds go on last and unlined, so they stay soft against the grass.
  for (let index = 0; index < 46; index += 1) {
    const x = left + Math.round(hash2(index, 4, seed) * 82)
    const tall = 3 + Math.round(hash2(index, 5, seed) * 7)
    const y = BASE - 1 - Math.round(hash2(index, 6, seed) * 24)
    if (Math.abs(x - CX) < 15 && y < BASE - 10) continue
    line(art, x, y, x + Math.round((hash2(index, 7, seed) - 0.5) * 5), y - tall, RAMPS.leaf[1 + (index % 4)])
    if (index % 7 === 0) { put(art, x, y - tall - 1, RAMPS.gold[4]); put(art, x + 1, y - tall, RAMPS.gold[3]) }
  }
  return { art, glow: sprite(WIDTH, HEIGHT), anchor: { x: CX, y: BASE }, door: 0, smoke: null, half: 40, ridge: 0 }
}
