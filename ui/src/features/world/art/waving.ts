import { rod, type Hand, type Piece } from './holding-parts'
import { RAMPS, type Ramp } from './palette'
import { disc, outline, put, shade, sprite, stamp, type Sprite } from './pixels'
import { PORTRAIT_SIZE } from './portraits'

/** Raised arms: one with an open hand that waves, so that nobody can miss it, and one with the hand over the eyes, of whoever looks for
 * somebody. */

/** It leans so far out at each step, in degrees. */
const LEANS = [0, 8, 16, 24, 31] as const
export const WAVES = LEANS.length
/** Where the elbow is in a portrait, how far it is from there to the hand, and which part of the portrait the picture begins at. */
const [ELBOW, LONG, FROM] = [{ x: 57, y: 74 }, 45, { x: 36, y: 10 }] as const
const SIZE = { width: 62, height: 66 }

export function raised(side: Hand['side'], skin: Ramp, shirt: Ramp, step: number): Piece {
  const lean = LEANS[Math.max(0, Math.min(WAVES - 1, step))] * Math.PI / 180, art = sprite(SIZE.width, SIZE.height)
  const at = (far: number, turn = 0): [number, number] => [ELBOW.x - FROM.x + Math.sin(lean + turn) * far, ELBOW.y - FROM.y - Math.cos(lean + turn) * far]
  const piece = (paint: (part: Sprite) => void, edge: number) => { const part = sprite(SIZE.width, SIZE.height); paint(part); outline(part, RAMPS.black[0], edge); stamp(art, part, 0, 0) }
  const bare = (across: number) => skin[across > 0.1 ? 4 : across > -0.62 ? 3 : 2]
  const [px, py] = at(LONG)
  piece(part => {
    rod(part, at(14), at(LONG - 2), 3.8, 3.4, bare)
    // Four fingers and a thumb, which is on the side of the head.
    for (const [turn, long] of [[-0.52, 8], [-0.18, 9.6], [0.16, 9.4], [0.5, 8]] as const) rod(part, [px, py], [px + Math.sin(lean + turn) * long, py - Math.cos(lean + turn) * long], 1.7, 1.4, bare)
    rod(part, [px, py + 1], [px + Math.sin(lean - 1.35) * 7.4, py + 1 - Math.cos(lean - 1.35) * 7.4], 1.8, 1.4, bare)
    disc(part, px, py, 4.6, 4.6, skin[3]); disc(part, px - 1, py - 1, 3, 3, skin[4])
    for (const turn of [-0.3, 0.05, 0.4]) put(part, Math.round(px + Math.sin(lean + turn) * 5), Math.round(py - Math.cos(lean + turn) * 5), skin[2])
  }, skin[0])
  piece(part => rod(part, at(-4), at(22), 7, 5.4, (across, along) => along > 0.88 ? shade(shirt, 0.3) : shade(shirt, 0.58 + across * 0.3)), shirt[0])
  if (side === 'right') return { art, x: FROM.x, y: FROM.y }
  const other = sprite(SIZE.width, SIZE.height)
  art.data.forEach((tone, n) => { other.data[n - 2 * (n % SIZE.width) + SIZE.width - 1] = tone })
  return { art: other, x: PORTRAIT_SIZE - FROM.x - SIZE.width, y: FROM.y }
}

/** The hand lies over the brows, as it does when somebody looks far. */
export function seeking(skin: Ramp, shirt: Ramp): Piece {
  const art = sprite(60, 62), from = { x: 22, y: 14 }, bare = (across: number) => skin[across > 0.1 ? 4 : across > -0.5 ? 3 : 2]
  const piece = (paint: (part: Sprite) => void, edge: number) => { const part = sprite(art.width, art.height); paint(part); outline(part, RAMPS.black[0], edge); stamp(art, part, 0, 0) }
  const spot = (x: number, y: number): [number, number] => [x - from.x, y - from.y], sleeve = (across: number) => shade(shirt, 0.56 + across * 0.32)
  piece(part => rod(part, spot(55, 74), spot(68, 54), 6.6, 6, sleeve), shirt[0])
  piece(part => { rod(part, spot(58, 34), spot(48, 24), 3.6, 3.4, bare); rod(part, spot(48, 23.6), spot(29, 21.4), 3.6, 2.4, bare); rod(part, spot(46, 27), spot(40, 28.4), 1.6, 1.3, bare) }, skin[0])
  piece(part => rod(part, spot(68, 54), spot(58.4, 37), 6, 4.8, (across, along) => along > 0.88 ? shade(shirt, 0.3) : sleeve(across)), shirt[0])
  return { art, ...from }
}
