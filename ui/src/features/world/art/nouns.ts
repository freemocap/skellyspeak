import { CLEAR, RAMPS, color, type Ramp } from './palette'
import { at, crop, disc, fromRows, line, outline, put, rect, shade, sprite, stamp, type Sprite } from './pixels'

/** What the things look like that somebody has in their rooms, so that whoever does not know a word yet can tell what it is the name of.
 * The ids are those of `things` in the phrasebook. Each has to be told from all the others, and from what the shop and the café sell, on
 * a sign that is as small as a thumb: one thing, seen from the side that everybody knows it by. */

const SIZE = 26
const { wood: WOOD, silver: STEEL, gold: GOLD, red: RED, cream: CREAM, white: WHITE, black: BLACK, sky: SKY, leaf: LEAF, clay: CLAY, bramble: BRAMBLE } = RAMPS
const CARD: Ramp = ['5f3a22', '8c5a30', 'b57c42', 'cf9a5a', 'e2b678', 'f3d49c'].map(tone => color(tone)) as unknown as Ramp

/** A block that is lit from the upper left, so many tones darker at its right end. */
function block(art: Sprite, x: number, y: number, wide: number, high: number, ramp: Ramp, from = 0.82, falls = 0.36): void {
  for (let b = 0; b < high; b += 1) for (let a = 0; a < wide; a += 1) {
    put(art, x + a, y + b, shade(ramp, from - (a / Math.max(1, wide)) * falls - (b / Math.max(1, high)) * 0.1))
  }
}
/** A pole or a handle from one place to another, light along its upper left side. */
function pole(art: Sprite, x1: number, y1: number, x2: number, y2: number, thick: number, ramp: Ramp): void {
  const [dx, dy] = [x2 - x1, y2 - y1], long = Math.hypot(dx, dy), [ox, oy] = [-dy / long, dx / long]
  for (let side = 0; side < thick; side += 0.5) {
    const t = side / Math.max(1, thick - 0.5), off = (t - 0.5) * (thick - 1) * (ox + oy > 0 ? 1 : -1)
    for (let step = 0; step <= long * 2; step += 1) {
      put(art, Math.round(x1 + dx * step / long / 2 + ox * off), Math.round(y1 + dy * step / long / 2 + oy * off), ramp[t < 0.34 ? 5 : t < 0.7 ? 4 : 2])
    }
  }
}
/** A cup without anything in it: its rim is seen from a little above. */
function cup(art: Sprite, x: number, y: number, wide: number, high: number, ramp: Ramp, right = true): void {
  const middle = x + wide / 2 - 0.5
  for (let b = 2; b < high; b += 1) {
    const half = wide / 2 * (b < high * 0.55 ? 1 : 1 - ((b - high * 0.55) / (high * 0.45)) ** 2 * 0.42)
    for (let a = Math.ceil(middle - half); a <= middle + half; a += 1) put(art, a, y + b, shade(ramp, 0.86 - ((a - middle + half) / half / 2) * 0.5))
  }
  disc(art, middle, y + 2, wide / 2, 1.7, ramp[5]); disc(art, middle, y + 2.2, wide / 2 - 1.2, 1.1, ramp[1])
  const side = right ? 1 : -1, ear = middle + side * (wide / 2)
  for (const [a, b] of [[1, 3], [2, 3], [3, 4], [3, 5], [3, 6], [2, 7], [1, 7]]) if (b < high) put(art, Math.round(ear + side * a), y + b, ramp[right ? 3 : 4])
}

const THINGS: Record<string, (art: Sprite) => void> = {
  window(art) {
    block(art, 4, 3, 18, 17, WOOD, 0.9, 0.3)
    for (const [x, y] of [[6, 5], [14, 5], [6, 13], [14, 13]]) {
      for (let b = 0; b < 6; b += 1) for (let a = 0; a < 6; a += 1) put(art, x + a, y + b, SKY[y > 5 && b > 3 ? 4 : b < 2 ? 3 : 4])
      line(art, x + 1, y + 3, x + 3, y + 1, WHITE[5])
    }
    // Curtains at both sides, tied together below.
    for (let y = 0; y < 17; y += 1) {
      const wide = y < 8 ? 6 - Math.floor(y / 2.4) : 3 + Math.floor((y - 8) / 4)
      for (let x = 0; x < wide; x += 1) {
        put(art, 2 + x, 3 + y, RED[x % 3 === 1 ? 4 : x % 3 === 2 ? 2 : 3]); put(art, 23 - x, 3 + y, RED[x % 3 === 1 ? 3 : x % 3 === 2 ? 1 : 2])
      }
    }
    rect(art, 1, 1, 24, 2, WOOD[4]); rect(art, 1, 2, 24, 1, WOOD[2]); rect(art, 2, 20, 22, 2, WOOD[5]); rect(art, 2, 22, 22, 1, WOOD[2])
  },
  map(art) {
    // A sheet that has been folded three times, with a way to a place on it.
    for (let x = 0; x < 24; x += 1) {
      const fold = Math.floor(x / 6), down = (fold % 2 ? x % 6 : 5 - x % 6) >> 1
      for (let y = 0; y < 18; y += 1) {
        const [u, v] = [x, y], land = Math.hypot((u - 6) / 8, (v - 6) / 6.4) < 1 || Math.hypot((u - 18) / 6, (v - 12) / 5) < 1
        put(art, 1 + x, 3 + y + down, land ? LEAF[fold % 2 ? 3 : 4] : RAMPS.water[fold % 2 ? 3 : 4])
      }
      for (const y of [0, 17]) put(art, 1 + x, 3 + y + down, CREAM[fold % 2 ? 3 : 5])
    }
    for (const [x, y] of [[4, 13], [6, 11], [8, 10], [11, 11], [13, 12]]) rect(art, x, y, 1, 1, RED[1])
    for (const [a, b] of [[0, 0], [1, 1], [2, 2], [3, 3], [3, 0], [2, 1], [1, 2], [0, 3]]) {
      put(art, 16 + a, 12 + b, RED[2]); put(art, 17 + a, 12 + b, RED[2])
    }
  },
  books(art) {
    const spine = (x: number, y: number, wide: number, high: number, ramp: Ramp) => {
      block(art, x, y, wide, high, ramp, 0.86, 0.44); rect(art, x, y + 3, wide, 1, GOLD[4]); rect(art, x, y + high - 4, wide, 1, GOLD[4])
    }
    spine(2, 5, 5, 17, RED); spine(7, 3, 5, 19, RAMPS.cobalt); spine(12, 7, 4, 15, LEAF)
    // The last one leans against the others.
    for (let y = 0; y < 16; y += 1) for (let x = 0; x < 5; x += 1) {
      put(art, 17 + x + Math.floor((15 - y) / -4) + 3, 6 + y, y === 3 || y === 12 ? GOLD[4] : RAMPS.violet[x < 1 ? 4 : x < 3 ? 3 : 2])
    }
    rect(art, 1, 22, 24, 2, WOOD[4]); rect(art, 1, 23, 24, 1, WOOD[2])
  },
  book(art) {
    // Open, written on, and with a pen beside it: everybody who comes by puts their name in it.
    for (let x = 0; x < 11; x += 1) for (const side of [-1, 1]) {
      const bow = Math.round(Math.sin(x / 10 * Math.PI * 0.85) * 2.2), px = side < 0 ? 12 - x : 13 + x
      for (let y = 0; y < 15; y += 1) put(art, px, 7 + y - bow, side < 0 ? CREAM[x < 2 ? 3 : 5] : CREAM[x < 2 ? 2 : 4])
      put(art, px, 22 - bow, RED[2]); put(art, px, 23 - bow, RED[1])
    }
    for (let row = 0; row < 4; row += 1) {
      rect(art, 4, 8 + row * 3, 6 - (row % 2), 1, RAMPS.indigo[2])
      if (row < 2) rect(art, 16, 8 + row * 3, 5, 1, RAMPS.indigo[2])
    }
    pole(art, 24, 1, 17, 14, 2, RAMPS.cobalt); put(art, 17, 15, BLACK[0]); put(art, 16, 16, BLACK[0])
  },
  bell(art) {
    for (let y = 0; y < 15; y += 1) {
      const half = y < 9 ? 3.4 + Math.sqrt(y) * 1.3 : 7.3 + (y - 9) * 0.72
      for (let x = Math.ceil(12.5 - half); x <= 12.5 + half; x += 1) put(art, x, 5 + y, shade(GOLD, 0.94 - ((x - 12.5 + half) / half / 2) * 0.66))
    }
    rect(art, 11, 1, 4, 1, GOLD[4]); rect(art, 10, 2, 1, 3, GOLD[4]); rect(art, 15, 2, 1, 3, GOLD[2])
    rect(art, 3, 18, 20, 2, GOLD[2]); rect(art, 3, 18, 20, 1, GOLD[5]); disc(art, 12.5, 21.6, 2.6, 2.2, GOLD[1])
    disc(art, 12, 21, 1.4, 1.2, GOLD[3])
    rect(art, 8, 9, 1, 7, GOLD[5])
  },
  // Nobody's flag in particular.
  flag(art) {
    rect(art, 3, 2, 2, 22, WOOD[4]); rect(art, 4, 2, 1, 22, WOOD[2]); disc(art, 3.5, 1.5, 1.6, 1.6, GOLD[4])
    for (let x = 0; x < 19; x += 1) {
      const wave = Math.round(Math.sin(x / 19 * Math.PI * 2) * 1.8), light = Math.cos(x / 19 * Math.PI * 2)
      for (let y = 0; y < 13; y += 1) {
        if (x > 14 && Math.abs(y - 6) < (x - 14) * 1.1) continue
        put(art, 5 + x, 3 + y + wave, y > 4 && y < 8 ? GOLD[light > 0 ? 4 : 3] : RAMPS.violet[light > 0.4 ? 4 : light > -0.4 ? 3 : 2])
      }
    }
  },
  bench(art) {
    for (const y of [5, 9]) { block(art, 1, y, 24, 3, WOOD, 0.96, 0.24); rect(art, 1, y + 2, 24, 1, WOOD[2]) }
    // The seat comes toward whoever looks at it.
    for (let y = 0; y < 4; y += 1) rect(art, 2 - Math.floor(y / 2), 13 + y, 22 + Math.floor(y / 2) * 2, 1, WOOD[y === 1 ? 3 : 5])
    rect(art, 1, 17, 24, 1, WOOD[1])
    for (const x of [3, 20]) {
      rect(art, x, 4, 2, 10, BLACK[3]); rect(art, x, 18, 3, 5, BLACK[2]); rect(art, x, 18, 1, 5, BLACK[4]); rect(art, x - 1, 22, 5, 1, BLACK[1])
    }
  },
  plant(art) {
    const leaf = (x: number, y: number, turn: number, long: number, tone: number) => {
      const [c, s] = [Math.cos(turn), Math.sin(turn)]
      for (let t = 0; t <= 1; t += 0.06) {
        const half = Math.sin(t * Math.PI) ** 0.8 * long * 0.26
        for (let side = -half; side <= half; side += 0.5) {
          put(
            art, Math.round(x + c * long * t - s * side), Math.round(y + s * long * t + c * side),
            LEAF[Math.abs(side) < 0.4 ? 5 : side * (c >= 0 ? 1 : -1) < 0 ? tone + 1 : tone]
          )
        }
      }
    }
    leaf(13, 15, -2.75, 11, 2); leaf(12, 15, -0.4, 11, 2); leaf(12.5, 15, -2.15, 13, 3); leaf(12.5, 15, -0.98, 13, 3); leaf(12.5, 15, -1.57, 14, 3)
    for (let y = 0; y < 8; y += 1) for (let x = Math.round(y < 2 ? 0 : 1 + y * 0.24); x < 13 - Math.round(y < 2 ? 0 : 1 + y * 0.24); x += 1) {
      put(art, 6 + x, 16 + y, shade(CLAY, 0.9 - x / 13 * 0.5 - (y === 2 ? 0.24 : 0)))
    }
  },
  picture(art) {
    const frame = (x: number, y: number, wide: number, high: number) => {
      rect(art, x, y, wide, high, GOLD[2]); rect(art, x, y, wide, 1, GOLD[5]); rect(art, x, y, 1, high, GOLD[4])
      rect(art, x + 2, y + 2, wide - 4, high - 4, SKY[4])
    }
    line(art, 8, 0, 3, 4, BLACK[3]); line(art, 8, 0, 13, 4, BLACK[3]); frame(1, 4, 15, 13)
    for (let x = 0; x < 11; x += 1) {
      const top = 13 - Math.max(0, 5 - Math.abs(x - 4)) - (x > 6 ? Math.max(0, 3 - Math.abs(x - 9)) : 0)
      for (let y = top; y < 15; y += 1) put(art, 3 + x, y, y === top && x < 9 ? WHITE[5] : RAMPS.slate[y - top < 3 ? 3 : 2])
    }
    disc(art, 11.5, 8, 1.5, 1.5, GOLD[4])
    // And a smaller one, of a flower.
    frame(15, 12, 10, 12); rect(art, 17, 14, 6, 8, CREAM[5]); rect(art, 19, 18, 1, 4, LEAF[2]); put(art, 20, 20, LEAF[3])
    for (const [a, b] of [[0, -1], [-1, 0], [1, 0], [0, 1]]) put(art, 19 + a, 17 + b, RED[3])
    put(art, 19, 17, GOLD[4])
  },
  stove(art) {
    block(art, 3, 7, 20, 17, WHITE, 0.94, 0.3)
    rect(art, 2, 5, 22, 3, BLACK[2]); rect(art, 2, 5, 22, 1, BLACK[4])
    // Two flames on top of it, one with nothing on it.
    for (const x of [6, 16]) {
      rect(art, x, 4, 5, 1, BLACK[1])
      for (const [a, b, tone] of [[0, 3, 3], [2, 2, 4], [2, 3, 5], [4, 3, 3], [1, 3, 4], [3, 3, 4], [2, 1, 3]] as const) {
        put(art, x + a, b, tone === 5 ? WHITE[5] : RAMPS.cobalt[tone])
      }
    }
    for (let nth = 0; nth < 4; nth += 1) { rect(art, 5 + nth * 5, 9, 2, 2, RED[3]); put(art, 5 + nth * 5, 9, RED[5]) }
    rect(art, 5, 13, 16, 9, STEEL[1]); rect(art, 6, 15, 14, 6, BLACK[1]); rect(art, 7, 18, 12, 3, RAMPS.orange[3])
    rect(art, 8, 19, 10, 2, GOLD[4]); rect(art, 6, 13, 14, 1, STEEL[4])
  },
  pot(art) {
    for (let y = 0; y < 12; y += 1) for (let x = 0; x < 18; x += 1) if (!(y > 9 && (x < y - 9 || x > 17 - y + 9))) {
      put(art, 4 + x, 11 + y, shade(RAMPS.cobalt, 0.92 - x / 18 * 0.6))
    }
    rect(art, 3, 10, 20, 2, RAMPS.cobalt[5]); rect(art, 3, 11, 20, 1, RAMPS.cobalt[1])
    for (const x of [0, 22]) { rect(art, x, 13, 4, 1, BLACK[3]); rect(art, x, 16, 4, 1, BLACK[1]); rect(art, x === 0 ? 0 : 25, 13, 1, 4, BLACK[2]) }
    // Its lid is not quite on it, and it steams.
    for (let y = 0; y < 4; y += 1) rect(art, 5 + (3 - y) * 2, 6 + y, 16 - (3 - y) * 4, 1, RAMPS.cobalt[y === 0 ? 5 : 4])
    rect(art, 11, 4, 4, 2, BLACK[2]); rect(art, 11, 4, 4, 1, BLACK[4])
  },
  table(art) {
    for (let y = 0; y < 6; y += 1) rect(art, 4 - Math.floor(y * 0.6), 5 + y, 18 + Math.floor(y * 0.6) * 2, 1, WOOD[y === 2 || y === 4 ? 4 : 5])
    rect(art, 1, 11, 24, 3, WOOD[3]); rect(art, 1, 13, 24, 1, WOOD[1])
    for (const [x, high, tone] of [[6, 7, 1], [18, 7, 1], [2, 10, 3], [21, 10, 3]] as const) {
      rect(art, x, 14, 3, high, WOOD[tone]); rect(art, x, 14, 1, high, WOOD[tone + 1])
    }
  },
  chair(art) {
    // Its back is at the left, and its seat comes to the right.
    for (const x of [6, 17]) { rect(art, x, 1, 2, 14, WOOD[4]); rect(art, x + 1, 1, 1, 14, WOOD[2]) }
    for (const y of [2, 6, 10]) { rect(art, 8, y, 9, 2, WOOD[5]); rect(art, 8, y + 1, 9, 1, WOOD[3]) }
    for (let y = 0; y < 4; y += 1) rect(art, 5 - Math.floor(y / 2), 14 + y, 16 + Math.floor(y / 2) * 2, 1, RED[y === 3 ? 2 : 4])
    rect(art, 4, 17, 18, 2, WOOD[3]); rect(art, 4, 18, 18, 1, WOOD[1])
    for (const [x, high] of [[4, 6], [19, 6]] as const) { rect(art, x, 19, 3, high, WOOD[3]); rect(art, x, 19, 1, high, WOOD[5]) }
    for (const x of [8, 16]) rect(art, x, 19, 2, 3, WOOD[1])
  },
  bed(art) {
    rect(art, 1, 4, 3, 19, WOOD[4]); rect(art, 3, 4, 1, 19, WOOD[2]); rect(art, 22, 11, 3, 12, WOOD[4])
    rect(art, 24, 11, 1, 12, WOOD[2]); rect(art, 4, 18, 18, 3, WOOD[3]); rect(art, 4, 20, 18, 1, WOOD[1])
    block(art, 4, 13, 18, 5, WHITE, 0.96, 0.2)
    for (let y = 0; y < 5; y += 1) for (let x = 0; x < 7; x += 1) if (!((x === 0 || x === 6) && (y === 0 || y === 4))) {
      put(art, 5 + x, 9 + y, WHITE[y > 3 ? 3 : x > 5 ? 4 : 5])
    }
    // A quilt of two colors.
    for (let y = 0; y < 8; y += 1) for (let x = 0; x < 11; x += 1) if (!(y === 0 && x < 1)) {
      put(art, 11 + x, 11 + y, (Math.floor(x / 3) + Math.floor(y / 3)) % 2 ? RAMPS.cobalt[y === 7 ? 2 : 3] : RAMPS.cobalt[y === 7 ? 3 : 5])
    }
  },
  cups(art) {
    // As many as there are on two shelves.
    for (const [x, y, ramp] of [[1, 1, RAMPS.mint], [13, 1, RED], [1, 14, RAMPS.ochre], [13, 14, RAMPS.cobalt]] as const) cup(art, x, y, 9, 9, ramp)
    for (const y of [10, 23]) { rect(art, 0, y, 26, 2, WOOD[4]); rect(art, 0, y + 1, 26, 1, WOOD[2]) }
  },
  cup(art) {
    cup(art, 2, 5, 17, 17, RAMPS.mint)
    for (const [a, b] of [[19, 9], [20, 9], [21, 9], [22, 10], [23, 11], [23, 12], [23, 13], [22, 14], [21, 15], [20, 16], [19, 16]]) {
      rect(art, a, b, 1, 2, RAMPS.mint[3])
    }
  },
  glass(art) {
    for (let y = 0; y < 21; y += 1) {
      const slant = Math.floor(y / 7), left = 5 + slant, right = 20 - slant
      for (let x = left; x <= right; x += 1) {
        put(art, x, 2 + y, y > 17 ? WHITE[x > 15 ? 2 : 4] : x === left || x === right ? SKY[2] : x === left + 2 || x === left + 3 ? WHITE[5] : color('dcedf2'))
      }
    }
    disc(art, 12.5, 3, 7.6, 2, SKY[2]); disc(art, 12.5, 3, 6.2, 1.2, WHITE[5]); rect(art, 16, 7, 1, 10, SKY[5])
  },
  menu(art) {
    // A cover of leather, and in it a sheet with something to eat, and what it costs.
    block(art, 4, 1, 18, 23, RED, 0.7, 0.3); rect(art, 6, 3, 14, 19, CREAM[5]); rect(art, 19, 3, 1, 19, CREAM[3])
    rect(art, 9, 5, 1, 6, BLACK[2]); rect(art, 8, 5, 1, 2, BLACK[2]); rect(art, 10, 5, 1, 2, BLACK[2])
    rect(art, 15, 5, 1, 6, BLACK[2]); rect(art, 16, 5, 1, 3, BLACK[2]); disc(art, 12.5, 8, 1.6, 1.8, STEEL[2])
    for (const [y, wide] of [[13, 6], [16, 5], [19, 7]] as const) {
      rect(art, 8, y, wide, 1, WOOD[2]); rect(art, 17, y, 1, 1, GOLD[2]); rect(art, 16, y, 1, 1, GOLD[2])
    }
  },
  pastry(art) {
    // A crescent and a bun with a cherry, on one plate.
    const baked = RAMPS.ochre
    for (let turn = 0.12; turn < 0.94; turn += 0.01) {
      const way = Math.PI * (1 + turn), thick = 1.2 + Math.sin((turn - 0.06) / 0.9 * Math.PI) * 3.4, [x, y] = [8.5 + Math.cos(way) * 6, 16 + Math.sin(way) * 7]
      disc(art, x, y, thick, thick, baked[Math.floor(turn * 7.2) % 2 ? 3 : 4])
    }
    for (const turn of [0.28, 0.42, 0.56, 0.7]) {
      const way = Math.PI * (1 + turn)
      line(
        art, Math.round(8.5 + Math.cos(way) * 3.4), Math.round(16 + Math.sin(way) * 4), Math.round(8.5 + Math.cos(way) * 8.8),
        Math.round(16 + Math.sin(way) * 9.8), baked[1]
      )
    }
    for (let y = 0; y < 8; y += 1) for (let x = 0; x < 11; x += 1) if (((x - 5) / 5.6) ** 2 + ((y - 6) / 6.2) ** 2 < 1) {
      put(art, 14 + x, 10 + y, y < 3 ? RAMPS.pink[x < 5 ? 5 : 4] : shade(baked, 0.84 - x / 11 * 0.4))
    }
    disc(art, 19, 8.6, 1.9, 1.8, RED[2]); put(art, 18, 8, RED[4])
    rect(art, 1, 18, 24, 2, WHITE[5]); rect(art, 3, 20, 20, 1, WHITE[3]); rect(art, 1, 19, 24, 1, WHITE[3])
  },
  lamp(art) {
    for (let y = 0; y < 10; y += 1) {
      const half = 4.4 + y * 0.5
      for (let x = Math.ceil(12.5 - half); x <= 12.5 + half; x += 1) put(art, x, 3 + y, GOLD[y > 8 ? 3 : x < 11 ? 5 : x < 17 ? 4 : 3])
    }
    rect(art, 12, 13, 2, 8, CLAY[3]); rect(art, 12, 13, 1, 8, CLAY[5]); disc(art, 12.5, 17, 2.6, 2.4, CLAY[3])
    disc(art, 12, 16.4, 1.2, 1.2, CLAY[5]); rect(art, 8, 21, 10, 2, CLAY[4]); rect(art, 8, 22, 10, 1, CLAY[2])
  },
  hammer(art) {
    for (let y = 7; y < 25; y += 1) { rect(art, 10, y, 4, 1, WOOD[4]); put(art, 10, y, WOOD[5]); put(art, 13, y, WOOD[2]) }
    rect(art, 9, 20, 6, 5, RED[3])
    rect(art, 9, 20, 2, 5, RED[4]); rect(art, 14, 20, 1, 5, RED[1])
    // Flat where it strikes, and split at the other end, to pull nails out with.
    block(art, 1, 1, 4, 9, STEEL, 0.96, 0.3); block(art, 5, 2, 5, 7, STEEL, 0.8, 0.2); block(art, 9, 1, 6, 8, STEEL, 0.94, 0.4)
    for (let x = 0; x < 9; x += 1) {
      const top = 1 + Math.round((x / 8) ** 1.7 * 5), high = Math.max(2, 7 - Math.round(x * 0.62))
      for (let y = 0; y < high; y += 1) put(art, 15 + x, top + y, STEEL[y < 1 ? 5 : y < high - 1 ? 4 : 2])
    }
    line(art, 18, 5, 23, 8, STEEL[1])
  },
  saw(art) {
    for (let x = 0; x < 19; x += 1) {
      const high = 4 + Math.round(x * 0.34)
      for (let y = 0; y < high; y += 1) put(art, 1 + x, 16 - high + y, STEEL[y < 1 ? 5 : y > high - 3 ? 2 : 4])
      if (x % 3 !== 2) put(art, 1 + x, 16, STEEL[2])
      if (x % 3 === 0) put(art, 1 + x, 17, STEEL[1])
    }
    for (let y = 0; y < 13; y += 1) for (let x = 0; x < 8; x += 1) {
      const hole = ((x - 3.6) / 1.7) ** 2 + ((y - 6) / 3.2) ** 2 < 1
      if (!hole && !((x === 0 || x === 7) && (y === 0 || y === 12))) put(art, 17 + x, 6 + y, WOOD[x < 2 ? 5 : x < 6 ? 4 : 2])
    }
  },
  wrench(art) {
    pole(art, 8, 17, 17, 8, 5, STEEL)
    for (const [cx, cy, sx, sy] of [[19, 6, 1, -1], [6, 19, -1, 1]]) for (let y = -6; y <= 6; y += 1) for (let x = -6; x <= 6; x += 1) {
      const far = Math.hypot(x, y), along = (x * sx + y * sy) / Math.SQRT2, off = Math.abs(x * sy - y * sx) / Math.SQRT2
      if (far < 5.7 && !(along > -0.8 && off < 2.3)) put(art, cx + x, cy + y, STEEL[x + y < -3 ? 5 : x + y < 3 ? 4 : 2])
    }
  },
  paint(art) {
    for (let x = 0; x < 15; x += 1) { const y = 9 - Math.round(Math.sqrt(Math.max(0, 1 - ((x - 7) / 7.4) ** 2)) * 8); put(art, 3 + x, y, STEEL[1]) }
    block(art, 3, 10, 15, 14, STEEL, 0.94, 0.5); disc(art, 10, 10.4, 7.6, 2.4, STEEL[1]); disc(art, 10, 10.4, 6.6, 1.7, RED[3])
    // It runs down the side of its tin.
    for (const [x, long] of [[5, 7], [6, 9], [7, 5], [8, 5], [9, 8], [10, 4], [13, 6], [14, 4]] as const) rect(art, x, 11, 1, long, RED[x < 8 ? 4 : 3])
    pole(art, 24, 1, 20, 13, 3, WOOD); rect(art, 17, 13, 5, 2, STEEL[3])
    for (let y = 0; y < 6; y += 1) rect(art, 17, 15 + y, y > 4 ? 3 : 5, 1, RED[y < 1 ? 5 : 3])
  },
  wood(art) {
    const log = (x: number, y: number) => {
      disc(art, x, y, 5.6, 5.4, WOOD[2]); disc(art, x, y, 4.5, 4.3, WOOD[5]); disc(art, x, y, 3.2, 3, WOOD[4])
      disc(art, x, y, 2.1, 1.9, WOOD[5]); disc(art, x, y, 0.8, 0.8, WOOD[3])
    }
    const bark = (x: number, y: number) => { for (let far = 0; far < 5; far += 1) disc(art, x + 5 - far, y - 2.4 + far * 0.5, 5.4, 5.2, WOOD[far % 2 ? 1 : 2]) }
    bark(12, 8); bark(6.5, 18); bark(17.4, 18); log(12, 8.4); log(6.4, 18.4); log(17.4, 18.4)
  },
  cat(art) {
    const [fur, dark, belly] = [RAMPS.orange, RAMPS.orange[2], CREAM[5]]
    for (let y = 0; y < 12; y += 1) {
      const half = 4 + y * 0.42
      for (let x = Math.ceil(11.5 - half); x <= 11.5 + half; x += 1) put(art, x, 12 + y, shade(fur, 0.86 - ((x - 11.5 + half) / half / 2) * 0.4))
    }
    for (const [x, y] of [[20, 23], [21, 23], [22, 22], [23, 21], [23, 20], [23, 19], [22, 18], [21, 17]]) rect(art, x, y - 1, 2, 2, y < 19 ? belly : fur[3])
    disc(art, 11.5, 8.5, 7.2, 5.8, fur[3]); disc(art, 10.6, 7.6, 5.4, 4.2, fur[4])
    for (const [x, side] of [[5, 1], [18, -1]]) for (let y = 0; y < 5; y += 1) for (let a = 0; a <= y; a += 1) {
      put(art, x + side * (a - 1), y, a === 1 && y > 2 ? RAMPS.pink[4] : fur[side > 0 ? 4 : 3])
    }
    for (const x of [10, 12]) rect(art, x, 3, 1, 2, dark)
    for (const x of [7, 14]) { rect(art, x, 7, 2, 3, LEAF[4]); rect(art, x + (x < 10 ? 1 : 0), 7, 1, 3, BLACK[0]) }
    rect(art, 11, 10, 2, 1, RAMPS.pink[3]); put(art, 10, 12, dark); put(art, 11, 11, dark); put(art, 12, 11, dark); put(art, 13, 12, dark)
    disc(art, 11.5, 18, 2.4, 4, belly)
    for (const x of [7, 13]) { rect(art, x, 22, 4, 2, belly); put(art, x + 2, 23, dark) }
  },
  box(art) {
    // Of cardboard, a corner toward whoever looks at it, with a strip of tape.
    for (let x = 0; x < 12; x += 1) {
      const down = Math.floor(x / 2.4)
      rect(art, 1 + x, 8 + down, 1, 11, CARD[4]); rect(art, 24 - x, 8 + down, 1, 11, CARD[2])
    }
    for (let y = 0; y < 10; y += 1) {
      const half = y < 5 ? y * 2.4 + 1 : (9 - y) * 2.4 + 1
      for (let x = Math.ceil(12.5 - half); x <= 12.5 + half; x += 1) put(art, x, 3 + y, CARD[5])
    }
    for (let nth = 0; nth < 13; nth += 1) {
      const [x, y] = [7 + nth, 5.4 + nth * 0.42]
      rect(art, Math.round(x), Math.round(y), 2, 1, CREAM[4])
      rect(art, Math.round(x), Math.round(y) + 1, 2, 1, CREAM[3])
    }
    rect(art, 18, 11, 3, 4, CREAM[3]); line(art, 12, 13, 12, 23, CARD[1]); line(art, 1, 8, 12, 13, CARD[2]); line(art, 24, 8, 13, 13, CARD[1])
  },
  letter(art) {
    block(art, 1, 5, 24, 16, WHITE, 0.98, 0.2)
    for (let x = 0; x < 12; x += 1) {
      const y = Math.round(x * 0.8)
      put(art, 1 + x, 5 + y, WHITE[1]); put(art, 24 - x, 5 + y, WHITE[1])
      if (x < 9) { put(art, 1 + x, 20 - Math.round(x * 0.7), WHITE[2]); put(art, 24 - x, 20 - Math.round(x * 0.7), WHITE[2]) }
    }
    // Sealed with wax.
    disc(art, 12.5, 14, 3.4, 3.2, RED[2]); disc(art, 12, 13.4, 2.2, 2, RED[4])
    stamp(art, fromRows(['.r.r.', 'rrrrr', 'rrrrr', '.rrr.', '..r..'], { r: RED[1] }), 10, 12)
  },
  brambles(art) {
    // One cane that curls up as they do everywhere in the villages, a smaller one before it, and a letter caught in them.
    const cane = (x: number, up: number, cx: number, cy: number, r: number, turns: number, side: 1 | -1) => {
      const way: [number, number, number][] = []
      for (let y = 25; y > up; y -= 0.5) way.push([x, y, side > 0 ? Math.PI : 0])
      for (let turn = 0; turn < turns * Math.PI * 2; turn += 0.08) {
        const far = r * (1 - turn / (turns * Math.PI * 2) * 0.62), at2 = side > 0 ? Math.PI + turn : -turn
        way.push([cx + Math.cos(at2) * far, cy + Math.sin(at2) * far, at2])
      }
      way.forEach(([px, py, out], nth) => {
        if (nth % 21 === 12 && nth < way.length * 0.7) for (let far = 1; far < 4; far += 1) {
          const [a, b] = [Math.round(px + Math.cos(out) * (far + 0.6)), Math.round(py + Math.sin(out) * (far + 0.6))]
          put(art, a, b, BRAMBLE[far > 2 ? 5 : 4])
          if (far < 2) { put(art, a, b + 1, BRAMBLE[4]); put(art, a, b - 1, BRAMBLE[4]) }
        }
      })
      for (const [px, py] of way) disc(art, px, py, 1.5, 1.5, BRAMBLE[2])
      for (const [px, py] of way) put(art, Math.round(px - 0.7), Math.round(py - 0.7), BRAMBLE[4])
    }
    cane(4, 11, 13, 11, 9, 1.35, 1); cane(22, 20, 17.6, 20, 4.4, 0.7, -1)
    for (let y = 0; y < 3; y += 1) rect(art, 3 - y * 2 + (y > 1 ? 1 : 0), 23 + y, 20 + y * 4 - (y > 1 ? 2 : 0), 1, BRAMBLE[y === 0 ? 2 : 1])
    const letter = sprite(9, 9)
    stamp(letter, fromRows(['y..y..y', '.y.y.y.', '..yyy..', '..yyy..', '.y.y.y.', 'y..y..y'], { y: GOLD[4] }), 1, 1)
    outline(letter, BLACK[0]); stamp(art, letter, 6, 15)
  },
}

/** What has no edge of its own: steam, and light. */
const AFTER: Record<string, (art: Sprite) => void> = {
  pot(art) {
    for (const [x, y] of [[5, 6], [4, 5], [4, 4], [5, 3], [5, 2], [4, 1], [22, 7], [23, 6], [23, 5], [22, 4], [22, 3], [23, 2]]) put(art, x, y, STEEL[2])
  },
  lamp(art) {
    for (const [x1, y1, x2, y2] of [[4, 17, 2, 19], [7, 17, 6, 20], [23, 17, 25, 19], [20, 17, 21, 20], [4, 5, 2, 4], [23, 5, 25, 4], [13, 1, 13, 0]]) {
      line(art, x1, y1, x2, y2, GOLD[2])
    }
  },
}

/** Only as much of a picture as has anything in it. */
function trimmed(art: Sprite): Sprite {
  let [left, top, right, low] = [art.width, art.height, -1, -1]
  for (let y = 0; y < art.height; y += 1) for (let x = 0; x < art.width; x += 1) if (at(art, x, y) !== CLEAR) {
    left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); low = Math.max(low, y)
  }
  return crop(art, left, top, right - left + 1, low - top + 1)
}
export const NOUNS = Object.keys(THINGS)
const made = new Map<string, Sprite>()
export function nounPicture(id: string): Sprite | null {
  const known = made.get(id), draw = Object.hasOwn(THINGS, id) ? THINGS[id] : null
  if (known || !draw) return known ?? null
  const inner = sprite(SIZE, SIZE), art = sprite(SIZE + 2, SIZE + 2)
  draw(inner); stamp(art, inner, 1, 1); outline(art, BLACK[0], RAMPS.shingle[0]); AFTER[id]?.(art)
  const picture = trimmed(art)
  made.set(id, picture)
  return picture
}
