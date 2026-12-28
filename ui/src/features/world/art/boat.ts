import { CLEAR, RAMPS, type Color } from './palette'
import { PERSON, skelly, type Facing } from './people'
import { at, crop, fromRows, line, outline, put, rect, sprite, stamp, type Sprite } from './pixels'

/** Skelly's little boat, and he in it. He sits in the middle and paddles, on one side after the other. */

/** The picture of a boat, and the spot of it that lies on the water, below the middle of him. */
export const BOAT = { width: 38, height: 38, anchorX: 19, anchorY: 32 } as const
/** The blade goes in, along the side and out, and comes back through the air. */
export const STROKES = 4

const WOOD: Record<string, Color> = { l: RAMPS.wood[5], b: RAMPS.wood[4], m: RAMPS.wood[3], d: RAMPS.wood[2], k: RAMPS.wood[1] }
/** Where the part of it begins that is in front of him, in rows. */
const RIM = 25
const HULLS: Record<Facing, { behind: string[]; before: string[] }> = {
  side: {
    behind: [
      '.................................bb...',
      '...b............................bll...',
      '...bl..bbbbbbbbbbbbbbbbbbbbbb..bbm....',
      '...bmbbkkkkkkkkkkkkkkkkkkkkkkbbbmm....',
      '....bmkkkkkkkkkkkkkkkkkkkkkkkkbmm.....',
    ],
    before: [
      '....blllllllllllllllllllllllllbmm.....',
      '....mbbbbbbbbbbbbbbbbbbbbbbbbbmd......',
      '.....dddddddddddddddddddddddddd.......',
      '.....mbbbbbbbbbbbbbbbbbbbbbbbmd.......',
      '......mmmmmmmmmmmmmmmmmmmmmmd.........',
      '.......ddddddddddddddddddddd..........',
    ],
  },
  // The bow is what comes first.
  down: {
    behind: [
      '.............bbbbbbbbbbbb.............',
      '..........bbbkkkkkkkkkkkkbbb..........',
      '.........bbkkkkkkkkkkkkkkkkbb.........',
      '.........bkkkkkkkkkkkkkkkkkkb.........',
    ],
    before: [
      '.........lkkkkkkkkkkkkkkkkkkl.........',
      '.........blkkkkkkkkkkkkkkkklb.........',
      '.........mblkkkkkkkkkkkkkklbm.........',
      '..........mbllkkkkkkkkkkllbm..........',
      '..........dmbbllkkkkkkllbbmd..........',
      '...........dmmbbllllllbbmmd...........',
      '............ddmmmbllbmmmdd............',
      '..............ddmmllmmdd..............',
      '................ddbbdd................',
    ],
  },
  up: {
    behind: [
      '.................bbbb.................',
      '...............bbkkkkbb...............',
      '.............bbkkkkkkkkbb.............',
      '............bkkkkkkkkkkkkb............',
      '...........bkkkkkkkkkkkkkkb...........',
      '..........bkkkkkkkkkkkkkkkkb..........',
      '..........bkkkkkkkkkkkkkkkkb..........',
      '.........bkkkkkkkkkkkkkkkkkkb.........',
      '.........bkkkkkkkkkkkkkkkkkkb.........',
    ],
    before: [
      '.........llllllllllllllllllll.........',
      '.........mbbbbbbbbbbbbbbbbbbd.........',
      '.........mddddddddddddddddddd.........',
      '.........mbbbbbbbbbbbbbbbbbbd.........',
      '..........mmmmmmmmmmmmmmmmmd..........',
      '..........ddddddddddddddddd...........',
    ],
  },
}

type Spot = readonly [number, number]
/** From the upper end of the paddle to where its blade begins, for each part of a stroke. */
const PADDLES: Record<Facing, readonly (readonly [Spot, Spot])[]> = {
  side: [[[25, 17], [31, 28]], [[24, 16], [26, 29]], [[25, 17], [20, 29]], [[22, 20], [32, 17]]],
  down: [[[24, 18], [8, 27]], [[10, 21], [28, 19]], [[14, 18], [30, 27]], [[28, 21], [10, 19]]],
  up: [[[20, 19], [8, 26]], [[9, 20], [30, 20]], [[18, 19], [30, 26]], [[29, 20], [8, 20]]],
}
const [LEVER, BLADE, TIP] = [RAMPS.ochre[3], RAMPS.ochre[4], RAMPS.ochre[2]]
const FOAM = RAMPS.water[5]

const along = ([x1, y1]: Spot, [x2, y2]: Spot, share: number): Spot => [Math.round(x1 + (x2 - x1) * share), Math.round(y1 + (y2 - y1) * share)]

function paddle([from, to]: readonly [Spot, Spot]): Sprite {
  const art = sprite(BOAT.width, BOAT.height), long = Math.hypot(to[0] - from[0], to[1] - from[1]), steep = Math.abs(to[1] - from[1]) > Math.abs(to[0] - from[0])
  line(art, ...from, ...to, LEVER)
  for (let nth = -1; nth < 4; nth += 1) { const [x, y] = along(from, to, 1 + nth / long); rect(art, x, y, steep ? 2 : 1, steep ? 1 : 2, nth === 3 ? TIP : BLADE) }
  outline(art, RAMPS.black[0], RAMPS.shingle[0])
  return art
}
/** One of his arms, from the shoulder to the hand that holds the paddle. */
function arm(art: Sprite, shoulder: Spot, hand: Spot, light: number): void {
  line(art, shoulder[0], shoulder[1] + 1, hand[0], hand[1] + 1, RAMPS.indigo[light - 1]); line(art, ...shoulder, ...hand, RAMPS.indigo[light])
  rect(art, ...hand, 2, 2, RAMPS.teal[5]); put(art, hand[0] + 1, hand[1] + 1, RAMPS.teal[4])
}

/** The boat with nobody in it. */
export function boat(facing: Facing): Sprite {
  const { behind, before } = HULLS[facing], art = sprite(BOAT.width, BOAT.height)
  stamp(art, fromRows([...behind, ...before], WOOD), 0, RIM - behind.length)
  outline(art, RAMPS.black[0], RAMPS.shingle[0])
  return art
}
/** Only the part of it that is in front of whoever sits in it. */
export function boatside(facing: Facing): Sprite {
  const whole = boat(facing), art = sprite(BOAT.width, BOAT.height)
  stamp(art, crop(whole, 0, RIM, BOAT.width, BOAT.height - RIM), 0, RIM)
  return art
}
/** Where it touches the water there is foam, and not a dark line. */
function foamed(art: Sprite, facing: Facing, stroke: number): void {
  const hull = boat(facing)
  for (let x = 0; x < BOAT.width; x += 1) {
    let y = BOAT.height - 1
    while (y > RIM && at(hull, x, y) === CLEAR) y -= 1
    if (y > RIM + 3 && (x + stroke * 2) % 5 < 3) put(art, x, y, FOAM)
  }
}

/** He in his boat, at one part of a stroke. */
export function afloat(facing: Facing, stroke: number): Sprite {
  const art = boat(facing), side = facing === 'side', ends = PADDLES[facing][stroke], [from, to] = ends, oar = paddle(ends)
  if (facing === 'up') stamp(art, oar, 0, 0)
  // He leans into it, and back again.
  const lean = side ? [1, 0, -1, 0][stroke] : [-1, 0, 1, 0][stroke]
  stamp(art, crop(skelly(facing, 0), 0, 0, PERSON.width, 23), BOAT.anchorX - PERSON.anchorX - (side ? 2 : 0) + lean, 3)
  stamp(art, fromRows(HULLS[facing].before, WOOD), 0, RIM)
  foamed(art, facing, stroke)
  if (side) {
    stamp(art, oar, 0, 0)
    arm(art, [18 + lean, 20], along(from, to, 0.42), 3)
    arm(art, [19 + lean, 19], along(from, to, 0.04), 2)
  } else if (facing === 'down') {
    stamp(art, oar, 0, 0)
    const [left, right] = [[0.62, 0.1], [0.2, 0.7], [0.1, 0.62], [0.8, 0.25]][stroke]
    arm(art, [13 + lean, 20], along(from, to, left), 4)
    arm(art, [24 + lean, 20], along(from, to, right), 2)
  } else if (stroke % 2 === 0) {
    // The blade is on the near side of the edge.
    for (let y = RIM - 1; y < BOAT.height; y += 1) for (let x = 0; x < BOAT.width; x += 1) if (at(oar, x, y) !== CLEAR && (stroke === 0 ? x < 12 : x > 26)) put(art, x, y, at(oar, x, y))
  }
  if (side ? stroke < 3 : stroke % 2 === 0) { const [x, y] = along(from, to, 1 + 4 / Math.hypot(to[0] - from[0], to[1] - from[1])); for (const [dx, dy] of [[-2, 1], [-1, 1], [1, 2], [2, 1], [3, 0]]) put(art, x + dx, y + dy, FOAM) }
  return art
}
