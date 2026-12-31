import { ELBOWS, SCARLET as RED, ball, made, rod, twoTone, type Held } from './holding-parts'
import { RAMPS, type Ramp } from './palette'
import { disc, line, put, rect, shade } from './pixels'

/** What somebody carries home, plays on or stands under. */

const { cream: CREAM, white: WHITE, pink: PINK, gold: GOLD, ochre: OCHRE, wood: WOOD, black: BLACK, violet: VIOLET, leaf: LEAF, silver: STEEL, teal: TEAL } = RAMPS

/** A bunch of them, each with a heart of gold, in white paper. */
export function flowers(): Held {
  const art = made(42, 38, piece => {
    const leaves = [[4, 11, 1], [37, 11, -1], [8, 19, 1], [34, 19, -1], [21, 2, 0]] as const
    piece(part => { for (const [x, y, way] of leaves) rod(part, [x + way * 8, y + 7], [x, y], 1.4, 3.2, twoTone(LEAF[4], LEAF[2])) }, LEAF[0])
    piece(part => {
      for (let y = 16; y < 38; y += 1) {
        const half = Math.max(3.4, 13 - (y - 16) * 0.7)
        for (let x = Math.ceil(20.5 - half); x <= 20.5 + half; x += 1) put(part, x, y, shade(WHITE, 0.7 - (x - 20.5) / half * 0.25 - (Math.abs(x - 20.5) < 1 ? 0.16 : 0)))
      }
    })
    const bloom = (x: number, y: number, tones: Ramp) => piece(part => {
      for (let nth = 0; nth < 6; nth += 1) { const turn = nth / 6 * Math.PI * 2; disc(part, x + Math.cos(turn) * 3.4, y + Math.sin(turn) * 3.1, 2.5, 2.3, tones[nth > 2 ? 4 : 3]) }
      disc(part, x, y, 2.1, 1.9, GOLD[4]); put(part, Math.round(x) + 1, Math.round(y) + 1, GOLD[2])
    }, tones[0])
    bloom(12, 7.4, RED); bloom(29.5, 7.6, VIOLET); bloom(20.6, 6.8, WHITE); bloom(8, 15.4, PINK); bloom(33, 15.6, RED); bloom(15.8, 16, GOLD); bloom(25.2, 16, PINK)
  })
  return { before: [{ art, x: -1, y: 41 }], hands: [{ side: 'left', grip: 'fist', x: 20, y: 67, from: [4, 76] }] }
}

/** Open over their head, and held at the side. */
export function umbrella(frame: number): Held {
  const middle = 44 + [0, 1, 0, -1][frame % 4], top = made(88, 40, (piece, whole) => {
    piece(part => {
      for (let y = 4; y < 32; y += 1) for (let x = 2; x < 86; x += 1) {
        const [a, b] = [(x - middle) / 40, (y - 29) / 25], hem = 29 - Math.abs(Math.sin((a + 1) * Math.PI * 2)) * 4
        if (a * a + b * b > 1 || y > hem) continue
        // Eight pieces of cloth, which come together at the tip.
        const turn = Math.asin(Math.max(-1, Math.min(1, a / Math.sqrt(Math.max(0.03, 1 - b * b))))), cloth = Math.floor((turn / Math.PI + 0.5) * 7.999)
        put(part, x, y, shade(cloth % 2 ? CREAM : RED, 0.86 - (a + 1) * 0.24 - (y - 4) / 28 * 0.14))
      }
    })
    rect(whole, middle - 1, 1, 3, 4, BLACK[1])
  })
  const pole = made(24, 60, piece => {
    piece(part => rod(part, [4, 2], [13, 50], 0.9, 0.9, twoTone(STEEL[5], STEEL[2])))
    piece(part => { for (let turn = 0; turn < Math.PI; turn += 0.08) disc(part, 16.5 + Math.cos(turn) * 3.4, 52 + Math.sin(turn) * 4, 1.3, 1.3, WOOD[4]) })
  })
  return { behind: [{ art: top, x: -12, y: -12 }], before: [{ art: pole, x: 41, y: 8 }], hands: [{ side: 'right', grip: 'fist', x: 53, y: 54 }] }
}

/** Where the strumming hand is, over the strings. */
const STRUMS = [[0, 0], [1, -3], [0, 2], [1, 0]] as const
/** Held across the chest: one hand on its neck, and one over the strings. */
export function guitar(frame: number): Held {
  const [aside, down] = STRUMS[frame % 4], art = made(70, 44, (piece, whole) => {
    piece(part => rod(part, [27, 22], [57, 11], 2.6, 2.4, twoTone(WOOD[3], WOOD[1])))
    piece(part => rod(part, [57, 11], [64, 8.4], 3.6, 3.4, twoTone(WOOD[4], WOOD[2])))
    for (const [x, y] of [[56, 5.4], [61, 3.6], [60, 15], [65, 12.6]] as const) piece(part => disc(part, x, y, 1.3, 1.3, CREAM[5]))
    piece(part => {
      for (let y = 6; y < 43; y += 1) for (let x = 0; x < 40; x += 1) {
        const far = Math.min(((x - 14) / 13.6) ** 2 + ((y - 27) / 13) ** 2, ((x - 27) / 10) ** 2 + ((y - 21.4) / 9.4) ** 2)
        if (far <= 1) put(part, x, y, shade(OCHRE, 0.78 - (x + y - 16) / 60 * 0.6 - (far > 0.84 ? 0.24 : 0)))
      }
    }, WOOD[0])
    disc(whole, 24.4, 23.4, 5.2, 5, WOOD[2]); disc(whole, 24.4, 23.4, 4, 3.8, WOOD[0])
    rod(whole, [9.4, 26], [12.6, 33.4], 1.4, 1.4, () => WOOD[1])
    for (const string of [-1, 1]) line(whole, 11, Math.round(28.6 + string), 59, Math.round(10.4 + string), CREAM[5])
  })
  return { before: [{ art, x: -1, y: 34 }], hands: [{ side: 'left', grip: 'side', x: 16 + aside, y: 64 + down, from: [0, 78] }, { side: 'right', grip: 'fist', x: 47, y: 48, from: [60, 70] }] }
}

/** It pulls at its string, up beside their head. */
export function balloon(frame: number): Held {
  const lean = [0, 1, 2, 1, 0, -1, -2, -1][frame % 8], art = made(26, 66, (piece, whole) => {
    for (let y = 21; y < 62; y += 1) {
      const x = Math.round(12 + lean * (1 - (y - 21) / 41) + Math.sin(y / 6 + lean * 0.4) * 1.1)
      put(whole, x, y, CREAM[5]); put(whole, x + 1, y, BLACK[1])
    }
    piece(part => { disc(part, 12.6 + lean, 21.4, 1.8, 1.6, RED[2]); ball(part, 12.5 + lean, 10.6, 9.4, 10.4, RED, { light: 0.1 }) })
    disc(whole, 8.6 + lean, 6, 1.8, 2.8, WHITE[5]); put(whole, Math.round(7.6 + lean), 10, RED[5])
  })
  return { before: [{ art, x: 42, y: -1 }], hands: [{ side: 'right', grip: 'fist', x: 54, y: 57, from: [60, 74] }] }
}

/** It is black and white from all sides, and turns in their hands. */
export function football(frame: number): Held {
  const middle = 13.5, art = made(28, 28, (piece, whole) => {
    piece(part => ball(part, middle, middle, 11.6, 11.6, WHITE, { light: 0.24 }))
    const patch = (x: number, y: number, r: number) => {
      for (let b = -r; b <= r; b += 1) for (let a = -r; a <= r; a += 1) {
        if (Math.hypot(a, b) <= r && Math.hypot(x + a - middle, y + b - middle) < 11.4) put(whole, Math.round(x + a), Math.round(y + b), BLACK[b < 0 ? 2 : 1])
      }
    }
    const out = (far: number, turn: number): [number, number] => [middle + Math.cos(turn) * far, middle + Math.sin(turn) * far]
    patch(middle, middle, 3.6)
    for (let nth = 0; nth < 5; nth += 1) {
      const turn = nth / 5 * Math.PI * 2 - Math.PI / 2 + frame * 0.32, [x1, y1] = out(4, turn).map(Math.round), [x2, y2] = out(8, turn).map(Math.round)
      line(whole, x1, y1, x2, y2, BLACK[3]); patch(...out(10.4, turn), 2.9)
    }
  })
  return { before: [{ art, x: 18, y: 42 }], hands: [{ side: 'left', grip: 'side', x: 20, y: 59 }, { side: 'right', grip: 'side', x: 43, y: 59 }] }
}

/** With a ribbon around it and a large bow on top. */
export function present(tones: Ramp): Held {
  const art = made(36, 30, piece => {
    const ribbon = (x: number) => x > 15 && x < 21
    piece(part => { for (let y = 13; y < 29; y += 1) for (let x = 4; x < 32; x += 1) put(part, x, y, ribbon(x) ? GOLD[x < 17 ? 4 : x < 19 ? 3 : 2] : shade(tones, 0.76 - (x - 4) / 28 * 0.4)) })
    piece(part => { for (let y = 8; y < 13; y += 1) for (let x = 2; x < 34; x += 1) put(part, x, y, ribbon(x) ? GOLD[x < 17 ? 5 : 4] : shade(tones, y === 8 ? 1 : 0.8 - (x - 2) / 32 * 0.36)) })
    for (const side of [-1, 1]) piece(part => { ball(part, 18 + side * 5.6, 5, 5.4, 3.2, GOLD, { light: 0.12 }); disc(part, 18 + side * 5.6, 5.4, 2, 1, GOLD[1]) }, GOLD[0])
    piece(part => disc(part, 18, 6.4, 2.6, 2.4, GOLD[4]), GOLD[0])
  })
  return { before: [{ art, x: 14, y: 41 }], hands: [{ side: 'left', grip: 'side', x: 17, y: 60, from: ELBOWS.left }, { side: 'right', grip: 'side', x: 47, y: 60, from: ELBOWS.right }] }
}

/** With two bells, as it stands beside a bed. It is held at one side, so that the bells are not under anybody's nose. */
export function clock(frame: number): Held {
  const shakes = [0, -1, 1][frame % 3], [cx, cy] = [15.5, 19.6], at = (hour: number, far: number): [number, number] => [cx + Math.sin(hour * Math.PI / 6) * far, cy - Math.cos(hour * Math.PI / 6) * far * 0.97]
  const art = made(32, 34, (piece, whole) => {
    piece(part => rect(part, cx - 1.5 + shakes * 2, 2, 3, 8, BLACK[3]))
    for (const side of [-1, 1]) piece(part => {
      for (let y = 1; y < 12; y += 1) for (let x = 1; x < 31; x += 1) {
        const [out, down] = [(x - cx) * side - 6.8, y - 6.4]
        // A bell is half of a ball, and leans to its side.
        if (out * out + down * down < 23 && out * -0.5 + down * 0.86 < 2.2) put(part, x, y, GOLD[down < -2.6 ? 5 : down < 0 ? 4 : side < 0 ? 3 : 2])
      }
    }, GOLD[0])
    for (const side of [-1, 1]) piece(part => rod(part, [cx + side * 6, cy + 7], [cx + side * 9, cy + 12], 1.6, 1.4, () => BLACK[3]))
    piece(part => ball(part, cx, cy, 10.8, 10.4, TEAL, { light: 0.05 }))
    disc(whole, cx, cy, 8.7, 8.4, TEAL[1]); disc(whole, cx, cy + 0.2, 7.9, 7.6, WHITE[5])
    for (let hour = 0; hour < 12; hour += 1) { const [x, y] = at(hour, 6.3); if (hour % 3) put(whole, Math.round(x), Math.round(y), WHITE[1]); else disc(whole, x, y, 1, 1, BLACK[0]) }
    rod(whole, [cx, cy], at(0, 4.8), 0.9, 0.9, () => BLACK[0]); rod(whole, [cx, cy], at(4, 4), 0.9, 0.9, () => BLACK[0]); disc(whole, cx, cy, 1.4, 1.4, RED[3])
  })
  return { before: [{ art, x: 0, y: 36 }], hands: [{ side: 'left', grip: 'side', x: 5, y: 60, from: [-2, 74] }, { side: 'right', grip: 'side', x: 27, y: 61, from: [52, 72] }] }
}
