import { SCARLET as RED, ball, made, ramp, rod, twoTone, type Held } from './holding-parts'
import { ACCENTS, RAMPS } from './palette'
import { disc, fromRows, line, put, rect, stamp } from './pixels'

/** The animals that somebody has on their arm or on their shoulder. Each is told from the others by its ears, its beak or its comb. */

const { orange: FUR, cream: CREAM, black: BLACK, pink: PINK, gold: GOLD, white: WHITE, leaf: LEAF, cobalt: BLUE } = RAMPS
const COAT = ramp('2b1712 4a281b 6d3d25 8f5733 b67a4a dba878')

/** Where the tip of its tail is while it flicks it. */
const TAILS = [[4, 15], [2, 17], [5, 12], [8, 11]] as const
export function cat(frame: number): Held {
  const art = made(40, 42, (piece, whole) => {
    piece(part => {
      rod(part, [12, 35], [5, 28], 2.4, 2.4, twoTone(FUR[4], FUR[3]))
      rod(part, [5, 28], TAILS[frame % 4], 2.4, 1.9, (light, along) => along > 0.72 ? CREAM[5] : FUR[Math.floor(along * 4) % 2 ? 2 : light > 0 ? 4 : 3])
    })
    piece(part => { ball(part, 21, 34, 11, 13, FUR, { rough: 0.3 }); ball(part, 22, 33, 5, 9, CREAM, { light: 0.24 }) })
    piece(part => {
      for (const [tip, way] of [[13, 1], [31, -1]] as const) for (let y = 0; y < 9; y += 1) for (let x = 0; x <= y * 0.86; x += 1) {
        const inside = x > 1 && x < y * 0.86 - 0.6 && y > 3
        put(part, tip + way * (x - 1), 3 + y, inside ? PINK[3] : FUR[way > 0 ? 4 : 3])
      }
      ball(part, 22, 16, 11, 8.6, FUR, { light: 0.06 })
    })
    piece(part => { ball(part, 18.6, 20.4, 4, 3, CREAM, { light: 0.3 }); ball(part, 25.4, 20.4, 4, 3, CREAM, { light: 0.22 }) }, CREAM[4])
    // Three stripes over its eyes, which are green with a slit.
    for (const [x, y, long] of [[22, 8, 5], [18, 9, 4], [26, 9, 4]] as const) line(whole, x, y, x, y + long - 1, FUR[2])
    const key = { k: BLACK[0], g: LEAF[4], G: LEAF[3], w: ACCENTS.white, p: PINK[2], P: PINK[3] }, eye = fromRows(['.kkkk.', 'kwgkgk', 'kggkgk', 'kGGkGk', '.kkkk.'], key)
    stamp(whole, eye, 15, 13); stamp(whole, eye, 25, 13)
    stamp(whole, fromRows(['PpppP', '.ppp.', '..k..', 'k.k.k', '.k.k.'], key), 20, 18)
    for (const [x1, y1, x2, y2] of [[9, 18, 14, 19], [9, 22, 14, 21], [30, 19, 35, 18], [30, 21, 35, 22]] as const) line(whole, x1, y1, x2, y2, CREAM[5])
  })
  return { before: [{ art, x: 2, y: 39 }], hands: [{ side: 'left', grip: 'side', x: 12, y: 60 }, { side: 'right', grip: 'side', x: 34, y: 60, from: [55, 70] }] }
}

/** A puppy with hanging ears, whose tongue hangs out as well. */
export function dog(frame: number): Held {
  const swing = frame % 2, art = made(40, 42, (piece, whole) => {
    piece(part => { ball(part, 21, 35, 11, 13, CREAM, { rough: 0.24, light: 0.12 }); ball(part, 15, 36, 5, 8, COAT, { rough: 0.2 }) })
    // A collar, and its head over it, with a patch around one eye.
    piece(part => { rect(part, 13, 25, 17, 3, RED[2]); rect(part, 13, 25, 17, 1, RED[4]); disc(part, 22, 29, 2, 2, GOLD[4]) })
    piece(part => {
      ball(part, 21.5, 14.5, 10, 9, CREAM, { light: 0.16 })
      for (let y = 5; y < 18; y += 1) for (let x = 20; x < 33; x += 1) {
        const patch = ((x - 27) / 6) ** 2 + ((y - 12) / 6.6) ** 2 < 1, head = ((x - 21.5) / 10) ** 2 + ((y - 14.5) / 9) ** 2 <= 1
        if (patch && head) put(part, x, y, COAT[x > 29 ? 3 : 4])
      }
    })
    for (const side of [-1, 1]) piece(part => {
      rod(part, [21.5 + side * 9, 9], [21.5 + side * (12 + swing), 21 - swing], 3.2, 4.2, light => COAT[light > 0.2 ? 4 : light > -0.5 ? 3 : 2])
    })
    piece(part => ball(part, 21.5, 19.4, 6, 4.6, CREAM, { light: 0.3 }), CREAM[2])
    const key = { k: BLACK[0], K: BLACK[4], w: ACCENTS.white, p: PINK[3], P: PINK[2] }, eye = fromRows(['.kk.', 'kwkk', 'kkkk', '.kk.'], key)
    stamp(whole, eye, 15, 11); stamp(whole, eye, 24, 11)
    stamp(whole, fromRows(['.kkkkk.', 'kKKkkkk', 'kkkkkkk', '.kkkkk.', '...k...', 'k..k..k', '.kkkkk.'], key), 18, 15)
    stamp(whole, fromRows(frame % 4 < 2 ? ['ppp', 'pPp', 'pPp', '.p.'] : ['ppp', 'pPp', '.p.'], key), 20, 22)
  })
  return { before: [{ art, x: 2, y: 38 }], hands: [{ side: 'left', grip: 'side', x: 10, y: 61 }, { side: 'right', grip: 'side', x: 34, y: 60, from: [55, 70] }] }
}

/** A hen with her comb and her tail up, so that the mouth of whoever has her is between the two. White, or brown on a white shirt. */
export function hen(frame: number, brown: boolean): Held {
  const down = brown ? COAT : WHITE, edge = brown ? BLACK[0] : BLACK[1], nod = frame % 2, [x0, y0] = [33 + nod, 12 + nod]
  const art = made(46, 38, (piece, whole) => {
    for (const [x, y, light] of [[4, 6, 4], [8, 3, 5], [12, 5, 4]] as const) piece(part => rod(part, [14, 21], [x, y], 3.4, 2.6, twoTone(down[light], down[light - 2])), brown ? edge : WHITE[0])
    piece(part => {
      for (const [x, y] of [[-4, -6], [-0.6, -7.4], [2.6, -6]] as const) disc(part, x0 + x, y0 + y, 2, 2.4, RED[3])
      disc(part, x0 + 5, y0 + 6.6, 2, 2.8, RED[2])
    }, RED[0])
    piece(part => { for (let y = 0; y < 6; y += 1) rect(part, x0 + 4, y0 - 2 + y, y < 3 ? 3 + y : 8 - y, 1, GOLD[y < 3 ? 4 : 2]) })
    piece(part => {
      ball(part, 21, 24, 15, 11, down, { rough: 0.2, light: brown ? 0 : 0.12 })
      rod(part, [29, 21], [x0 - 0.4, y0], 7.4, 5.4, light => down[light > -0.2 ? 5 : 4])
    }, edge)
    // One wing, in three rows of feathers.
    piece(part => { for (const [y, long] of [[19, 13], [22, 12], [25, 9]] as const) rod(part, [22, y], [22 - long, y + 2], 2.8, 1.6, twoTone(down[4], down[3])) }, brown ? COAT[1] : WHITE[2])
    disc(whole, x0 + 1, y0 - 1, 1.4, 1.5, BLACK[0]); put(whole, x0, y0 - 2, ACCENTS.white)
  })
  return { before: [{ art, x: 8, y: 38 }], hands: [{ side: 'left', grip: 'side', x: 15, y: 62, from: [4, 74] }, { side: 'right', grip: 'under', x: 33, y: 64, from: [60, 71] }] }
}

/** On the shoulder, and of more colors than any other bird. */
export function parrot(frame: number): Held {
  const tilt = frame % 4 > 1 ? 1 : 0, art = made(26, 46, (piece, whole) => {
    // Its long tail, behind the shoulder.
    piece(part => { rod(part, [14, 28], [17, 43], 3, 1.4, (_, along) => along > 0.6 ? RED[3] : BLUE[3]); rod(part, [12, 28], [14, 40], 2, 1.2, () => BLUE[4]) })
    piece(part => ball(part, 13, 20, 7, 11, LEAF, { light: 0.04, rough: 0.14 }))
    piece(part => rod(part, [17, 15], [16.4, 29], 4, 2, (light, along) => along < 0.3 ? GOLD[light > 0 ? 4 : 3] : along < 0.55 ? LEAF[2] : BLUE[light > 0 ? 4 : 2]), LEAF[0])
    piece(part => { for (let y = 0; y < 8; y += 1) rect(part, 3 - tilt + (y > 5 ? 1 : 0), 7 + y, y < 5 ? 5 : 8 - y, 1, y < 2 ? GOLD[4] : GOLD[3]) })
    piece(part => ball(part, 12 - tilt, 8, 6.6, 6.2, RED, { light: 0.08 }))
    disc(whole, 8.4 - tilt, 7.4, 2.4, 2.4, ACCENTS.white); disc(whole, 8 - tilt, 7.4, 1, 1.2, BLACK[0])
    for (const x of [9, 13]) rect(whole, x, 30, 2, 3, BLACK[3])
  })
  return { before: [{ art, x: -3, y: 22 }], hands: [] }
}
