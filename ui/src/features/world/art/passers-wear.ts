import { CLEAR, RAMPS, mix, type Color, type Ramp } from './palette'
import { at, disc, fromRows, line, outline, put, rect, shade, sprite, stamp, type Sprite } from './pixels'
import { PORTRAIT_SIZE } from './portraits'

/** What the people on a square wear and how they do their hair, wherever a portrait does not show that as clearly as the game needs it. All
 * of it is painted into a portrait before its colors are the real ones. */

/** What stands for the shirt, the hair and the headscarf until then, in colors that nothing else in a portrait has. So each of them is found
 * in it, however it was drawn. */
export const STANDINS = { shirt: 'tin', hair: 'slate', scarf: 'mint' } as const
/** The shadow under the brim of a hat. */
export const shaded = (tone: Color): Color => mix(tone, RAMPS.black[0], 0.24)
const [cloth, strands, scarf] = [RAMPS[STANDINS.shirt], RAMPS[STANDINS.hair], RAMPS[STANDINS.scarf]]
const [IS_SHIRT, IS_HAIR, IS_SCARF] = [cloth, strands, scarf].map((tones): ReadonlySet<Color> => new Set(tones.flatMap(tone => [tone, shaded(tone)])))
const CX = PORTRAIT_SIZE / 2
const AROUND = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const

function each(from: number, to: number, visit: (x: number, y: number) => void): void { for (let y = from; y < to; y += 1) for (let x = 0; x < PORTRAIT_SIZE; x += 1) visit(x, y) }

/** The dark line around somebody comes last, when they have all they wear. */
export function unlined(art: Sprite): Sprite {
  const bare = { ...art, data: art.data.slice() }, edge = (tone: Color) => tone === RAMPS.black[0] || tone === RAMPS.shingle[0]
  each(0, PORTRAIT_SIZE, (x, y) => { if (edge(at(art, x, y)) && AROUND.some(([a, b]) => y + b < art.height && at(art, x + a, y + b) === CLEAR)) put(bare, x, y, CLEAR) })
  return bare
}

/** A headscarf ends over the chest, so that one sees what color the shirt is, and has a hem around the face. */
export function hemmed(art: Sprite, skin: Ramp): void {
  const face = new Set<Color>(skin), before = { ...art, data: art.data.slice() }
  each(12, PORTRAIT_SIZE, (x, y) => {
    if (!IS_SCARF.has(at(art, x, y))) return
    const aside = Math.abs(x - CX + 0.5), hem = 57 - (aside / 19) ** 2 * 9, shoulder = 11 + Math.sqrt(Math.max(0, y - 49) * 22)
    if (y >= hem) put(art, x, y, aside > shoulder ? CLEAR : shade(cloth, 0.7 - (x - CX) / 29 * 0.3))
    else if (y >= hem - 2) put(art, x, y, scarf[y >= hem - 1 ? 0 : 1])
    else if (AROUND.some(([a, b]) => face.has(at(before, x + a, y + b)))) put(art, x, y, scarf[2])
  })
}

/** Nothing of their hair stands up beside a hat. */
export function pressed(art: Sprite): void {
  each(0, 15, (x, y) => { const tone = at(art, x, y); if (IS_HAIR.has(tone) || (y < 12 && tone === RAMPS.black[0])) put(art, x, y, CLEAR) })
}

/** Curls hang down at both sides as well, where a hat leaves them to be seen. */
export function curls(art: Sprite, seed: number): void {
  for (const side of [-1, 1]) for (const [out, y, r] of [[17.4, 23, 4], [19.4, 29, 4.2], [18.6, 35.5, 4.2], [17, 41, 4], [12.5, 45, 3.4]] as const) {
    const x = CX + side * out - (side > 0 ? 1 : 0), light = side < 0 ? 1 : 0, [px, py] = [Math.round(x), Math.round(y)]
    disc(art, x, y, r, r - 0.2, strands[1 + light]); disc(art, x - 0.8, y - 0.8, r - 1.2, r - 1.4, strands[2 + light])
    put(art, px - 2, py - 2, strands[4 + light]); put(art, px - 1, py - 2, strands[3 + light]); put(art, px + (seed >> 2) % 2, py + 1, strands[1])
  }
}

/** Under a hat there is no room for a bun, so it is worn lower, beside the neck, and on the side where nothing hides it. */
export function lowBun(art: Sprite, side: -1 | 1): void {
  const bun = sprite(art.width, art.height), x = CX + side * 18
  disc(bun, x, 41, 7, 6.6, strands[2]); disc(bun, x - 1, 40, 5.4, 5, strands[3]); disc(bun, x - 2.4, 38.4, 2.4, 1.6, strands[5]); line(bun, x - 4, 44, x + 3, 42, strands[1])
  bun.data.forEach((tone, n) => { if (tone !== CLEAR && (art.data[n] === CLEAR || IS_SHIRT.has(art.data[n]))) art.data[n] = tone })
}

/** Braids begin beside the eyes with a ribbon, so that they are still braids for whoever sees nothing of their ends. */
export function braids(art: Sprite): void {
  for (const side of [-1, 1]) {
    const x = CX + side * 18.4 - (side > 0 ? 1 : 0), light = side < 0 ? 1 : 0
    for (let y = 33; y < PORTRAIT_SIZE; y += 5.4) {
      disc(art, x, y + 1, 4.4, 3.1, strands[1]); disc(art, x, y, 4.4, 2.9, strands[2 + light]); disc(art, x - 1, y - 0.6, 2.8, 1.6, strands[3 + light])
      put(art, Math.round(x) - 2, Math.round(y) - 1, strands[5])
    }
    disc(art, x, 29, 3.4, 2, RAMPS.cream[5]); rect(art, Math.round(x) - 1, 28, 2, 3, RAMPS.cream[2])
  }
}

/** A cap has a peak that points a little to the side, which no other hat has. */
export function cap(art: Sprite): void {
  for (let y = 3; y < 19; y += 1) for (let x = -19; x < 19; x += 1) {
    const round = Math.sqrt(Math.max(0, 1 - ((y - 18) / 14.5) ** 2)), across = x + 0.5
    if (Math.abs(across) > 18.4 * round) continue
    const seam = Math.abs(across + 8.5 * round) < 0.6 || Math.abs(across - 7.5 * round) < 0.6
    put(art, CX + x, y, seam ? cloth[2] : shade(cloth, 0.72 - x / 19 * 0.34 - Math.max(0, y - 13) * 0.03))
  }
  for (let y = 15; y < 24; y += 1) for (let x = -28; x < 14; x += 1) {
    const [a, b] = [(x + 7.5) / 19.5, (y - 15) / 8]
    if (a * a + b * b > 1) continue
    const under = a * a + (b + 0.24) ** 2 > 1
    put(art, CX + x, y, cloth[under ? 1 : y < 17 ? 2 : x < -8 ? 5 : x < 4 ? 4 : 3])
  }
  rect(art, CX - 2, 2, 4, 2, cloth[2]); rect(art, CX - 2, 2, 2, 1, cloth[4])
}

/** The knot of a tie sits where the collar meets, and a beard hangs over it. */
export function tie(art: Sprite, own: Ramp): void {
  const on = (x: number, y: number, tone: Color) => { if (!IS_HAIR.has(at(art, x, y))) put(art, x, y, tone) }
  for (let y = 49; y < 57; y += 1) for (let x = -8; x < 8; x += 1) on(CX + x, y, cloth[x < 0 ? 4 : 3])
  for (const side of [-1, 1]) for (let step = 0; step < 7; step += 1) for (let thick = 0; thick < 3; thick += 1) {
    on(CX + side * (8 - step) - (side > 0 ? 1 : 0), 47 + step + thick, cloth[thick === 2 ? 1 : side < 0 ? 5 : 4])
  }
  for (let y = 50; y < PORTRAIT_SIZE; y += 1) {
    const half = y < 55 ? 3.4 - Math.abs(y - 51) * 0.36 : 2.4 + (y - 55) * 0.34
    for (let x = Math.ceil(-half - 1); x <= half; x += 1) {
      const edge = x < -half || x + 1 > half, stripe = (x + y * 1.4 + 40) % 7 < 2.4
      on(CX + x, y, edge ? own[0] : y === 54 ? own[1] : stripe ? RAMPS.cream[4] : own[x < 0 ? 4 : 3])
    }
  }
}

/** Its tips are turned up, and the chin is bare: that is no beard. */
export function mustache(art: Sprite): void {
  const rows = ['m.............m', 'mm...mm.mm...mm', '.lmmllmmmllmmm.', '.emmmmmmmmmmme.', '..deeed.deeed..']
  stamp(art, fromRows(rows, { d: strands[0], e: strands[1], m: strands[3], l: strands[4] }), CX - 7, 37)
}

// --- What has colors of its own ---

/** Rings that are large enough to be seen, in gold or in what stands out from fair hair. */
export function earrings(art: Sprite, fair: boolean): void {
  const tones = fair ? RAMPS.teal : RAMPS.gold, ring = sprite(8, 10)
  disc(ring, 3.5, 5.5, 3, 3.2, tones[3]); disc(ring, 3.5, 5.6, 1.4, 1.6, CLEAR); rect(ring, 3, 1, 1, 2, tones[4])
  put(ring, 2, 4, tones[5]); put(ring, 1, 5, tones[5]); put(ring, 5, 7, tones[2])
  outline(ring, RAMPS.black[0]); stamp(art, ring, CX - 18, 35); stamp(art, ring, CX + 12, 35)
}

/** A blossom as large as an ear, at the side where the hair is parted. */
export function flower(art: Sprite, fair: boolean): void {
  const petals = fair ? RAMPS.violet : RAMPS.pink, bloom = sprite(18, 17)
  for (let nth = 0; nth < 5; nth += 1) {
    const turn = nth / 5 * Math.PI * 2 - Math.PI / 2, [x, y] = [8.5 + Math.cos(turn) * 4.4, 8 + Math.sin(turn) * 4.2]
    disc(bloom, x, y, 3.3, 3.1, petals[3]); disc(bloom, x - 0.6, y - 0.6, 2, 1.8, petals[4])
  }
  disc(bloom, 8.5, 8, 2.2, 2, RAMPS.gold[4]); put(bloom, 9, 9, RAMPS.gold[2]); put(bloom, 7, 7, RAMPS.gold[5])
  outline(bloom, RAMPS.black[0], petals[0]); stamp(art, bloom, CX - 22, 4)
}
