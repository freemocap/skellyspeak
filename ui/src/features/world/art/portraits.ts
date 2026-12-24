import { hash2, noise2 } from '../../../domain/world/noise'
import type { PersonLook } from '../../../generated/contracts'
import { ACCENTS, CLEAR, RAMPS, mix, type Color, type Ramp } from './palette'
import { at, disc, outline, put, rect, shade, sprite, stamp, type Sprite } from './pixels'

/** Head and shoulders for the dialogue box, drawn from the same style as the
 * walking figure so nobody changes face when the conversation opens. */
export const PORTRAIT_SIZE = 64

export interface Expression { mouth: 'closed' | 'open' | 'wide'; blink: boolean }

const CX = 32
const HEAD = { top: 13, bottom: 47, half: 14.5 }

/** Half the width of the face at a row: round on top, tapering to a soft chin. */
function faceHalf(y: number): number {
  const t = (y - HEAD.top) / (HEAD.bottom - HEAD.top)
  if (t < 0 || t > 1) return 0
  return HEAD.half * (t < 0.5 ? Math.sqrt(Math.max(0, 1 - ((0.5 - t) / 0.5) ** 2.4)) : 1 - 0.62 * ((t - 0.5) / 0.5) ** 2.6)
}

function backdrop(target: Sprite, sky: Ramp): void {
  for (let y = 0; y < target.height; y += 1) for (let x = 0; x < target.width; x += 1) {
    const t = y / target.height + (((x + y) & 1) - 0.5) * 0.06
    put(target, x, y, t < 0.34 ? mix(sky[3], sky[4], 0.4) : t < 0.66 ? sky[4] : mix(sky[4], sky[5], 0.6))
  }
}

function shoulders(target: Sprite, style: PersonLook): void {
  const cloth = RAMPS[style.top]
  const skin = RAMPS[style.skin]
  for (let y = 42; y < 54; y += 1) for (let x = CX - 6; x < CX + 6; x += 1) put(target, x, y, skin[y < 49 ? 2 : x > CX + 1 ? 2 : 3])
  for (let y = 49; y < 64; y += 1) {
    const half = Math.min(29, 11 + Math.sqrt((y - 49) * 22))
    for (let x = -Math.round(half); x < half; x += 1) {
      const notch = 7 - (y - 49) * 1.1
      if (Math.abs(x + 0.5) < notch) continue
      const fold = noise2((x + 40) / 4, y / 9, 4) - 0.5
      put(target, CX + x, y, shade(cloth, 0.66 - (x / half) * 0.26 + fold * 0.34 - (y > 58 ? 0.06 : 0)))
    }
    const collar = Math.max(0, Math.round(7 - (y - 49) * 1.1))
    if (collar > 0) { put(target, CX - collar - 1, y, cloth[5]); put(target, CX + collar, y, cloth[1]); put(target, CX - collar - 2, y, cloth[4]) }
  }
  if (!style.apron) return
  const apron = RAMPS[style.apron]
  for (let y = 53; y < 64; y += 1) for (let x = -11; x < 11; x += 1) put(target, CX + x, y, apron[x > 6 ? 3 : y === 53 ? 5 : 4])
  for (let y = 50; y < 54; y += 1) for (const x of [-11, -10, 9, 10]) put(target, CX + x, y, apron[x < 0 ? 4 : 3])
}

function face(target: Sprite, style: PersonLook, expression: Expression): void {
  const skin = RAMPS[style.skin]
  const dark = style.skin === 'brown' || style.skin === 'deep'
  for (const side of [-1, 1]) { disc(target, CX + side * 14.6 - (side > 0 ? 1 : 0), 33, 3, 4, skin[side < 0 ? 3 : 2]); put(target, CX + side * 14 - (side > 0 ? 1 : 0), 33, skin[1]) }
  for (let y = HEAD.top; y <= HEAD.bottom; y += 1) {
    const half = faceHalf(y)
    for (let x = -Math.round(half); x < half; x += 1) {
      const across = x / HEAD.half
      const down = (y - HEAD.top) / (HEAD.bottom - HEAD.top)
      const light = 0.7 - Math.max(0, across - 0.42) * 0.76 + Math.max(0, -across - 0.1) * 0.12 - Math.max(0, down - 0.8) * 0.9
      put(target, CX + x, y, shade(skin, light))
    }
  }
  // Cheeks, nose and brow.
  const flush = mix(skin[3], RAMPS.rose[2], dark ? 0.34 : 0.4)
  for (const x of [-9, 8]) for (const [dx, dy] of [[-1, 0], [0, 0], [1, 0], [2, 0], [0, 1], [1, 1]]) put(target, CX + x + dx, 38 + dy, flush)
  rect(target, CX + 1, 33, 1, 4, skin[2]); rect(target, CX - 1, 37, 3, 1, skin[2]); put(target, CX - 1, 34, skin[5])
  for (const side of [-1, 1]) {
    const x = side < 0 ? CX - 10 : CX + 5
    const brow = RAMPS[style.hair][1]
    rect(target, x, 26, 5, 1, brow); put(target, side < 0 ? x : x + 4, 27, brow)
    if (expression.blink) { rect(target, x, 33, 5, 1, RAMPS.black[0]); put(target, side < 0 ? x - 1 : x + 5, 32, RAMPS.black[0]); continue }
    rect(target, x, 29, 5, 1, RAMPS.black[0]); put(target, side < 0 ? x - 1 : x + 5, 30, RAMPS.black[0])
    rect(target, x, 30, 5, 5, ACCENTS.white)
    const iris = RAMPS[style.skin === 'porcelain' ? 'teal' : 'wood']
    rect(target, x + 1, 30, 3, 5, iris[1]); rect(target, x + 1, 33, 3, 2, iris[3]); rect(target, x + 2, 31, 1, 2, RAMPS.black[0])
    put(target, x + 1, 30, ACCENTS.white); put(target, x + 1, 31, ACCENTS.white)
    rect(target, x + 1, 35, 3, 1, skin[2])
  }
  const lip = dark ? RAMPS.rose[1] : RAMPS.rose[2]
  if (expression.mouth === 'closed') { rect(target, CX - 3, 42, 7, 1, lip); put(target, CX - 4, 41, lip); put(target, CX + 4, 41, lip); rect(target, CX - 1, 43, 3, 1, skin[2]) }
  else {
    const tall = expression.mouth === 'wide' ? 5 : 3
    rect(target, CX - 3, 41, 7, 1, lip)
    rect(target, CX - 3, 41, 7, tall - 1, RAMPS.red[0]); rect(target, CX - 2, 41 + tall - 1, 5, 1, RAMPS.red[2]); rect(target, CX - 2, 41, 5, 1, ACCENTS.white)
    put(target, CX - 4, 41, lip); put(target, CX + 4, 41, lip)
  }
}

const isSkin = (tone: Color, style: PersonLook) => (RAMPS[style.skin] as readonly Color[]).includes(tone)

/** Strands follow the skull, with one band of shine across the crown. */
function strand(hair: Ramp, x: number, y: number, seed: number): Color {
  const across = (x - CX) / 17
  const flow = noise2(x / 1.5 + (y / 11) * across, y / 11, seed) - 0.5
  const band = Math.abs(y - (18 + across * across * 7)) < 1.6 && across < 0.45 ? 0.3 : 0
  return shade(hair, 0.52 - across * 0.24 + flow * 0.5 + band - Math.max(0, y - 34) * 0.008)
}

function hairBehind(target: Sprite, style: PersonLook, seed: number): void {
  if (style.headwear === 'scarf' || style.cut === 'shaved' || style.cut === 'short') return
  const hair = RAMPS[style.hair]
  const drop = style.cut === 'long' ? 60 : style.cut === 'bob' ? 46 : style.cut === 'curly' ? 44 : 34
  for (let y = 14; y < drop; y += 1) {
    const dome = y < 27 ? Math.sqrt(Math.max(0, 1 - ((27 - y) / 17) ** 2)) : 1
    const half = dome * (17.5 + (style.cut === 'long' ? Math.max(0, Math.min(3, (y - 20) * 0.12)) : 0)) - (y > drop - 4 ? (y - drop + 4) * 1.4 : 0)
    for (let x = -Math.round(half); x < half; x += 1) put(target, CX + x, y, shade(hair, 0.26 - (x / half) * 0.14 + (noise2((x + 40) / 1.6, y / 14, seed) - 0.5) * 0.4))
  }
  if (style.cut === 'bun') { disc(target, CX, 6, 7.4, 6.4, hair[2]); disc(target, CX - 1, 5, 5.6, 4.6, hair[3]); disc(target, CX - 2.4, 3.6, 2.6, 1.6, hair[5]) }
}

function hairFront(target: Sprite, style: PersonLook, seed: number): void {
  if (style.headwear === 'scarf') return
  const hair = RAMPS[style.hair]
  if (style.cut === 'shaved') {
    for (let y = 10; y < 22; y += 1) for (let x = -14; x < 14; x += 1) if ((x / 15) ** 2 + ((y - 24) / 13.5) ** 2 < 1 && y < 17 + Math.abs(x) * 0.34) put(target, CX + x, y, shade(hair, 0.42 - (x / 15) * 0.2 + (hash2(x, y, seed) - 0.5) * 0.3))
    return
  }
  // A parting to one side; the fringe falls away from it.
  const part = -5
  for (let y = 7; y < 36; y += 1) for (let x = -18; x < 18; x += 1) {
    const dome = (x / 17.4) ** 2 + ((y - 24) / 16.5) ** 2
    if (y < 24 && dome > 1) continue
    const from = Math.abs(x - part)
    const fringe = 17.5 + (x < part ? from * 0.62 : from * 0.26) + Math.sin(x * 1.15) * 1.1 + (x > 9 ? (x - 9) * 1.4 : 0)
    const side = style.cut === 'short' ? 31 : 40
    const temple = Math.abs(x + 0.5) > 13.2 && y < side
    if (y < fringe || temple) if (y < 24 || Math.abs(x + 0.5) < 17.6) put(target, CX + x, y, strand(hair, CX + x, y, seed))
  }
  for (let x = -12; x < 12; x += 1) for (let y = 16; y < 32; y += 1) {
    // Shade falls from the fringe on to the forehead.
    if (isSkin(at(target, CX + x, y), style) && (hair as readonly Color[]).includes(at(target, CX + x, y - 1))) put(target, CX + x, y, RAMPS[style.skin][2])
  }
  if (style.cut === 'curly') for (let index = 0; index < 26; index += 1) {
    const turn = Math.PI * (0.94 + (index / 25) * 1.12)
    const reach = 17 + hash2(index, 3, seed) * 3
    const x = CX + Math.cos(turn) * reach
    const y = 25 + Math.sin(turn) * reach * 0.98
    disc(target, x, y, 3.8, 3.6, hair[2]); disc(target, x - 0.8, y - 0.8, 2.6, 2.4, hair[3]); put(target, Math.round(x) - 2, Math.round(y) - 2, hair[5])
  }
  if (style.cut === 'braids') for (const side of [-1, 1]) for (let y = 36; y < 63; y += 1) {
    const link = Math.floor((y - 36) / 5)
    const inLink = (y - 36) % 5
    const half = inLink === 4 ? 2 : 3.6
    for (let x = -Math.round(half); x < half; x += 1) put(target, CX + side * 17 + x, y, shade(hair, 0.62 - (x / 4) * 0.3 - (inLink === 4 ? 0.4 : 0) + (link % 2 ? 0.1 : 0)))
  }
}

function extras(target: Sprite, style: PersonLook, seed: number): void {
  const hair = RAMPS[style.hair]
  if (style.beard) {
    for (let y = 35; y < 52; y += 1) for (let x = -14; x < 14; x += 1) {
      const jaw = Math.abs(x + 0.5) <= Math.max(faceHalf(Math.min(y, HEAD.bottom)) + 0.6, y > 46 ? 9 - (y - 46) * 1.3 : 0)
      const inner = Math.abs(x + 0.5) < 10.5 && y < 39
      const mouth = Math.abs(x) < 5 && y > 39 && y < 45
      if (!jaw || inner || mouth) continue
      put(target, CX + x, y, shade(hair, 0.52 - (x / 14) * 0.24 + (noise2((x + 30) / 1.3, y / 5, seed + 3) - 0.5) * 0.56))
    }
    rect(target, CX - 5, 39, 11, 2, hair[3]); rect(target, CX - 5, 39, 5, 1, hair[4])
  }
  if (style.glasses) for (const x of [CX - 12, CX + 3]) {
    for (let column = 0; column < 9; column += 1) for (const y of [28, 36]) if (column > 0 && column < 8) put(target, x + column, y, RAMPS.black[1])
    for (let y = 29; y < 36; y += 1) for (const column of [0, 8]) put(target, x + column, y, RAMPS.black[1])
    put(target, x + 2, 30, ACCENTS.glassShine); put(target, x + 3, 29, ACCENTS.glassShine)
    rect(target, CX - 3, 31, 6, 1, RAMPS.black[1])
  }
}

function hat(target: Sprite, style: PersonLook, seed: number): void {
  const band = RAMPS[style.top]
  if (style.headwear === 'straw') {
    const straw = RAMPS.thatch
    for (let y = 1; y < 15; y += 1) { const half = 13 + (y - 1) * 0.18 - (y < 3 ? (3 - y) * 2.4 : 0); for (let x = -Math.round(half); x < half; x += 1) put(target, CX + x, y, y > 10 ? band[x < 0 ? 3 : 2] : shade(straw, 0.72 - (x / 14) * 0.22 + ((x + y * 2 + 60) % 4 === 0 ? -0.16 : 0))) }
    for (let x = -29; x < 29; x += 1) { const dip = Math.round((x / 29) ** 2 * 4); for (let y = 0; y < 5; y += 1) put(target, CX + x, 14 + y + dip, y === 4 ? straw[1] : shade(straw, 0.8 - (x / 29) * 0.2 - y * 0.07 - ((x + y + 60) % 5 === 0 ? 0.18 : 0))) }
    for (let x = -13; x < 13; x += 1) for (let y = 20; y < 25; y += 1) if (at(target, CX + x, y) !== CLEAR) put(target, CX + x, y, mix(at(target, CX + x, y), RAMPS.black[0], 0.24))
  } else if (style.headwear === 'cap' || style.headwear === 'beret') {
    const wide = style.headwear === 'beret'
    for (let y = wide ? 3 : 5; y < 17; y += 1) for (let x = -20; x < 20; x += 1) {
      const lean = wide ? 3 : 0
      if (((x - lean) / (wide ? 19 : 17)) ** 2 + ((y - 16) / (wide ? 12.5 : 11.5)) ** 2 > 1) continue
      put(target, CX + x, y, shade(band, 0.66 - (x / 19) * 0.28 + (noise2((x + 40) / 5, y / 4, seed) - 0.5) * 0.2))
    }
    rect(target, CX - 16, 16, 32, 2, band[1])
    if (wide) rect(target, CX + 2, 1, 2, 3, band[2]); else for (let x = -15; x < 17; x += 1) for (let y = 0; y < 3; y += 1) put(target, CX + x, 18 + y, band[y === 0 ? 3 : 1])
  } else if (style.headwear === 'scarf') {
    const cloth = RAMPS[style.bottom]
    for (let y = 6; y < 64; y += 1) for (let x = -20; x < 20; x += 1) {
      const outer = y < 26 ? (x / 18.6) ** 2 + ((y - 26) / 19.5) ** 2 <= 1 : Math.abs(x + 0.5) < 18.6 + (y > 46 ? (y - 46) * 0.7 : 0)
      const opening = y > 17 && y < 49 && Math.abs(x + 0.5) < Math.min(13.4, faceHalf(y) + (y < 24 ? -2 + (y - 17) * 0.4 : 0))
      if (!outer || opening || (y > 56 && Math.abs(x) > 16)) continue
      const fold = noise2((x + 40) / 3.4 + y / 9, y / 12, seed + 8) - 0.5
      put(target, CX + x, y, shade(cloth, 0.62 - (x / 19) * 0.26 + fold * 0.5 - (y > 44 && y < 50 ? 0.16 : 0)))
    }
  }
}

/** `cutOut` leaves away the sky behind them, for somebody who stands in a room. */
export function portrait(style: PersonLook, expression: Expression, seed: number, cutOut = false): Sprite {
  const figure = sprite(PORTRAIT_SIZE, PORTRAIT_SIZE)
  hairBehind(figure, style, seed)
  shoulders(figure, style)
  face(figure, style, expression)
  extras(figure, style, seed)
  hairFront(figure, style, seed)
  hat(figure, style, seed)
  outline(figure, RAMPS.black[0], RAMPS.shingle[0])
  if (cutOut) return figure
  const picture = sprite(PORTRAIT_SIZE, PORTRAIT_SIZE)
  backdrop(picture, RAMPS.sky)
  stamp(picture, figure, 0, 0)
  return picture
}
