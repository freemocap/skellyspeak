import { hash2, noise2 } from '../../../domain/world/noise'
import type { LocationRole, RegionLook } from '../../../generated/contracts'
import { building } from './buildings'
import { plant } from './flora'
import { crop as sprouts, noticeBoard, trellis } from './furniture'
import { awning, barrel, bunting, crate, lantern, pot, wallMap, window } from './openings'
import { ACCENTS, RAMPS, color, mix, type Ramp } from './palette'
import { crop, disc, glaze, line, outline, put, rect, shade, sprite, stamp, type Sprite } from './pixels'
import { buildingLook } from './stage'
import { footing, wall } from './walls'

/** Where somebody is when you talk with them: what is behind them, and what stands between
 * you, drawn from the same walls, windows and goods as the village outside.
 *
 * Narrow places cut off both sides, so everything that matters is in the middle: whoever
 * it is at SEAT, and to the right of them what the place is known for. On both SIDEs of that
 * the walls, the sky and the counter go on, for places that are wider. */
const SIDE = 45
export const ROOM = { width: 240 + 2 * SIDE, height: 76, table: 60 } as const
export const SEAT = SIDE + 40
/** Where something asked for is put down in front of the learner. */
export const SPOT = { x: SIDE + 142, y: ROOM.table - 19 } as const

export interface RoomArt { back: Sprite; front: Sprite }

export interface RoomPlan {
  look: RegionLook
  seed: number
  night: boolean
  /** Pictures of what is for sale, for a shop. */
  goods: readonly Sprite[]
}

const { width: WIDE, height: H, table: TABLE } = ROOM
const W = WIDE - 2 * SIDE
/** The part of the middle that shows on the narrowest screens. */
const RIGHT = { from: 112, to: 206 }

export function shelf(art: Sprite, left: number, y: number, width: number, wood: Ramp): void {
  rect(art, left, y, width, 3, wood[4]); rect(art, left, y, width, 1, wood[5]); rect(art, left, y + 2, width, 1, wood[1])
  for (let x = left; x < left + width; x += 1) { glaze(art, x, y + 3, ACCENTS.deepShadow); glaze(art, x, y + 4, ACCENTS.shadow) }
  for (const x of [left + 5, left + width - 8]) { rect(art, x, y + 3, 3, 4, wood[3]); rect(art, x + 2, y + 3, 1, 4, wood[1]) }
}

/** A table or counter across the front, planked, with a cloth over the middle of it. */
function counter(front: Sprite, wood: Ramp, cloth: Ramp | null): void {
  rect(front, 0, TABLE, WIDE, 4, wood[4]); rect(front, 0, TABLE, WIDE, 1, wood[5]); rect(front, 0, TABLE + 4, WIDE, 1, wood[1])
  for (let x = 0; x < WIDE; x += 1) for (let y = TABLE + 5; y < H; y += 1) {
    const plank = Math.floor(x / 15)
    put(front, x, y, x % 15 === 14 ? wood[1] : shade(wood, 0.5 + hash2(plank, 3) * 0.2 + (x % 15 === 0 ? 0.14 : 0) - (y - TABLE) * 0.014))
  }
  if (!cloth) return
  for (let x = SIDE + 84; x < SIDE + 214; x += 1) {
    const hem = H - 5 + Math.round(Math.sin(x / 4) * 1.2)
    for (let y = TABLE; y < hem; y += 1) {
      const stripe = y > hem - 4 && y < hem - 1
      put(front, x, y, stripe ? RAMPS.cream[4] : y < TABLE + 4 ? cloth[y === TABLE ? 5 : 4] : shade(cloth, 0.6 + Math.sin(x / 5) * 0.16))
    }
  }
}

function sky(art: Sprite, night: boolean, seed: number): void {
  const tones = night ? RAMPS.indigo : RAMPS.sky
  for (let y = 0; y < TABLE + 4; y += 1) for (let x = 0; x < WIDE; x += 1) {
    const t = y / TABLE + (((x + y) & 1) - 0.5) * 0.05
    put(art, x, y, night ? mix(tones[0], tones[2], Math.min(1, t)) : t < 0.36 ? mix(tones[3], tones[4], 0.5) : t < 0.7 ? tones[4] : mix(tones[4], tones[5], 0.7))
    if (night && y < 40 && hash2(x, y, seed) > 0.994) put(art, x, y, RAMPS.cream[5])
  }
  if (night) return
  for (const [cx, cy, reach] of [[26, 13, 15], [150, 8, 12], [214, 17, 17]]) for (let y = -4; y < 4; y += 1) for (let x = -reach; x < reach; x += 1) {
    if ((x / reach) ** 2 + (y / 4) ** 2 < 0.7 + noise2((x + cx) / 5, y / 3, seed) * 0.5 && cy + y >= 0) put(art, SIDE + cx + x, cy + y, y > 1 ? RAMPS.sky[5] : RAMPS.white[5])
  }
}

function hills(art: Sprite, look: RegionLook, seed: number): void {
  const far = RAMPS[look.grass === 'sand' ? 'dry' : look.grass]
  for (let x = 0; x < WIDE; x += 1) {
    const back = 34 + Math.round(noise2(x / 34, 1, seed) * 14)
    const near = 44 + Math.round(noise2(x / 22, 5, seed + 3) * 10)
    for (let y = back; y < TABLE + 4; y += 1) put(art, x, y, y < near ? mix(far[3], RAMPS.sky[4], 0.42) : shade(far, 0.62 + (noise2(x / 5, y / 3, seed) - 0.5) * 0.3))
  }
}

/** The room itself: the walls of the houses here, seen from inside. */
function indoors(art: Sprite, { look, seed }: RoomPlan): void {
  const frame = RAMPS[look.frame]
  wall(art, 0, 0, WIDE, TABLE + 4, look.wall === 'lattice' ? 'stucco' : look.wall, RAMPS[look.paints[0]], frame, seed, 9)
  rect(art, 0, 0, WIDE, 3, frame[2]); rect(art, 0, 3, WIDE, 1, frame[4]); rect(art, 0, 4, WIDE, 1, frame[1])
}

/** A window from inside, with curtains and whatever the sky is doing. */
export function lookout(art: Sprite, x: number, y: number, width: number, height: number, { look, night }: RoomPlan, cloth: Ramp): void {
  window(art, sprite(art.width, art.height), { x, y, width, height, frame: RAMPS[look.frame], arched: look.arched })
  for (let row = y; row < y + height; row += 1) for (let column = x; column < x + width; column += 1) {
    const tone = art.data[row * art.width + column]
    if (night && (tone === ACCENTS.glassDay || tone === ACCENTS.glassShine || tone === ACCENTS.glassDark)) put(art, column, row, hash2(column, row, 5) > 0.97 ? RAMPS.cream[5] : RAMPS.indigo[1])
    const drape = Math.min(column - x, x + width - 1 - column)
    if (drape < 5 - Math.sin(((row - y) / height) * Math.PI) * 2.4) put(art, column, row, shade(cloth, 0.72 - (drape % 3) * 0.2))
  }
  rect(art, x - 3, y - 3, width + 6, 2, RAMPS[look.frame][3]); rect(art, x - 3, y - 3, width + 6, 1, RAMPS[look.frame][5])
}

type Draw = (art: RoomArt, plan: RoomPlan, accent: Ramp, second: Ramp, wood: Ramp) => void
/** `around` goes from one side to the other. `inside` is what stands in the middle, and it
 * counts from the middle's own left. */
interface Place { around: Draw; inside: Draw }

const shop: Place = { around({ back, front }, plan, accent, second, wood) {
  indoors(back, plan)
  awning(back, 0, 0, WIDE, 8, accent)
  counter(front, wood, second)
}, inside({ back, front }, plan, _accent, _second, wood) {
  shelf(back, RIGHT.from - 4, 43, RIGHT.to - RIGHT.from + 8, wood)
  plan.goods.slice(-4).forEach((picture, index) => stamp(back, picture, RIGHT.from + index * 24, 20))
  crate(back, 2, 49, RAMPS.orange); crate(back, 17, 49, RAMPS.leaf); crate(back, 9, 39, RAMPS.red); barrel(back, 30, 48)
  // A brass scale, always on the counter.
  rect(front, 217, TABLE - 3, 13, 3, RAMPS.gold[2]); rect(front, 223, TABLE - 16, 2, 13, RAMPS.gold[3]); line(front, 214, TABLE - 14, 233, TABLE - 17, RAMPS.gold[4])
  for (const [x, y] of [[214, TABLE - 9], [233, TABLE - 12]]) { line(front, x, y - 4, x, y, RAMPS.gold[1]); rect(front, x - 4, y, 9, 2, RAMPS.gold[4]) }
} }

const welcome: Place = { around({ back, front }, plan, accent, second, wood) {
  indoors(back, plan)
  bunting(back, 0, 6, WIDE, [accent, RAMPS.gold, second])
  counter(front, wood, null)
}, inside({ back, front }, plan, accent, second, wood) {
  wallMap(back, RIGHT.from + 6, 16, 50, 31, wood)
  for (const [x, y, roof] of [[128, 24, accent], [141, 21, second], [152, 27, accent], [134, 38, second]] as const) { rect(back, x, y + 2, 5, 3, RAMPS.cream[5]); rect(back, x - 1, y, 7, 2, roof[3]); put(back, x + 2, y + 4, RAMPS.wood[1]) }
  for (const [x, y] of [[121, 31], [147, 36], [160, 37], [156, 20]]) { disc(back, x, y, 2, 2, RAMPS.leaf[2]); put(back, x - 1, y - 1, RAMPS.leaf[4]) }
  lookout(back, 7, 17, 22, 28, plan, second)
  shelf(back, 180, 40, 46, wood)
  ;[accent, RAMPS.cream, second, RAMPS.gold, RAMPS.leaf, RAMPS.cream, accent].forEach((cover, index) => {
    const tall = 11 + (index % 3) * 2
    rect(back, 183 + index * 6, 40 - tall, 5, tall, cover[3]); rect(back, 183 + index * 6, 40 - tall, 1, tall, cover[5]); rect(back, 184 + index * 6, 43 - tall, 3, 1, RAMPS.cream[5])
  })
  // The book everybody signs, a bell, and a small flag.
  rect(front, 126, TABLE - 3, 30, 4, RAMPS.cream[5]); rect(front, 126, TABLE, 30, 1, RAMPS.cream[2]); rect(front, 140, TABLE - 4, 2, 5, RAMPS.cream[3])
  for (const x of [129, 144]) for (const y of [2, 0]) rect(front, x, TABLE - y - 1, 9 - y, 1, RAMPS.indigo[3])
  disc(front, 176, TABLE - 3, 6, 5, RAMPS.gold[3]); disc(front, 174.6, TABLE - 4.4, 2.6, 2, RAMPS.gold[5]); rect(front, 169, TABLE - 1, 15, 2, RAMPS.gold[1]); rect(front, 175, TABLE - 10, 3, 2, RAMPS.gold[4])
  rect(front, 203, TABLE - 22, 1, 22, RAMPS.silver[3]); for (let y = 0; y < 9; y += 1) for (let x = 0; x < 14; x += 1) put(front, 204 + x, TABLE - 21 + y + Math.round(Math.sin(x / 3)), y < 3 ? accent[3] : y < 6 ? RAMPS.cream[5] : second[3])
} }

const home: Place = { around({ back, front }, plan, accent, _second, wood) {
  indoors(back, plan)
  counter(front, wood, accent)
}, inside({ back, front }, plan, accent, second) {
  lookout(back, RIGHT.from + 4, 12, 34, 34, plan, accent)
  for (const [x, y, w, h, tones] of [[162, 13, 19, 15, RAMPS.meadow], [187, 11, 13, 17, RAMPS.sky], [165, 34, 13, 12, RAMPS.rose]] as const) {
    rect(back, x - 2, y - 2, w + 4, h + 4, RAMPS.gold[2]); rect(back, x - 2, y - 2, w + 4, 1, RAMPS.gold[4]); rect(back, x, y, w, h, tones[4])
    rect(back, x, y + Math.round(h * 0.6), w, Math.ceil(h * 0.4), tones[3]); disc(back, x + w * 0.62, y + h * 0.4, 2.4, 2.4, RAMPS.cream[5])
  }
  stamp(back, plant('bush', plan.seed, 0.7), 206, 40)
  barrel(back, 8, 48)
  teapot(front, 128, TABLE + 1, second)
  for (const x of [158, 178]) mug(front, x, TABLE + 1, RAMPS.white)
} }

const cafe: Place = { around({ back, front }, plan, _accent, second, wood) {
  indoors(back, plan)
  counter(front, wood, second)
}, inside({ back, front }, plan, accent, second, wood) {
  shelf(back, RIGHT.from, 26, 54, wood); shelf(back, RIGHT.from, 47, 54, wood)
  for (let index = 0; index < 5; index += 1) mug(back, RIGHT.from + 3 + index * 10, 26, [RAMPS.white, second, RAMPS.cream, accent, RAMPS.white][index])
  ;[RAMPS.wood, RAMPS.orange, RAMPS.leaf, RAMPS.red].forEach((fill, index) => {
    const x = RIGHT.from + 4 + index * 13
    rect(back, x, 35, 10, 12, ACCENTS.glassShine); rect(back, x + 1, 38, 8, 9, fill[3]); rect(back, x + 1, 38, 8, 1, fill[5]); rect(back, x, 33, 10, 2, RAMPS.wood[2]); rect(back, x + 1, 36, 1, 10, ACCENTS.white)
  })
  // What there is today, in chalk.
  rect(back, 174, 12, 32, 36, wood[2]); rect(back, 176, 14, 28, 32, RAMPS.black[1])
  disc(back, 190, 21, 5, 3.4, RAMPS.cream[3]); disc(back, 190, 21, 3.4, 2, RAMPS.black[1])
  for (const [y, long] of [[29, 18], [34, 13], [39, 20]]) { rect(back, 179, y, long, 1, RAMPS.cream[3]); rect(back, 200, y, 2, 1, RAMPS.gold[3]) }
  for (const x of [22, 106]) lantern(back, sprite(W, H), x, 7, second)
  stamp(back, plant('bush', plan.seed + 2, 0.8), 2, 40)
  mug(front, 132, TABLE + 1, RAMPS.white)
  for (const [x, y] of [[135, 12], [137, 15], [135, 18], [139, 13], [141, 16]]) put(front, x, TABLE - y, RAMPS.white[4])
  rect(front, 156, TABLE - 2, 26, 3, RAMPS.white[4]); rect(front, 156, TABLE, 26, 1, RAMPS.white[2])
  for (const x of [161, 169, 177]) { disc(front, x, TABLE - 5, 3.6, 3, RAMPS.ochre[3]); disc(front, x - 1, TABLE - 6, 1.8, 1.2, RAMPS.ochre[5]) }
} }

/** A table in the café, seen by somebody who stands in front of it. */
const table: Place = { around({ back, front }, plan, _accent, second, wood) {
  indoors(back, plan)
  counter(front, wood, second)
}, inside({ back, front }, plan, accent, second) {
  lookout(back, RIGHT.from + 2, 12, 42, 34, plan, accent)
  for (const x of [22, 176]) lantern(back, sprite(W, H), x, 7, second)
  stamp(back, plant('bush', plan.seed + 2, 0.8), 190, 40)
  mug(front, 122, TABLE + 1, RAMPS.white)
  for (const [x, y] of [[125, 12], [127, 15], [125, 18], [129, 13], [131, 16]]) put(front, x, TABLE - y, RAMPS.white[4])
  pot(front, 158, TABLE + 1, accent)
} }

const workshop: Place = { around({ back, front }, plan, _accent, _second, wood) {
  wall(back, 0, 0, WIDE, TABLE + 4, 'boards', RAMPS.wood, wood, plan.seed, 10)
  rect(back, 0, 0, WIDE, 3, wood[1])
  counter(front, RAMPS.wood, null)
}, inside({ back, front }, plan, accent, second, wood) {
  lookout(back, 7, 15, 22, 28, plan, accent)
  // Every tool on its own nail.
  const steel = RAMPS.silver
  rect(back, 120, 14, 4, 26, RAMPS.wood[5]); rect(back, 123, 14, 1, 26, RAMPS.wood[2]); rect(back, 114, 11, 16, 7, steel[3]); rect(back, 114, 11, 16, 1, steel[5]); rect(back, 114, 17, 16, 1, steel[1])
  for (let x = 0; x < 30; x += 1) { const deep = 11 - Math.round(x * 0.24); rect(back, 138 + x, 15, 1, deep, steel[x % 7 === 0 ? 4 : 3]); if (x % 3 !== 2) put(back, 138 + x, 15 + deep, steel[2]) }
  rect(back, 132, 13, 8, 13, RAMPS.wood[4]); rect(back, 134, 16, 4, 6, RAMPS.wood[1]); rect(back, 132, 13, 8, 1, RAMPS.wood[5])
  rect(back, 178, 14, 3, 24, steel[2]); rect(back, 178, 14, 1, 24, steel[4]); disc(back, 179.5, 13, 4.4, 4, steel[3]); rect(back, 178, 8, 3, 5, RAMPS.wood[2])
  shelf(back, 138, 45, 74, wood)
  ;[accent, RAMPS.gold, second, RAMPS.leaf, RAMPS.cobalt].forEach((paint, index) => {
    const x = 142 + index * 14
    rect(back, x, 35, 10, 10, steel[3]); rect(back, x, 35, 2, 10, steel[5]); rect(back, x, 38, 10, 4, paint[3]); rect(back, x, 34, 10, 2, paint[4])
  })
  rect(front, 120, TABLE - 4, 52, 4, RAMPS.wood[5]); rect(front, 120, TABLE - 1, 52, 1, RAMPS.wood[2]); for (let x = 124; x < 170; x += 7) put(front, x, TABLE - 3, RAMPS.wood[3])
  for (const [x, y] of [[180, 1], [184, 2], [188, 1], [192, 1], [186, 3], [114, 1], [110, 1]]) rect(front, x, TABLE - y, 3, 1, RAMPS.wood[5])
} }

const garden: Place = { around({ back, front }, plan, _accent, _second, wood) {
  sky(back, plan.night, plan.seed); hills(back, plan.look, plan.seed)
  const tree = plant('citrus', plan.seed, 1)
  stamp(back, tree, SIDE + 132 - (tree.width >> 1), 66 - tree.height)
  const arch = trellis(RAMPS.pink)
  stamp(back, arch.art, SIDE + 164, 65 - arch.art.height)
  const other = plant(plan.look.trees[0], plan.seed + 9, 0.9)
  for (const x of [14, 250]) stamp(back, other, SIDE + x - (other.width >> 1), 68 - other.height)
  if (plan.night) darken(back)
  // Raised beds, some of it ready to pick.
  for (const [x, kind, stage] of [[-38, 2, 3], [-18, 3, 2], [2, 0, 2], [22, 1, 3], [106, 1, 3], [128, 0, 2], [149, 0, 3], [171, 3, 2], [212, 2, 3], [234, 1, 3], [256, 0, 2]]) stamp(front, sprouts(kind, stage).art, SIDE + x, TABLE - 18)
  counter(front, wood, null)
  for (let x = 0; x < WIDE; x += 1) for (let y = TABLE; y < TABLE + 3; y += 1) put(front, x, y, RAMPS.dirt[hash2(x, y, 3) > 0.6 ? 2 : 1])
}, inside({ front }, _plan, accent) {
  pot(front, 196, H - 6, accent)
} }

const plaza: Place = { around({ back, front }, plan) {
  sky(back, plan.night, plan.seed); hills(back, plan.look, plan.seed)
  ;[[14, 0], [196, 1]].forEach(([x, order]) => {
    const house = building('home', 1, buildingLook(plan.look, 'home', order), plan.seed + order)
    stamp(back, house.art, SIDE + x - house.anchor.x, TABLE + 8 - house.anchor.y)
  })
  if (plan.night) darken(back)
  footing(front, 0, TABLE, WIDE, H - TABLE, plan.seed)
  rect(front, 0, TABLE, WIDE, 3, RAMPS[plan.look.stone][4]); rect(front, 0, TABLE, WIDE, 1, RAMPS[plan.look.stone][5]); rect(front, 0, TABLE + 3, WIDE, 1, RAMPS[plan.look.stone][1])
}, inside({ back, front }, _plan, accent, second) {
  const board = noticeBoard()
  stamp(back, board.art, 128, TABLE + 1 - board.art.height)
  pot(front, 176, TABLE + 2, accent); pot(front, 189, TABLE + 2, second); pot(front, 106, TABLE + 2, second)
} }

function darken(art: Sprite): void {
  const dusk = color('141a4a', 118)
  for (let y = 0; y < art.height; y += 1) for (let x = 0; x < art.width; x += 1) glaze(art, x, y, dusk)
}

export function mug(art: Sprite, x: number, foot: number, clay: Ramp): void {
  rect(art, x, foot - 7, 7, 7, clay[3]); rect(art, x, foot - 7, 2, 7, clay[5]); rect(art, x + 6, foot - 7, 1, 7, clay[2]); rect(art, x, foot - 1, 7, 1, clay[1])
  rect(art, x + 1, foot - 7, 5, 1, RAMPS.wood[2]); for (const [dx, dy] of [[7, -6], [8, -5], [8, -4], [7, -3]]) put(art, x + dx, foot + dy, clay[2])
}

export function teapot(art: Sprite, x: number, foot: number, clay: Ramp): void {
  for (let y = -11; y < 0; y += 1) for (let dx = -9; dx < 9; dx += 1) if ((dx / 9) ** 2 + ((y + 5.5) / 6) ** 2 < 1) put(art, x + 9 + dx, foot + y, shade(clay, 0.78 - (dx / 9) * 0.3 - (y + 11) * 0.03))
  line(art, x + 17, foot - 5, x + 22, foot - 11, clay[3]); line(art, x + 17, foot - 4, x + 23, foot - 11, clay[2])
  for (const [dx, dy] of [[-1, -9], [-2, -8], [-3, -7], [-3, -5], [-2, -4], [-3, -6]]) put(art, x + dx, foot + dy, clay[2])
  rect(art, x + 5, foot - 12, 8, 1, clay[1]); rect(art, x + 8, foot - 15, 2, 3, RAMPS.gold[4])
}

const camp: Place = { around({ back, front }, plan) {
  sky(back, plan.night, plan.seed); hills(back, plan.look, plan.seed)
  const treeKind = plan.look.trees[0] ?? 'oak'
  const secondTree = plan.look.trees[1] ?? treeKind
  const leftTree = plant(treeKind, plan.seed + 3, 0.92)
  const rightTree = plant(secondTree, plan.seed + 11, 0.96)
  stamp(back, leftTree, SIDE + 10 - (leftTree.width >> 1), TABLE + 6 - leftTree.height)
  stamp(back, rightTree, SIDE + 216 - (rightTree.width >> 1), TABLE + 5 - rightTree.height)
  stamp(back, plant('bush', plan.seed + 5, 0.85), SIDE + 138, TABLE - 12)
  stamp(back, plant('bush', plan.seed + 8, 0.78), SIDE + 174, TABLE - 10)
  if (plan.night) darken(back)
  const turf = RAMPS[plan.look.grass]
  const soil = RAMPS.dirt
  for (let y = TABLE; y < H; y += 1) {
    for (let x = 0; x < WIDE; x += 1) {
      const topBand = y < TABLE + 4
      const n = hash2(x, y, plan.seed + 17)
      const tone = topBand
        ? (y === TABLE ? turf[4] : n > 0.65 ? turf[3] : turf[2])
        : (n > 0.78 ? soil[3] : n < 0.25 ? soil[1] : soil[2])
      put(front, x, y, tone)
    }
  }
}, inside({ back, front }, plan) {
  const shrub = plant(plan.look.shrubs[0] ?? 'bush', plan.seed + 19, 0.8)
  stamp(back, shrub, 118, TABLE - shrub.height + 4)
  const stone = RAMPS[plan.look.stone]
  disc(front, 168, TABLE + 1, 6, 3.5, stone[3])
  disc(front, 167, TABLE, 3.5, 2, stone[4])
  disc(front, 180, TABLE + 2, 4, 2.4, stone[2])
} }

const ROOMS: Record<LocationRole | 'table', Place> = { welcome, plaza, shop, home, cafe, table, workshop, garden, camp, lot: plaza, gym: plaza }

export function room(role: LocationRole | 'table', plan: RoomPlan): RoomArt {
  const { look } = plan
  const paints = [RAMPS[look.accents[0]], RAMPS[look.accents[look.accents.length - 1]], RAMPS[look.frame]] as const
  const { around, inside } = ROOMS[role]
  const art = { back: sprite(WIDE, H), front: sprite(WIDE, H) }
  around(art, plan, ...paints)
  const middle = { back: crop(art.back, SIDE, 0, W, H), front: crop(art.front, SIDE, 0, W, H) }
  inside(middle, plan, ...paints)
  stamp(art.back, middle.back, SIDE, 0)
  stamp(art.front, middle.front, SIDE, 0)
  // What stands in front is cut out against what is behind it.
  outline(art.front, RAMPS.black[0], RAMPS.shingle[0])
  return art
}
