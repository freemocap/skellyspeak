import { ELBOWS, SCARLET as RED, made, type Hand, type Held } from './holding-parts'
import { RAMPS } from './palette'
import { disc, fromRows, line, put, rect, shade, stamp } from './pixels'

/** What is made of paper: a book with lines on both of its pages, a sealed letter, and a map that has been folded. None of it is so large
 * that nothing is left to be seen of the shirt behind it. */

const { cream: CREAM, white: WHITE, leaf: LEAF, water: WATER, indigo: INK, wood: WOOD, gold: GOLD } = RAMPS
const both = (out: number, y: number): readonly Hand[] => [{ side: 'left', grip: 'side', x: 32 - out, y, from: ELBOWS.left }, { side: 'right', grip: 'side', x: 32 + out, y, from: ELBOWS.right }]

/** Open, as somebody shows what they are reading. */
export function book(): Held {
  const art = made(40, 25, (piece, whole) => {
    /** So many columns away from the middle, on the left page or on the right one. */
    const column = (side: number, x: number) => side < 0 ? 18 - x : 19 + x
    piece(part => { for (const side of [-1, 1]) for (let x = 0; x < 18; x += 1) rect(part, column(side, x), 5 - Math.round(Math.sin(x / 17 * Math.PI * 0.8) * 2.4), 1, 18, RED[side < 0 ? 3 : 2]) })
    piece(part => {
      for (const side of [-1, 1]) for (let x = 0; x < 16; x += 1) {
        const top = 4 - Math.round(Math.sin(x / 15 * Math.PI * 0.82) * 3.2), light = side < 0 ? 5 : 4
        rect(part, column(side, x), top, 1, 17, CREAM[x < 2 ? light - 2 : x < 4 ? 4 : light])
        if (x > 2 && x < 14) for (const row of x > 9 ? [3, 6, 9] : [3, 6, 9, 12]) put(part, column(side, x), top + row, INK[side < 0 ? 3 : 2])
      }
    }, WOOD[1])
    // A ribbon between the pages.
    rect(whole, 19, 3, 2, 19, GOLD[3]); rect(whole, 19, 3, 1, 19, GOLD[4])
  })
  return { before: [{ art, x: 12, y: 42 }], hands: both(17, 58) }
}

/** The back of an envelope, sealed with red wax. */
export function letter(): Held {
  const art = made(37, 23, (piece, whole) => {
    piece(part => { for (let y = 2; y < 21; y += 1) for (let x = 2; x < 35; x += 1) put(part, x, y, shade(WHITE, 0.96 - (x + y) / 56 * 0.3)) })
    for (let x = 0; x < 17; x += 1) for (const column of [2 + x, 34 - x]) {
      const flap = 2 + Math.round(x * 0.66)
      put(whole, column, flap, WHITE[0]); put(whole, column, flap + 1, WHITE[2])
      if (x < 12) put(whole, column, 20 - Math.round(x * 0.58), WHITE[2])
    }
    piece(part => { disc(part, 18, 12.5, 4.5, 4.3, RED[2]); disc(part, 17.5, 12, 3.3, 3.1, RED[3]) }, RED[0])
    stamp(whole, fromRows(['.r.r.', 'rrrrr', 'rrrrr', '.rrr.', '..r..'], { r: RED[1] }), 16, 10)
  })
  return { before: [{ art, x: 14, y: 42 }], hands: both(17, 58) }
}

/** Land and water, and a red cross where the way ends. */
export function map(): Held {
  const art = made(48, 26, (piece, whole) => {
    /** It goes up and down from fold to fold. */
    const top = (x: number) => 2 + Math.round(Math.abs(((x / 11) % 2) - 1) * 3), round = (x: number, y: number, cx: number, cy: number, r: number) => Math.hypot((x - cx) / r, (y - cy) / (r * 0.66)) < 1
    piece(part => {
      for (let x = 0; x < 44; x += 1) for (let y = 0; y < 19; y += 1) {
        const light = Math.floor(x / 11) % 2 ? 3 : 4, edge = y < 2 || y > 16 || x < 2 || x > 41
        put(part, 2 + x, top(x) + y, edge ? CREAM[light + 1] : (round(x, y, 10, 7, 12) || round(x, y, 34, 13, 11) ? LEAF : WATER)[light])
      }
    })
    for (const x of [11, 22, 33]) for (let y = 0; y < 19; y += 1) put(whole, 2 + x, top(x) + y, y < 2 || y > 16 ? CREAM[2] : LEAF[1])
    for (const [x, y] of [[7, 12], [10, 10], [13, 8], [17, 8], [20, 10], [24, 12]] as const) rect(whole, 2 + x, top(x) + y, 2, 2, RED[1])
    for (const way of [-1, 1]) for (const thick of [0, 1]) line(whole, 33 - way * 3 + thick, 12, 33 + way * 3 + thick, 18, RED[thick ? 1 : 2])
  })
  return { before: [{ art, x: 8, y: 40 }], hands: both(21, 57) }
}
