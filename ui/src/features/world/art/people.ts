import type { PersonLook } from '../../../generated/contracts'
import { ACCENTS, CLEAR, RAMPS, type Color, type Ramp } from './palette'
import { at, outline, put, rect, sprite, type Sprite } from './pixels'

/** Which way somebody is walking. Left is the right-facing drawing mirrored. */
export type Facing = 'down' | 'up' | 'side'

export const PERSON = { width: 20, height: 30, anchorX: 10, anchorY: 28 } as const
/** Two standing poses and two strides, played in order while walking. */
export const WALK_FRAMES = 4

const CX = 10

/** Rows of [start, end) spans, so a rounded shape is one short table. */
const spans = (target: Sprite, top: number, rows: readonly (readonly [number, number])[], tone: (x: number, y: number, from: number, to: number) => Color) =>
  rows.forEach(([from, to], y) => { for (let x = from; x < to; x += 1) put(target, x, top + y, tone(x, y, from, to)) })

const HEAD_FRONT = [[6, 14], [5, 15], [5, 15], [5, 15], [5, 15], [5, 15], [5, 15], [6, 14], [7, 13]] as const
const HEAD_SIDE = [[6, 14], [5, 15], [5, 15], [5, 15], [5, 15], [5, 16], [5, 15], [6, 14], [7, 13]] as const

function legs(target: Sprite, facing: Facing, frame: number, top: number, cloth: Ramp, skin: Ramp, shoe: Ramp, skirt: boolean): void {
  const stride = frame === 1 ? 1 : frame === 3 ? -1 : 0
  const leg = (x: number, lift: number, near: boolean) => {
    for (let y = 0; y < 5 - lift; y += 1) {
      const bare = skirt && y < 4 - lift
      const ramp = y === 4 - lift ? shoe : bare ? skin : cloth
      put(target, x, top + y, ramp[near ? 3 : 2]); put(target, x + 1, top + y, ramp[near ? 3 : 2]); put(target, x + 2, top + y, ramp[near ? 2 : 1])
    }
  }
  if (facing === 'side') {
    leg(CX - 2 - stride * 2, stride === 0 ? 0 : 1, false)
    leg(CX - 1 + stride * 2, 0, true)
    return
  }
  leg(CX - 4, stride > 0 ? 1 : 0, true)
  leg(CX + 1, stride < 0 ? 1 : 0, true)
}

function torso(target: Sprite, facing: Facing, frame: number, top: number, style: PersonLook): void {
  const cloth = RAMPS[style.top]
  const lower = RAMPS[style.bottom]
  const skin = RAMPS[style.skin]
  const swing = frame === 1 ? 1 : frame === 3 ? -1 : 0
  const side = facing === 'side'
  const [from, to] = side ? [CX - 3, CX + 3] : [CX - 4, CX + 4]
  for (let y = 0; y < 8; y += 1) for (let x = from; x < to; x += 1) {
    const across = (x - from) / (to - from)
    put(target, x, top + y, cloth[across < 0.3 ? 4 : across > 0.74 ? 2 : 3])
  }
  if (style.skirt) for (let y = 0; y < 5; y += 1) {
    const flare = Math.floor(y / 2) + 1
    for (let x = from - flare + 1; x < to + flare - 1; x += 1) put(target, x, top + 6 + y, lower[y === 4 ? 1 : (x + y) % 4 === 0 ? 2 : x < CX - 1 ? 4 : 3])
  } else rect(target, from, top + 7, to - from, 1, lower[2])
  if (style.apron && facing !== 'up') {
    const apron = RAMPS[style.apron]
    const start = side ? CX : CX - 3
    const width = side ? 3 : 6
    for (let y = 2; y < 10; y += 1) for (let x = start; x < start + width; x += 1) put(target, x, top + y, apron[y === 9 ? 2 : x === start + width - 1 ? 3 : 4])
    if (!side) { put(target, CX - 3, top + 1, apron[3]); put(target, CX + 2, top + 1, apron[3]) }
    rect(target, start, top + 6, width, 1, apron[2])
  }
  if (style.apron && facing === 'up') { rect(target, from, top + 5, to - from, 1, RAMPS[style.apron][3]); rect(target, CX - 1, top + 5, 2, 3, RAMPS[style.apron][4]) }
  // Arms swing opposite the legs.
  const arm = (x: number, reach: number, shade: number) => {
    for (let y = 0; y < 5 + reach; y += 1) { put(target, x, top + 1 + y, cloth[shade]); put(target, x + 1, top + 1 + y, cloth[Math.max(1, shade - 1)]) }
    put(target, x, top + 6 + reach, skin[3]); put(target, x + 1, top + 6 + reach, skin[2])
  }
  if (side) {
    const x = CX - 1 + swing * 2
    arm(x, 0, 2)
  } else {
    arm(from - 2, swing > 0 ? 0 : swing < 0 ? -1 : 0, 4)
    arm(to, swing < 0 ? 0 : swing > 0 ? -1 : 0, 2)
  }
}

function head(target: Sprite, facing: Facing, top: number, style: PersonLook): void {
  const skin = RAMPS[style.skin]
  const hair = RAMPS[style.hair]
  const rows = facing === 'side' ? HEAD_SIDE : HEAD_FRONT
  spans(target, top, rows, (x, y, from, to) => skin[x === to - 1 || y > 7 ? 2 : x < from + 3 && y < 5 ? 4 : 3])
  const lock = (x: number, y: number, light: number) => put(target, x, top + y, hair[light])
  const crown = (depth: number) => {
    for (let y = -2; y < depth; y += 1) {
      const inset = y === -2 ? 3 : y === -1 ? 1 : 0
      for (let x = 4 + inset; x < 16 - inset; x += 1) {
        const shine = y === 0 && x > 6 && x < 11
        lock(x, y, shine ? 5 : x < 8 ? 4 : x > 12 ? 2 : 3)
      }
    }
  }
  if (style.headwear === 'scarf') {
    // Hair stays covered; only the face below is drawn.
  } else if (facing === 'up') {
    if (style.cut === 'shaved') { for (let y = -1; y < 5; y += 1) for (let x = 5; x < 15; x += 1) if (y >= 0 || (x > 6 && x < 13)) lock(x, y, x < 8 ? 3 : 2) } else {
      crown(8)
      for (let x = 5; x < 15; x += 1) lock(x, 7, 2)
      if (style.cut === 'long') for (let y = 8; y < 13; y += 1) for (let x = 5; x < 15; x += 1) lock(x, y, y === 12 ? 1 : (x + y) % 3 === 0 ? 2 : 3)
      if (style.cut === 'bob') for (let x = 4; x < 16; x += 1) { lock(x, 8, 2); lock(x, 9, 1) }
      if (style.cut === 'braids') for (const x of [6, 12]) for (let y = 8; y < 15; y += 1) { lock(x, y, y % 2 ? 4 : 2); lock(x + 1, y, y % 2 ? 2 : 3) }
    }
  } else if (facing === 'side') {
    if (style.cut === 'shaved') { for (let x = 6; x < 13; x += 1) { lock(x, -1, 3); lock(x, 0, 2) } for (let y = 0; y < 5; y += 1) lock(5, y, 2) } else {
      crown(2)
      for (let y = 2; y < 8; y += 1) for (let x = 4; x < (y < 4 ? 10 : 8); x += 1) lock(x, y, x < 6 ? 3 : 2)
      lock(13, 2, 3); lock(14, 2, 2); lock(12, 2, 4)
      if (style.cut === 'long') for (let y = 8; y < 13; y += 1) for (let x = 4; x < 8; x += 1) lock(x, y, y === 12 ? 1 : x < 6 ? 3 : 2)
      if (style.cut === 'bob') for (let y = 8; y < 10; y += 1) for (let x = 4; x < 9; x += 1) lock(x, y, y === 9 ? 1 : 2)
      if (style.cut === 'braids') for (let y = 8; y < 15; y += 1) { lock(5, y, y % 2 ? 4 : 2); lock(6, y, y % 2 ? 2 : 3) }
    }
  } else {
    if (style.cut === 'shaved') for (let x = 6; x < 14; x += 1) { lock(x, -1, x < 9 ? 3 : 2); if (x < 8 || x > 11) lock(x, 0, 2) } else {
      crown(2)
      // A parted fringe, then sides down to the ear, jaw or shoulder.
      for (let x = 5; x < 15; x += 1) if (x < 9 || x > 11) lock(x, 2, x < 9 ? 4 : 2)
      lock(5, 3, 3); lock(6, 3, 3); lock(14, 3, 2); lock(13, 3, 2)
      const length = style.cut === 'long' || style.cut === 'braids' ? 9 : style.cut === 'bob' ? 8 : 5
      for (let y = 3; y < length; y += 1) { lock(4, y, 3); lock(15, y, 1); if (length > 6 && y > 6) { lock(5, y, 2); lock(14, y, 1) } }
      if (style.cut === 'long') for (let y = 9; y < 12; y += 1) { lock(4, y, 2); lock(5, y, 2); lock(14, y, 1); lock(15, y, 1) }
      if (style.cut === 'braids') for (let y = 9; y < 15; y += 1) for (const x of [4, 14]) { lock(x, y, y % 2 ? 4 : 2); lock(x + 1, y, y % 2 ? 2 : 3) }
    }
  }
  if (facing === 'side') {
    put(target, 13, top + 5, RAMPS.black[0]); put(target, 13, top + 6, RAMPS.black[1])
    put(target, 11, top + 7, skin[1])
    if (style.glasses) { rect(target, 12, top + 4, 3, 1, RAMPS.black[2]); put(target, 12, top + 5, ACCENTS.glassShine); rect(target, 8, top + 5, 4, 1, RAMPS.black[2]) }
    if (style.beard) for (let x = 8; x < 15; x += 1) { lock(x, 7, 3); if (x < 14) lock(x, 8, 2) }
  } else if (facing === 'down') {
    for (const x of [7, 12]) { put(target, x, top + 5, RAMPS.black[0]); put(target, x, top + 6, RAMPS.black[1]) }
    const dark = style.skin === 'brown' || style.skin === 'deep'
    put(target, 6, top + 7, dark ? skin[4] : RAMPS.rose[3]); put(target, 13, top + 7, dark ? skin[2] : RAMPS.rose[3])
    put(target, 9, top + 7, skin[1]); put(target, 10, top + 7, skin[1])
    if (style.glasses) {
      for (const x of [6, 11]) { rect(target, x, top + 4, 3, 1, RAMPS.black[2]); rect(target, x, top + 7, 3, 1, RAMPS.black[2]); put(target, x - 1, top + 5, RAMPS.black[2]); put(target, x, top + 5, ACCENTS.glassShine) }
      rect(target, 9, top + 5, 2, 1, RAMPS.black[2])
    }
    if (style.beard) { for (let x = 6; x < 14; x += 1) { lock(x, 8, x < 9 ? 3 : 2); if (x > 6 && x < 13) lock(x, 9, 2) } lock(5, 6, 2); lock(5, 7, 2); lock(14, 6, 1); lock(14, 7, 1); for (let x = 8; x < 12; x += 1) lock(x, 6, 3) }
  }
  if (style.cut === 'curly' && style.headwear !== 'scarf') curls(target, top, hair, facing)
  if (style.cut === 'bun' && style.headwear === 'none') {
    const x = facing === 'side' ? 4 : CX - 3
    const y = facing === 'side' ? -2 : -5
    for (const [dx, dy, tone] of [[1, 0, 4], [2, 0, 4], [3, 0, 3], [0, 1, 4], [1, 1, 5], [2, 1, 4], [3, 1, 3], [4, 1, 2], [0, 2, 3], [1, 2, 3], [2, 2, 3], [3, 2, 2], [4, 2, 2]] as const) lock(x + dx, y + dy, tone)
  }
  wear(target, facing, top, style)
}

function curls(target: Sprite, top: number, hair: Ramp, facing: Facing): void {
  const ring = facing === 'side'
    ? [[4, 0], [3, 2], [3, 5], [5, -2], [8, -3], [11, -3], [14, -1], [4, 7]]
    : [[4, 0], [3, 3], [4, 6], [6, -2], [9, -3], [12, -2], [15, 0], [15, 3], [15, 6]]
  for (const [x, y] of ring) for (const [dx, dy, tone] of [[0, 0, 4], [1, 0, 3], [0, 1, 3], [1, 1, 2]] as const) {
    if (at(target, x + dx, top + y + dy) !== CLEAR && !(hair as readonly Color[]).includes(at(target, x + dx, top + y + dy))) continue
    put(target, x + dx, top + y + dy, hair[tone])
  }
}

function wear(target: Sprite, facing: Facing, top: number, style: PersonLook): void {
  const cloth = RAMPS[style.headwear === 'straw' ? 'thatch' : style.headwear === 'scarf' ? style.bottom : style.top]
  const band = RAMPS[style.top]
  if (style.headwear === 'straw') {
    for (let x = 5; x < 15; x += 1) for (let y = -4; y < 0; y += 1) if (y > -4 || (x > 5 && x < 14)) put(target, x, top + y, y === -1 ? band[2] : cloth[x < 9 ? 5 : x > 12 ? 3 : 4])
    for (let x = 2; x < 18; x += 1) { put(target, x, top, cloth[x < 9 ? 5 : 4]); if (x > 2 && x < 17) put(target, x, top + 1, cloth[2]) }
  } else if (style.headwear === 'cap' || style.headwear === 'beret') {
    const wide = style.headwear === 'beret' ? 1 : 0
    for (let y = -3; y < 1; y += 1) for (let x = 5 - wide + (y === -3 ? 2 : 0); x < 15 + wide - (y === -3 ? 2 : 0); x += 1) put(target, x, top + y, cloth[x < 9 ? 4 : x > 12 ? 2 : 3])
    if (style.headwear === 'cap' && facing !== 'up') for (let x = facing === 'side' ? 13 : 5; x < (facing === 'side' ? 18 : 15); x += 1) put(target, x, top + 1, cloth[2])
    if (style.headwear === 'beret') put(target, CX, top - 4, cloth[2])
  } else if (style.headwear === 'scarf') {
    for (let y = -2; y < 2; y += 1) for (let x = 4 + (y === -2 ? 2 : 0); x < 16 - (y === -2 ? 2 : 0); x += 1) put(target, x, top + y, cloth[x < 8 ? 4 : x > 12 ? 2 : 3])
    const drape = facing === 'up' ? [4, 16] : facing === 'side' ? [4, 9] : [4, 6]
    for (let y = 2; y < 10; y += 1) {
      for (let x = drape[0]; x < drape[1]; x += 1) put(target, x, top + y, cloth[x < 8 ? 3 : 2])
      if (facing === 'down') { put(target, 14, top + y, cloth[2]); put(target, 15, top + y, cloth[1]) }
    }
    if (facing !== 'up') for (let x = 6; x < 14; x += 1) put(target, x, top + 9, cloth[x < 9 ? 4 : 2])
  }
}

export function person(style: PersonLook, facing: Facing, frame: number): Sprite {
  const art = sprite(PERSON.width, PERSON.height)
  const bob = frame % 2 === 1 ? -1 : 0
  legs(art, facing, frame, 22, RAMPS[style.bottom], RAMPS[style.skin], RAMPS.shingle, style.skirt)
  torso(art, facing, frame, 14 + bob, style)
  head(art, facing, 6 + bob, style)
  outline(art, RAMPS.black[0], RAMPS.shingle[0])
  return art
}

/** Somebody on a chair at a table to their right: at rest with a hand on it, or drinking. */
export function seated(style: PersonLook, drinks: boolean): Sprite {
  const art = sprite(PERSON.width, PERSON.height)
  const [cloth, sleeve, skin] = [RAMPS[style.bottom], RAMPS[style.top], RAMPS[style.skin]]
  const [face, top] = [9, 17]
  // Knees under the table, and one foot in front of the other.
  const lap = style.skirt ? 4 : 3
  for (let x = CX - 3; x < CX + 5; x += 1) for (let y = 0; y < lap; y += 1) put(art, x, top + 6 + y, cloth[y === 0 ? 4 : y === lap - 1 ? 1 : 3])
  for (const [x, near] of [[CX - 1, false], [CX + 3, true]] as const) for (let y = 0; y < 3; y += 1) rect(art, x, top + 8 + y, 2, 1, y === 2 ? RAMPS.shingle[near ? 3 : 2] : (style.skirt ? skin : cloth)[near ? 3 : 2])
  for (let y = 0; y < 7; y += 1) for (let x = CX - 3; x < CX + 3; x += 1) put(art, x, top + y, sleeve[x < CX - 1 ? 4 : x > CX + 1 ? 2 : 3])
  if (style.apron) for (let y = 2; y < 7; y += 1) rect(art, CX, top + y, 3, 1, RAMPS[style.apron][4])
  head(art, 'side', face, style)
  const arm = drinks ? [[-1, 2], [0, 2], [1, 1], [2, 1], [3, 0], [4, -1]] : [[-1, 2], [0, 3], [1, 4], [2, 4], [3, 4], [4, 4]]
  for (const [x, y] of arm) { put(art, CX + x, top + y, sleeve[2]); put(art, CX + x, top + y + 1, sleeve[1]) }
  const [handX, handY] = drinks ? [CX + 5, top - 2] : [CX + 5, top + 4]
  rect(art, handX, handY, 2, 2, skin[3]); put(art, handX + 1, handY + 1, skin[2])
  if (drinks) { rect(art, CX + 5, face + 5, 4, 3, RAMPS.white[4]); rect(art, CX + 5, face + 5, 4, 1, RAMPS.white[2]); put(art, CX + 9, face + 6, RAMPS.white[3]) }
  outline(art, RAMPS.black[0], RAMPS.shingle[0])
  return art
}

const STAR = [[0, -1], [-1, 0], [0, 0], [1, 0], [0, 1]] as const

/** The learner's own figure: the little skull from the app icon, out for a walk. */
export function skelly(facing: Facing, frame: number): Sprite {
  const art = sprite(PERSON.width, PERSON.height)
  const bone = RAMPS.teal
  const bob = frame % 2 === 1 ? -1 : 0
  const stride = frame === 1 ? 1 : frame === 3 ? -1 : 0
  const side = facing === 'side'
  // Legs: thin bones with round feet.
  const shin = (x: number, lift: number, near: boolean) => {
    for (let y = 0; y < 4 - lift; y += 1) { put(art, x, 22 + y, bone[near ? 5 : 3]); put(art, x + 1, 22 + y, bone[near ? 4 : 2]) }
    rect(art, x - (side ? 0 : 1), 26 - lift, 3, 1, bone[near ? 5 : 3])
  }
  if (side) { shin(CX - 2 - stride * 2, stride ? 1 : 0, false); shin(CX - 1 + stride * 2, 0, true) } else { shin(CX - 3, stride > 0 ? 1 : 0, true); shin(CX + 1, stride < 0 ? 1 : 0, true) }
  const top = 15 + bob
  // An explorer's coat, open over the ribs.
  const coat = RAMPS.indigo
  const [from, to] = side ? [CX - 3, CX + 3] : [CX - 4, CX + 4]
  for (let y = 0; y < 8; y += 1) for (let x = from; x < to; x += 1) put(art, x, top + y, coat[x < from + 2 ? 4 : x > to - 3 ? 2 : 3])
  if (facing === 'down') for (let y = 1; y < 7; y += 1) for (let x = CX - 2; x < CX + 2; x += 1) put(art, x, top + y, y % 2 ? bone[x < CX ? 5 : 4] : RAMPS.black[1])
  if (facing === 'down') { rect(art, CX - 3, top + 1, 1, 6, coat[5]); rect(art, CX + 2, top + 1, 1, 6, coat[1]) }
  if (facing === 'up') { rect(art, CX - 3, top, 6, 7, RAMPS.wood[3]); rect(art, CX - 3, top, 6, 2, RAMPS.wood[4]); rect(art, CX - 3, top + 6, 6, 1, RAMPS.wood[1]); rect(art, CX - 1, top + 2, 2, 2, RAMPS.gold[3]) }
  if (side) { rect(art, CX - 6, top, 3, 7, RAMPS.wood[3]); rect(art, CX - 6, top, 3, 2, RAMPS.wood[4]); rect(art, CX - 6, top + 6, 3, 1, RAMPS.wood[1]) }
  const arm = (x: number, reach: number, near: number) => {
    for (let y = 0; y < 5 + reach; y += 1) { put(art, x, top + 1 + y, coat[near]); put(art, x + 1, top + 1 + y, coat[near - 1]) }
    put(art, x, top + 6 + reach, bone[5]); put(art, x + 1, top + 6 + reach, bone[4])
  }
  if (side) arm(CX - 1 + stride * 2, 0, 2)
  else { arm(from - 2, stride < 0 ? -1 : 0, 4); arm(to, stride > 0 ? -1 : 0, 2) }
  // A red scarf, the same red as the star.
  const scarf = RAMPS.red
  rect(art, side ? CX - 4 : CX - 5, top - 1, side ? 8 : 10, 2, scarf[3]); rect(art, side ? CX - 4 : CX - 5, top - 1, 4, 1, scarf[4]); rect(art, CX + 1, top, 3, 1, scarf[2])
  if (facing === 'down') { rect(art, CX - 4, top + 1, 2, 3, scarf[3]); put(art, CX - 4, top + 3, scarf[2]) } else {
    const flap = stride === 0 ? 0 : 1
    rect(art, side ? CX - 7 : CX + 2, top + flap, side ? 3 : 2, side ? 2 : 4, scarf[2]); if (side && flap) rect(art, CX - 9, top + 2, 3, 2, scarf[2])
  }
  skull(art, facing, 4 + bob)
  outline(art, RAMPS.black[0], bone[0])
  return art
}

function skull(target: Sprite, facing: Facing, top: number): void {
  const bone = RAMPS.teal
  const rows = [[7, 13], [5, 15], [4, 16], [4, 16], [4, 16], [4, 16], [4, 16], [5, 15], [6, 14], [6, 14]] as const
  spans(target, top, rows, (x, y, from, to) => {
    if (facing === 'up') return bone[x < from + 3 && y < 6 ? 5 : x > to - 3 || y > 7 ? 3 : 4]
    return bone[x < from + 4 && y < 5 ? 5 : x > to - 3 || y > 8 ? 3 : 4]
  })
  if (facing === 'up') { for (const [x, y] of [[9, 3], [10, 4], [9, 5], [11, 5]]) put(target, x, top + y, bone[3]); return }
  const eye = facing === 'side' ? [9, 14] : [7, 12]
  // One plain socket and one star.
  rect(target, eye[1] - 1, top + 4, 3, 3, RAMPS.black[0]); put(target, eye[1], top + 4, RAMPS.black[2])
  for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) put(target, eye[0] + dx, top + 5 + dy, RAMPS.black[0])
  for (const [dx, dy] of STAR) put(target, eye[0] + dx, top + 5 + dy, dy < 0 || dx < 0 ? ACCENTS.starLight : ACCENTS.star)
  put(target, eye[0], top + 3, ACCENTS.star); put(target, eye[0] - 2, top + 5, ACCENTS.star); put(target, eye[0] + 2, top + 5, ACCENTS.star)
  const nose = facing === 'side' ? 12 : 9
  put(target, nose, top + 7, RAMPS.black[1]); if (facing === 'down') put(target, nose + 1, top + 7, RAMPS.black[1])
  for (let x = facing === 'side' ? 9 : 7; x < (facing === 'side' ? 14 : 13); x += 1) put(target, x, top + 9, x % 2 ? bone[1] : bone[5])
}
