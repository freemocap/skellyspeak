import { ELBOWS, SCARLET as RED, ball, made, rod, twoTone, type Held } from './holding-parts'
import { RAMPS, type Ramp } from './palette'
import { disc, line, put, rect, shade, type Sprite } from './pixels'

/** What there is to eat and to drink, a little larger than life. */

const { cream: CREAM, white: WHITE, pink: PINK, gold: GOLD, ochre: CRUST, wood: WOOD, mint: MINT, cobalt: BLUE } = RAMPS

/** A large cup with a blue band around it. It is held at one side, so that it steams beside the face and not before it. */
export function cup(frame: number): Held {
  const art = made(32, 36, (piece, whole) => {
    piece(part => { for (let turn = -1.5; turn < 1.6; turn += 0.05) disc(part, 22 + Math.cos(turn) * 5.4, 25 + Math.sin(turn) * 5.6, 1.5, 1.5, WHITE[turn < 0 ? 4 : 2]) })
    piece(part => {
      for (let y = 16; y < 36; y += 1) {
        const half = y < 30 ? 10 : 10 - ((y - 30) / 6) ** 2 * 3, tones = y > 22 && y < 28 ? BLUE : WHITE
        for (let x = Math.ceil(12 - half); x <= 12 + half; x += 1) put(part, x, y, shade(tones, 0.94 - (x - 2) / 20 * 0.56))
      }
      disc(part, 12, 16, 10, 2.8, WHITE[5])
    })
    disc(whole, 12, 16.4, 8.4, 1.8, WOOD[1]); disc(whole, 11, 16.8, 5.6, 1, WOOD[3])
    for (const [x, late] of [[5, 0], [11, 3]] as const) for (let up = 0; up < 13; up += 1) {
      const aside = Math.round(Math.sin((up + frame * 1.5 + late) * 0.75) * 1.5)
      if ((up + frame * 2 + late) % 8 < 6) rect(whole, x + aside, 14 - up, up > 9 ? 1 : 2, 1, WHITE[up > 7 ? 4 : 5])
    }
  })
  return { before: [{ art, x: 5, y: 30 }], hands: [{ side: 'left', grip: 'side', x: 7, y: 60, from: [0, 74] }, { side: 'right', grip: 'fist', x: 33, y: 58, from: [52, 72] }] }
}

/** A long loaf with cuts in its crust. */
export function bread(): Held {
  const art = made(48, 26, (piece, whole) => {
    piece(part => rod(part, [9, 17], [39, 9.4], 7.4, 6.8, (light, along) => shade(CRUST, 0.46 + light * 0.44 - Math.abs(along - 0.5) * 0.16)), WOOD[0])
    for (const x of [12, 20, 28, 36]) {
      const y = 15.8 - (x - 9) * 0.25
      ;[CRUST[1], CREAM[5], CREAM[4], CRUST[2]].forEach((tone, thick) => line(whole, x - 2 + thick, Math.round(y - 4.6), x + 1 + thick, Math.round(y + 2.6), tone))
    }
    for (const [x, y] of [[7, 12], [16, 11], [24, 8], [32, 6], [39, 5]] as const) { put(whole, x, y, CREAM[5]); put(whole, x + 1, y, CREAM[4]) }
  })
  return { before: [{ art, x: 8, y: 39 }], hands: [{ side: 'left', grip: 'side', x: 14, y: 60, from: ELBOWS.left }, { side: 'right', grip: 'side', x: 48, y: 55, from: ELBOWS.right }] }
}

/** So far icing has run down at each place, over and over. */
const RUNS = [0, 1, 2, 2, 1, 0, 0, 2, 3, 3, 2, 0]
/** With icing and cherries on a plate, and a candle that burns at each side. */
export function cake(frame: number): Held {
  const art = made(46, 32, piece => {
    for (const [nth, x] of [9, 34].entries()) {
      const lean = [0, 1, 0, -1][(frame + nth) % 4]
      piece(part => { rect(part, x, 6, 3, 7, BLUE[4]); rect(part, x, 7, 3, 1, WHITE[5]); rect(part, x, 10, 3, 1, WHITE[5]) })
      piece(part => { disc(part, x + 1 + lean * 0.4, 3.4, 1.6, 2.2, GOLD[3]); put(part, x + 1 + lean, 1, GOLD[4]); rect(part, x + 1, 4, 1, 2, GOLD[5]) }, RED[1])
    }
    piece(part => rod(part, [5, 25], [40, 25], 2.2, 2.2, twoTone(WHITE[5], WHITE[3])))
    piece(part => {
      for (let y = 13; y < 24; y += 1) for (let x = 7; x < 39; x += 1) put(part, x, y, shade(y === 19 || y === 20 ? RED : CRUST, 0.86 - (x - 7) / 32 * 0.44))
      for (let x = 6; x < 40; x += 1) for (let y = 0; y < 4 + RUNS[x % RUNS.length]; y += 1) put(part, x, 11 + y, PINK[y < 2 ? 5 : x < 18 ? 4 : x < 31 ? 3 : 2])
    })
    piece(part => disc(part, 22.5, 10.4, 2.5, 2, WHITE[5]), PINK[2])
    for (const x of [16, 29]) piece(part => { disc(part, x, 9.6, 2.6, 2.5, RED[2]); disc(part, x - 0.6, 9, 1.4, 1.3, RED[4]) }, RED[0])
  })
  return { before: [{ art, x: 9, y: 36 }], hands: [{ side: 'left', grip: 'under', x: 18, y: 64, from: [4, 74] }, { side: 'right', grip: 'under', x: 46, y: 64, from: [60, 74] }] }
}

/** Three scoops on a cone, held up beside the face. */
export function iceCream(): Held {
  const scoop = (x: number, y: number, tones: Ramp) => (part: Sprite) => {
    ball(part, x, y, 6.2, 5.6, tones, { light: 0.2 }); rect(part, x - 5, y + 4, 11, 2, tones[3])
    for (const step of [-4, 0, 3]) put(part, x + step, y + 6, tones[3])
  }
  const art = made(26, 46, (piece, whole) => {
    piece(part => {
      for (let y = 0; y < 22; y += 1) {
        const half = 7.4 - y * 0.3
        for (let x = Math.ceil(12 - half); x <= 12 + half; x += 1) put(part, x, 22 + y, CRUST[(x + y) % 5 === 0 || (x - y + 40) % 5 === 0 ? 1 : x < 12 ? 4 : 3])
      }
    }, WOOD[0])
    piece(scoop(8, 18, WOOD)); piece(scoop(17, 18, MINT)); piece(scoop(12, 10, PINK))
    piece(part => { disc(part, 13, 3, 2.4, 2.4, RED[2]); put(part, 12, 2, RED[4]) }, RED[0])
    for (const [x, y] of [[9, 7], [10, 7], [5, 15]] as const) put(whole, x, y, WHITE[5])
  })
  return { before: [{ art, x: 41, y: 20 }], hands: [{ side: 'right', grip: 'fist', x: 54, y: 61, from: [58, 76] }] }
}
