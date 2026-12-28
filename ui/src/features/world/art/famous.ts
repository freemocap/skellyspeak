import { hash2 } from '../../../domain/world/noise'
import { ACCENTS, RAMPS, type Color, type Ramp } from './palette'
import { disc, line, outline, put, rect, sprite, type Sprite } from './pixels'

/** The one building of a city that people everywhere know, as it really stands there. Every other city has what
 * people build in its part of the world (`cityscape.ts`). */
const CITIES = {
  'city-paris': 'eiffel', 'city-london': 'big-ben', 'city-new-york': 'liberty', 'city-rome-2': 'colosseum', 'city-cairo': 'pyramids', 'city-agra': 'taj-mahal',
  'city-rio-de-janeiro': 'redeemer', 'city-sydney': 'opera-house', 'city-dubai': 'burj-khalifa', 'city-barcelona': 'sagrada-familia', 'city-berlin': 'television-tower',
  'city-athens': 'parthenon', 'city-istanbul': 'hagia-sophia', 'city-moscow': 'saint-basil', 'city-tokyo': 'tokyo-tower', 'city-shanghai': 'oriental-pearl', 'city-beijing': 'temple-of-heaven',
  'city-kuala-lumpur': 'petronas', 'city-singapore': 'marina-bay', 'city-san-francisco': 'golden-gate', 'city-seattle': 'space-needle', 'city-toronto': 'cn-tower', 'city-mumbai': 'gateway-of-india',
  'city-hyderabad': 'charminar', 'city-buenos-aires': 'obelisk', 'city-mexico-city': 'angel', 'city-brussels': 'atomium', 'city-st-louis': 'gateway-arch', 'city-auckland': 'sky-tower',
  'city-cape-town': 'table-mountain', 'city-bangkok': 'wat-arun', 'city-jakarta': 'monas', 'city-seoul': 'namsan', 'city-taipei': 'taipei-101', 'city-casablanca': 'square-minaret', 'city-marrakesh': 'square-minaret',
  'city-tehran': 'azadi', 'city-baku': 'flame-towers', 'city-astana': 'bayterek', 'city-kuwait-city': 'kuwait-towers', 'city-cologne': 'cathedral', 'city-vienna': 'giant-wheel', 'city-budapest': 'parliament',
  'city-prague': 'castle-hill', 'city-washington': 'capitol', 'city-havana': 'capitol', 'city-brasilia': 'brasilia', 'city-samarkand': 'registan', 'city-osaka': 'donjon', 'city-nagoya': 'donjon',
  'city-amritsar': 'golden-temple', 'city-delhi': 'lotus-temple', 'city-kathmandu': 'boudhanath', 'city-reykjavik': 'hallgrim', 'city-milan': 'marble-cathedral', 'city-sanaa': 'tower-houses',
} as const
export type Famous = (typeof CITIES)[keyof typeof CITIES]
export const FAMOUS: Readonly<Record<string, Famous>> = CITIES

/** Places are given in shares of the height: across from the middle, and up from the ground. */
class Pen {
  readonly art: Sprite
  readonly high: number
  constructor(art: Sprite, high: number) { this.art = art; this.high = high }
  x(across: number): number { return Math.round(this.art.width / 2 + across * this.high) }
  y(up: number): number { return Math.round(this.art.height - 2 - up * this.high) }
  /** A box from left to right and from below to above, at least one pixel large, with its shadow on the right. */
  box(left: number, right: number, below: number, above: number, tones: Ramp, tone = 4): void {
    const [x, y] = [this.x(left), this.y(above)], [wide, tall] = [Math.max(1, this.x(right) - x), Math.max(1, this.y(below) - y)]
    rect(this.art, x, y, wide, tall, tones[tone])
    if (wide > 2) { const dark = Math.max(1, wide >> 2); rect(this.art, x + wide - dark, y, dark, tall, tones[Math.max(1, tone - 2)]) }
    if (wide > 3) rect(this.art, x, y, 1, tall, tones[Math.min(5, tone + 1)])
  }
  /** Rows from below to above; `half` says how far each of them reaches from the middle. */
  rise(middle: number, below: number, above: number, half: (share: number) => number, tone: (share: number, row: number) => Color): void {
    const [from, to] = [this.y(below) - 1, this.y(above)]
    for (let y = from; y >= to; y -= 1) {
      const share = from === to ? 0 : (from - y) / (from - to), reach = half(share), x = this.x(middle - reach), wide = Math.max(1, this.x(middle + reach) - x)
      rect(this.art, x, y, wide, 1, tone(share, from - y))
      if (wide > 4) { put(this.art, x + wide - 1, y, RAMPS.black[3]) }
    }
  }
  ball(across: number, up: number, reach: number, tones: Ramp): void {
    const r = Math.max(0.8, reach * this.high), [x, y] = [this.x(across), this.y(up)]
    disc(this.art, x, y, r, r, tones[3])
    if (r > 1.4) disc(this.art, x - r * 0.25, y - r * 0.25, r * 0.6, r * 0.6, tones[4])
    if (r > 2) put(this.art, Math.round(x - r * 0.45), Math.round(y - r * 0.45), tones[5])
  }
  line(x1: number, y1: number, x2: number, y2: number, tone: Color): void { line(this.art, this.x(x1), this.y(y1), this.x(x2), this.y(y2), tone) }
  dot(across: number, up: number, tone: Color): void { put(this.art, this.x(across), this.y(up), tone) }
  /** A row of openings, as many as there is room for. */
  arches(left: number, right: number, below: number, above: number, tone: Color, gap = 3): void {
    const tall = Math.max(1, this.y(below) - this.y(above))
    for (let x = this.x(left) + 1; x < this.x(right) - 1; x += gap) rect(this.art, x, this.y(above), Math.max(1, gap - 2), tall, tone)
  }
}

/** A dome that is as high as it is wide at its foot, or `tall` times that. */
const dome = (pen: Pen, middle: number, foot: number, reach: number, tones: Ramp, tall = 1) => {
  pen.rise(middle, foot, foot + reach * tall, share => reach * Math.sqrt(Math.max(0, 1 - share * share)), share => tones[share > 0.55 ? 5 : 4])
}
const onion = (pen: Pen, middle: number, foot: number, reach: number, tones: Ramp, stripes: Ramp | null) => {
  pen.rise(middle, foot, foot + reach * 2.6, share => reach * (share < 0.4 ? 0.7 + share * 0.75 : Math.max(0.04, 1 - ((share - 0.4) / 0.6) ** 0.62)), (_, row) => (stripes && row % 2 ? stripes : tones)[4])
  pen.dot(middle, foot + reach * 2.75, RAMPS.gold[5])
}

const [iron, stone, white, sand, red] = [RAMPS.teak, RAMPS.stone, RAMPS.white, RAMPS.limestone, RAMPS.red]

const DRAWN: Readonly<Record<Famous, { wide: number; draw: (pen: Pen) => void }>> = {
  eiffel: { wide: 0.62, draw: pen => {
    for (const side of [-1, 1]) for (let up = 0; up < 0.36; up += 0.4 / pen.high) { const out = 0.27 * (1 - up / 0.36) ** 1.5 + 0.045; pen.box(side * out - 0.035, side * out + 0.035, up, up + 0.05, iron, side < 0 ? 4 : 3) }
    pen.box(-0.2, 0.2, 0.18, 0.215, iron, 5); pen.box(-0.11, 0.11, 0.36, 0.395, iron, 5)
    pen.rise(0, 0.39, 0.9, share => 0.062 * (1 - share) ** 1.2 + 0.014, (_, row) => iron[row % 3 ? 4 : 2]); pen.box(-0.035, 0.035, 0.88, 0.905, iron, 5); pen.box(-0.008, 0.008, 0.9, 1, iron, 4); pen.dot(0, 1, RAMPS.gold[5])
  } },
  'big-ben': { wide: 0.7, draw: pen => {
    pen.box(-0.32, 0.28, 0, 0.2, sand, 3); pen.arches(-0.32, 0.1, 0.04, 0.15, ACCENTS.windowGlow); for (const x of [-0.3, -0.18, -0.06]) pen.rise(x, 0.2, 0.28, share => 0.02 * (1 - share), () => sand[3])
    pen.box(0.08, 0.26, 0, 0.7, sand, 4); pen.box(0.055, 0.285, 0.55, 0.72, sand, 5); disc(pen.art, pen.x(0.17), pen.y(0.635), Math.max(1.4, 0.075 * pen.high), Math.max(1.4, 0.075 * pen.high), white[5]); pen.dot(0.17, 0.635, RAMPS.black[1]); if (pen.high > 40) pen.line(0.17, 0.635, 0.17, 0.69, RAMPS.black[1])
    pen.rise(0.17, 0.72, 0.96, share => 0.115 * (1 - share), (_, row) => RAMPS.charcoal[row % 3 ? 3 : 4]); pen.dot(0.17, 0.97, RAMPS.gold[4])
  } },
  liberty: { wide: 0.5, draw: pen => {
    pen.box(-0.2, 0.2, 0, 0.1, sand, 3); pen.box(-0.13, 0.13, 0.1, 0.34, sand, 4); pen.box(-0.16, 0.16, 0.31, 0.36, sand, 5)
    pen.rise(0, 0.36, 0.72, share => 0.1 - share * 0.045, (_, row) => RAMPS.tin[row % 4 === 3 ? 3 : 4]); pen.box(-0.045, 0.045, 0.72, 0.8, RAMPS.tin, 5)
    for (const x of [-0.07, -0.035, 0, 0.035, 0.07]) pen.dot(x, 0.835, RAMPS.tin[5])
    pen.box(-0.1, -0.05, 0.48, 0.58, RAMPS.cream, 4); pen.line(0.06, 0.68, 0.11, 0.9, RAMPS.tin[4]); pen.line(0.075, 0.68, 0.125, 0.9, RAMPS.tin[3]); pen.box(0.09, 0.15, 0.89, 0.92, RAMPS.gold, 3); pen.ball(0.12, 0.96, 0.03, RAMPS.gold)
  } },
  colosseum: { wide: 1.75, draw: pen => {
    const gap = pen.high > 34 ? 4 : 3, storey = (right: number, low: number, top: number) => { pen.box(-0.78, right, low, top, sand, 4); pen.box(-0.78, -0.68, low, top, sand, 3); pen.arches(-0.76, right - 0.02, low + 0.03, top - 0.07, sand[0], gap); rect(pen.art, pen.x(-0.8), pen.y(top), Math.max(1, pen.x(right + 0.02) - pen.x(-0.8)), 1, sand[5]) }
    storey(0.8, 0, 0.27); storey(0.72, 0.27, 0.53); storey(0.2, 0.53, 0.79); pen.box(-0.76, 0.02, 0.79, 1, sand, 4); pen.box(-0.76, -0.68, 0.79, 1, sand, 3); pen.arches(-0.7, 0, 0.87, 0.93, sand[1], 5)
    pen.rise(0.02, 0.79, 1, share => 0.13 * (1 - share), () => sand[3]); pen.rise(0.2, 0.53, 0.72, share => 0.16 * (1 - share), () => sand[3])
  } },
  pyramids: { wide: 2.2, draw: pen => {
    for (const [middle, tall, tones] of [[0.62, 0.62, 3], [-0.6, 0.8, 3], [0, 1, 4]] as const) pen.rise(middle, 0, tall, share => tall * 0.66 * (1 - share), (share, row) => RAMPS.sand[share > 0.86 && tall === 1 ? 5 : row % 3 ? tones : tones - 1])
    pen.box(0.7, 0.92, 0, 0.13, RAMPS.sand, 4); pen.box(0.87, 0.97, 0.06, 0.27, RAMPS.sand, 5)
  } },
  'taj-mahal': { wide: 1.5, draw: pen => {
    pen.box(-0.68, 0.68, 0, 0.1, white, 3); for (const x of [-0.62, 0.62, -0.46, 0.46]) { const tall = Math.abs(x) > 0.5 ? 0.78 : 0.62; pen.box(x - 0.025, x + 0.025, 0.1, tall, white, 4); dome(pen, x, tall, 0.04, white) }
    pen.box(-0.34, 0.34, 0.1, 0.46, white, 5); pen.rise(0, 0.1, 0.4, share => share < 0.6 ? 0.075 : 0.075 * (1 - (share - 0.6) / 0.5), () => RAMPS.indigo[2]); for (const x of [-0.22, 0.22]) pen.rise(x, 0.14, 0.34, share => share < 0.6 ? 0.035 : 0.035 * (1 - (share - 0.6) / 0.5), () => RAMPS.indigo[3])
    for (const x of [-0.22, 0.22]) dome(pen, x, 0.46, 0.07, white, 1.2); pen.box(-0.13, 0.13, 0.46, 0.53, white, 3); onion(pen, 0, 0.53, 0.165, white, null)
  } },
  redeemer: { wide: 1.35, draw: pen => {
    pen.rise(0, 0, 0.44, share => 0.62 * (1 - share) ** 0.8 + 0.06, (share, row) => RAMPS.lush[share > 0.84 ? 4 : row % 4 ? 2 : 3]); pen.box(-0.075, 0.075, 0.42, 0.5, stone, 4)
    pen.rise(0, 0.5, 0.88, share => 0.075 - share * 0.02, () => white[4]); pen.box(-0.32, 0.32, 0.775, 0.84, white, 5); for (const side of [-1, 1]) pen.rise(side * 0.13, 0.7, 0.78, share => 0.04 + share * 0.07, () => white[side < 0 ? 4 : 3]); pen.ball(0, 0.94, 0.045, white)
  } },
  'opera-house': { wide: 2.1, draw: pen => {
    pen.box(-0.98, 0.98, 0, 0.16, RAMPS.dirt, 4); pen.box(-0.94, 0.94, 0.16, 0.22, RAMPS.dirt, 5)
    for (const [foot, tall, lean] of [[0.86, 0.36, -1], [-0.86, 0.42, 1], [-0.52, 0.66, 1], [0.5, 0.54, -1], [-0.1, 0.78, 1]] as const) for (let up = 0; up <= tall; up += 0.5 / pen.high) { const share = up / tall, from = foot + lean * (share ** 1.7) * tall * 0.62, to = foot + lean * tall * (0.7 - 0.08 * share); pen.box(Math.min(from, to), Math.max(from, to), 0.22 + up, 0.22 + up + 0.03, white, share > 0.75 ? 5 : 4) }
  } },
  'burj-khalifa': { wide: 0.42, draw: pen => {
    for (const [left, right, tall] of [[-0.16, -0.08, 0.26], [0.07, 0.15, 0.34], [-0.11, -0.04, 0.46], [0.03, 0.1, 0.56], [-0.07, 0.02, 0.66], [-0.035, 0.05, 0.76]] as const) pen.box(left, right, 0, tall, RAMPS.sky, 4)
    pen.box(-0.025, 0.025, 0.7, 0.86, RAMPS.sky, 5); pen.box(-0.006, 0.006, 0.85, 1, RAMPS.silver, 5); pen.arches(-0.15, 0.14, 0.04, 0.22, RAMPS.cobalt[2])
  } },
  'sagrada-familia': { wide: 0.9, draw: pen => {
    pen.box(-0.34, 0.34, 0, 0.24, sand, 3); pen.rise(0, 0, 0.17, share => 0.07 * (1 - share), () => sand[0])
    for (const [x, tall] of [[-0.32, 0.6], [0.32, 0.58], [-0.12, 0.78], [0.12, 0.8], [-0.22, 0.7], [0.22, 0.72], [0, 1]] as const) { pen.rise(x, 0.1, tall, share => 0.052 * (1 - share ** 2.2) + 0.008, (_, row) => sand[row % 3 === 1 ? 2 : 4]); pen.dot(x, tall + 0.01, x === 0 ? RAMPS.gold[5] : [RAMPS.red[4], RAMPS.gold[4], RAMPS.leaf[4]][Math.round(Math.abs(x) * 10) % 3]) }
  } },
  'television-tower': { wide: 0.34, draw: pen => {
    pen.box(-0.09, 0.09, 0, 0.05, stone, 4); pen.rise(0, 0.05, 0.56, share => 0.035 - share * 0.013, () => stone[4]); pen.ball(0, 0.62, 0.085, RAMPS.silver); rect(pen.art, pen.x(-0.08), pen.y(0.615), Math.max(1, pen.x(0.08) - pen.x(-0.08)), 1, RAMPS.cobalt[2])
    pen.rise(0, 0.7, 0.98, () => 0.01, (_, row) => (Math.floor(row / Math.max(1, pen.high / 18)) % 2 ? red : white)[4])
  } },
  parthenon: { wide: 1.9, draw: pen => {
    pen.rise(0, 0, 0.36, share => 0.92 - share * 0.16, (_, row) => stone[row % 3 ? 3 : 4]); pen.box(-0.62, 0.62, 0.36, 0.43, sand, 5)
    for (let n = 0; n < 7; n += 1) { const x = -0.55 + n * 0.183; pen.box(x - 0.035, x + 0.035, 0.43, 0.76, sand, 5) }
    pen.box(-0.62, 0.62, 0.76, 0.85, sand, 4); pen.rise(-0.12, 0.85, 1, share => 0.48 * (1 - share), () => sand[5])
  } },
  'hagia-sophia': { wide: 1.6, draw: pen => {
    for (const x of [-0.72, 0.72, -0.5, 0.5]) { const tall = Math.abs(x) > 0.6 ? 0.92 : 0.8; pen.box(x - 0.022, x + 0.022, 0, tall, white, 4); pen.rise(x, tall, tall + 0.1, share => 0.03 * (1 - share), () => RAMPS.slate[3]) }
    pen.box(-0.46, 0.46, 0, 0.3, RAMPS.rose, 4); pen.arches(-0.44, 0.44, 0.05, 0.16, ACCENTS.windowGlow, 4); dome(pen, -0.34, 0.3, 0.13, RAMPS.slate); dome(pen, 0.34, 0.3, 0.13, RAMPS.slate)
    pen.box(-0.28, 0.28, 0.3, 0.45, RAMPS.rose, 5); pen.arches(-0.26, 0.26, 0.36, 0.41, ACCENTS.windowGlow); dome(pen, 0, 0.45, 0.27, RAMPS.slate, 0.8); pen.box(-0.007, 0.007, 0.66, 0.76, RAMPS.gold, 4)
  } },
  'saint-basil': { wide: 0.95, draw: pen => {
    pen.box(-0.36, 0.36, 0, 0.2, red, 3); pen.arches(-0.34, 0.34, 0.03, 0.13, white[4])
    for (const [x, tall, reach, tones, stripes] of [[-0.33, 0.36, 0.08, RAMPS.leaf, RAMPS.gold], [0.33, 0.34, 0.08, RAMPS.cobalt, white], [-0.17, 0.44, 0.095, red, RAMPS.leaf], [0.18, 0.46, 0.095, RAMPS.gold, RAMPS.leaf]] as const) { pen.box(x - 0.055, x + 0.055, 0.1, tall, RAMPS.brick, 4); onion(pen, x, tall, reach, tones, stripes) }
    pen.box(-0.07, 0.07, 0.1, 0.52, RAMPS.brick, 5); pen.rise(0, 0.52, 0.84, share => 0.1 * (1 - share) + 0.012, (_, row) => (row % 3 ? RAMPS.brick : white)[4]); onion(pen, 0, 0.82, 0.042, RAMPS.gold, null)
  } },
  'tokyo-tower': { wide: 0.52, draw: pen => {
    const band = (share: number) => (Math.floor(share * 7) % 2 ? white : RAMPS.orange)[share < 0.02 ? 3 : 4]
    for (const side of [-1, 1]) for (let up = 0; up < 0.42; up += 0.4 / pen.high) { const out = 0.2 * (1 - up / 0.42) ** 1.35 + 0.035; pen.box(side * out - 0.022, side * out + 0.022, up, up + 0.04, up > 0.24 && up < 0.36 ? white : RAMPS.orange, 4) }
    pen.box(-0.09, 0.09, 0.4, 0.47, white, 5); pen.rise(0, 0.47, 0.96, share => 0.045 * (1 - share) + 0.008, band); pen.box(-0.045, 0.045, 0.68, 0.71, white, 5); pen.dot(0, 1, red[4])
  } },
  'oriental-pearl': { wide: 0.5, draw: pen => {
    for (const side of [-1, 1]) pen.line(side * 0.19, 0, side * 0.03, 0.24, stone[4]); pen.box(-0.045, 0.045, 0, 0.7, stone, 4); pen.ball(0, 0.27, 0.115, RAMPS.pink); pen.ball(0, 0.62, 0.08, RAMPS.pink); for (const up of [0.4, 0.46, 0.52]) pen.ball(0, up, 0.028, RAMPS.pink); pen.ball(0, 0.76, 0.034, RAMPS.pink); pen.box(-0.008, 0.008, 0.78, 1, stone, 5)
  } },
  'temple-of-heaven': { wide: 1.25, draw: pen => {
    for (const [nth, reach] of [0.58, 0.5, 0.42].entries()) pen.box(-reach, reach, nth * 0.06, nth * 0.06 + 0.06, white, 5 - (nth % 2))
    for (const [nth, reach] of [0.34, 0.26, 0.18].entries()) { const foot = 0.18 + nth * 0.2; pen.box(-reach * 0.8, reach * 0.8, foot, foot + 0.12, red, 3); pen.arches(-reach * 0.8, reach * 0.8, foot + 0.02, foot + 0.08, RAMPS.gold[4]); pen.rise(0, foot + 0.11, foot + (nth === 2 ? 0.36 : 0.21), share => reach * (nth === 2 ? 1 - share * 0.94 : 1.06 - share * 0.34), share => RAMPS.cobalt[share < 0.12 ? 4 : 2]) }
    pen.ball(0, 0.95, 0.035, RAMPS.gold)
  } },
  petronas: { wide: 0.72, draw: pen => {
    for (const x of [-0.17, 0.17]) { for (const [reach, low, top] of [[0.105, 0, 0.5], [0.085, 0.5, 0.66], [0.062, 0.66, 0.78], [0.04, 0.78, 0.86]] as const) pen.box(x - reach, x + reach, low, top, RAMPS.silver, 4); for (let up = 0.05; up < 0.74; up += Math.max(0.07, 3 / pen.high)) rect(pen.art, pen.x(x - 0.07), pen.y(up), Math.max(1, pen.x(x + 0.04) - pen.x(x - 0.07)), 1, RAMPS.sky[2]); pen.box(x - 0.008, x + 0.008, 0.86, 1, RAMPS.silver, 5) }
    pen.box(-0.08, 0.08, 0.4, 0.44, RAMPS.silver, 5); pen.line(0, 0.4, -0.07, 0.27, RAMPS.silver[4]); pen.line(0, 0.4, 0.07, 0.27, RAMPS.silver[4])
  } },
  'marina-bay': { wide: 1.35, draw: pen => {
    for (const x of [-0.4, 0, 0.4]) { pen.rise(x, 0, 0.8, share => 0.125 - share * 0.045, (_, row) => RAMPS.sky[row % 3 ? 4 : 2]) }
    pen.rise(0.03, 0.8, 0.94, share => 0.5 + share * 0.12, share => (share > 0.75 ? RAMPS.leaf : white)[4]); for (const x of [-0.3, -0.1, 0.12, 0.34]) pen.ball(x, 0.97, 0.03, RAMPS.leaf)
  } },
  'golden-gate': { wide: 2.4, draw: pen => {
    const paint = RAMPS.orange, deck = 0.3
    rect(pen.art, 1, pen.y(deck), pen.art.width - 2, Math.max(1, Math.round(pen.high * 0.05)), red[3])
    for (const x of [-0.62, 0.62]) { for (const off of [-0.055, 0.055]) pen.box(x + off - 0.022, x + off + 0.022, 0, 1, red, 4); for (const up of [0.94, 0.72, 0.5]) pen.box(x - 0.07, x + 0.07, up, up + 0.045, paint, 4) }
    for (let x = -1.12; x <= 1.12; x += 0.6 / pen.high) { const off = Math.abs(x) < 0.62 ? x / 0.62 : (1.16 - Math.abs(x)) / 0.54, up = Math.abs(x) < 0.62 ? deck + 0.06 + 0.6 * off * off : deck + 0.64 * Math.max(0, off) ** 1.4; pen.dot(x, up, red[4]); if (Math.round(x * pen.high) % 4 === 0) pen.line(x, deck, x, up, red[2]) }
  } },
  'space-needle': { wide: 0.52, draw: pen => {
    pen.line(-0.14, 0, -0.03, 0.42, white[4]); pen.line(0.14, 0, 0.03, 0.42, white[3]); pen.line(-0.03, 0.42, -0.07, 0.76, white[4]); pen.line(0.03, 0.42, 0.07, 0.76, white[3]); pen.box(-0.02, 0.02, 0, 0.78, white, 3)
    pen.rise(0, 0.74, 0.8, share => 0.08 + share * 0.14, () => white[4]); pen.box(-0.22, 0.22, 0.8, 0.83, RAMPS.gold, 4); pen.rise(0, 0.83, 0.9, share => 0.18 * (1 - share) + 0.02, () => white[5]); pen.box(-0.008, 0.008, 0.9, 1, stone, 3)
  } },
  'cn-tower': { wide: 0.32, draw: pen => { pen.rise(0, 0, 0.62, share => 0.055 * (1 - share) ** 1.4 + 0.022, () => stone[4]); pen.box(-0.075, 0.075, 0.6, 0.64, stone, 5); pen.box(-0.09, 0.09, 0.64, 0.68, red, 3); pen.box(-0.055, 0.055, 0.68, 0.71, white, 4); pen.box(-0.018, 0.018, 0.71, 0.8, stone, 4); pen.box(-0.028, 0.028, 0.79, 0.82, stone, 5); pen.rise(0, 0.82, 1, () => 0.007, (_, row) => (row % 4 < 2 ? red : white)[4]) } },
  'gateway-of-india': { wide: 1.1, draw: pen => {
    pen.box(-0.46, 0.46, 0, 0.7, RAMPS.ochre, 3); pen.rise(0, 0, 0.56, share => share < 0.66 ? 0.14 : 0.14 * (1 - (share - 0.66) / 0.42), () => RAMPS.black[1]); for (const x of [-0.32, 0.32]) pen.rise(x, 0, 0.38, share => share < 0.7 ? 0.055 : 0.055 * (1 - (share - 0.7) / 0.36), () => RAMPS.black[2])
    pen.box(-0.5, 0.5, 0.68, 0.75, RAMPS.ochre, 5); for (const x of [-0.44, -0.18, 0.18, 0.44]) { pen.box(x - 0.045, x + 0.045, 0.6, 0.88, RAMPS.ochre, 4); dome(pen, x, 0.88, 0.06, RAMPS.ochre, 1.4) }
  } },
  charminar: { wide: 1, draw: pen => {
    pen.box(-0.32, 0.32, 0, 0.56, RAMPS.cream, 3); pen.rise(0, 0, 0.36, share => share < 0.6 ? 0.15 : 0.15 * (1 - (share - 0.6) / 0.5), () => RAMPS.black[1]); pen.arches(-0.3, 0.3, 0.42, 0.52, RAMPS.wood[1])
    for (const x of [-0.36, 0.36]) { pen.box(x - 0.05, x + 0.05, 0, 0.86, RAMPS.cream, 4); for (const up of [0.4, 0.56, 0.72]) pen.box(x - 0.075, x + 0.075, up, up + 0.03, RAMPS.cream, 5); onion(pen, x, 0.86, 0.05, RAMPS.cream, null) }
  } },
  obelisk: { wide: 0.4, draw: pen => { pen.box(-0.16, 0.16, 0, 0.05, stone, 4); pen.rise(0, 0.05, 0.9, share => 0.07 - share * 0.018, () => white[4]); pen.rise(0, 0.9, 1, share => 0.052 * (1 - share), () => white[5]); pen.dot(0, 0.78, RAMPS.black[2]) } },
  angel: { wide: 0.5, draw: pen => { for (const [nth, reach] of [0.21, 0.16, 0.11].entries()) pen.box(-reach, reach, nth * 0.05, nth * 0.05 + 0.05, stone, 4 + (nth % 2)); pen.box(-0.04, 0.04, 0.15, 0.72, sand, 5); pen.box(-0.065, 0.065, 0.7, 0.76, sand, 4); pen.rise(0, 0.76, 0.93, share => 0.03 - share * 0.012, () => RAMPS.gold[4]); pen.ball(0, 0.95, 0.022, RAMPS.gold); for (const side of [-1, 1]) { pen.line(side * 0.02, 0.87, side * 0.13, 0.98, RAMPS.gold[4]); pen.line(side * 0.02, 0.85, side * 0.12, 0.92, RAMPS.gold[3]) } } },
  atomium: { wide: 1, draw: pen => {
    const balls = [[0, 0.09], [-0.32, 0.27], [0.32, 0.27], [0, 0.4], [-0.3, 0.58], [0.3, 0.58], [0, 0.52], [0, 0.74], [0, 0.91]] as const
    for (const [a, b] of [[0, 1], [0, 2], [0, 8], [1, 4], [2, 5], [4, 8], [5, 8], [1, 3], [2, 3], [4, 7], [5, 7]] as const) pen.line(balls[a][0], balls[a][1], balls[b][0], balls[b][1], RAMPS.silver[2])
    for (const [x, up] of balls) pen.ball(x, up, 0.088, RAMPS.silver)
  } },
  'gateway-arch': { wide: 1.15, draw: pen => { for (let x = -0.5; x <= 0.5; x += 0.4 / pen.high) { const up = 1 - (Math.cosh(x * 5.2) - 1) / (Math.cosh(2.6) - 1), thick = 0.035 + 0.03 * Math.abs(x) * 2; pen.box(x - thick / 2, x + thick / 2, up - 0.06, Math.min(1, up + 0.02), RAMPS.silver, x < 0 ? 5 : 3) } } },
  'sky-tower': { wide: 0.3, draw: pen => { pen.rise(0, 0, 0.56, share => 0.032 + 0.03 * (1 - share) ** 5, () => stone[4]); pen.rise(0, 0.55, 0.66, share => 0.05 + share * 0.045, () => stone[5]); pen.box(-0.1, 0.1, 0.66, 0.7, RAMPS.teal, 3); pen.rise(0, 0.7, 0.78, share => 0.07 * (1 - share) + 0.02, () => stone[4]); pen.rise(0, 0.78, 1, share => 0.016 * (1 - share) + 0.005, (_, row) => (row % 4 < 2 ? red : white)[4]) } },
  'table-mountain': { wide: 2.6, draw: pen => {
    pen.rise(-0.95, 0, 0.74, share => 0.3 * (1 - share) + 0.02, share => stone[share > 0.5 ? 4 : 3]); pen.rise(0.98, 0, 0.62, share => 0.28 * (1 - share) + 0.04, share => stone[share > 0.5 ? 4 : 3])
    pen.rise(0, 0, 0.94, share => 0.74 + 0.2 * (1 - share) ** 2, (share, row) => share < 0.38 ? RAMPS.lush[row % 3 ? 2 : 3] : stone[4]); for (const [x, low, top] of [[-0.62, 0.42, 0.8], [-0.44, 0.38, 0.9], [-0.27, 0.5, 0.84], [-0.1, 0.4, 0.74], [0.12, 0.44, 0.9], [0.3, 0.38, 0.8], [0.46, 0.5, 0.88], [0.62, 0.4, 0.72]] as const) { pen.line(x, low, x + 0.025, top, stone[2]); pen.line(x + 0.03, low, x + 0.05, top - 0.1, stone[3]) }; pen.box(-0.78, 0.7, 0.93, 1, white, 5)
  } },
  'wat-arun': { wide: 1, draw: pen => {
    for (const x of [-0.38, 0.38]) pen.rise(x, 0, 0.5, share => 0.1 * (1 - share) ** 0.8 + 0.008, (_, row) => RAMPS.cream[row % 3 ? 4 : 2]); pen.box(-0.32, 0.32, 0, 0.12, RAMPS.cream, 3)
    pen.rise(0, 0.12, 0.94, share => 0.25 * (1 - share) ** 1.25 + 0.03 * (share < 0.9 ? 1 : 0.3), (share, row) => row % 4 === 0 ? RAMPS.cream[2] : row % 4 === 2 && share < 0.6 ? [RAMPS.teal, RAMPS.rose, RAMPS.gold][Math.floor(row / 4) % 3][4] : RAMPS.cream[5]); pen.box(-0.007, 0.007, 0.93, 1, RAMPS.gold, 4)
  } },
  monas: { wide: 0.75, draw: pen => { pen.rise(0, 0, 0.1, () => 0.12, () => white[3]); pen.rise(0, 0.1, 0.24, share => 0.12 + share * 0.2, () => white[4]); pen.box(-0.33, 0.33, 0.23, 0.27, white, 5); pen.rise(0, 0.27, 0.84, share => 0.05 * (1 - share) + 0.02, () => white[4]); pen.box(-0.055, 0.055, 0.83, 0.87, white, 5); pen.rise(0, 0.87, 1, share => 0.045 * (share < 0.35 ? 0.7 + share : 1.05 - share), share => RAMPS.gold[share > 0.6 ? 5 : 4]) } },
  namsan: { wide: 1.4, draw: pen => { pen.rise(0, 0, 0.4, share => 0.66 * (1 - share) ** 0.7 + 0.05, (_, row) => RAMPS.lush[row % 4 ? 2 : 3]); pen.rise(0, 0.4, 0.66, () => 0.03, () => white[4]); pen.box(-0.09, 0.09, 0.64, 0.68, white, 5); pen.box(-0.075, 0.075, 0.68, 0.74, RAMPS.cobalt, 3); pen.box(-0.055, 0.055, 0.74, 0.78, white, 5); pen.rise(0, 0.78, 1, () => 0.008, (_, row) => (row % 4 < 2 ? red : white)[4]) } },
  'taipei-101': { wide: 0.45, draw: pen => { pen.rise(0, 0, 0.2, share => 0.17 - share * 0.06, () => RAMPS.tin[3]); for (let n = 0; n < 8; n += 1) pen.rise(0, 0.2 + n * 0.078, 0.278 + n * 0.078, share => 0.082 + share * 0.032, share => RAMPS.tin[share > 0.8 ? 5 : 4]); pen.box(-0.06, 0.06, 0.82, 0.87, RAMPS.tin, 4); pen.box(-0.03, 0.03, 0.87, 0.91, RAMPS.tin, 5); pen.box(-0.007, 0.007, 0.9, 1, RAMPS.silver, 5) } },
  'square-minaret': { wide: 0.72, draw: pen => { pen.box(-0.32, 0.32, 0, 0.24, sand, 3); pen.arches(-0.3, 0.3, 0.03, 0.17, sand[1], 4); pen.box(-0.32, 0.32, 0.22, 0.26, RAMPS.teal, 4); pen.box(-0.115, 0.115, 0, 0.74, sand, 4); pen.box(-0.115, 0.115, 0.64, 0.68, RAMPS.teal, 4); for (const up of [0.34, 0.5]) pen.box(-0.045, 0.045, up, up + 0.08, sand, 2); pen.box(-0.13, 0.13, 0.73, 0.77, sand, 5); pen.box(-0.055, 0.055, 0.77, 0.88, sand, 4); for (const [up, reach] of [[0.91, 0.026], [0.95, 0.02], [0.99, 0.013]] as const) pen.ball(0, up, reach, RAMPS.gold) } },
  azadi: { wide: 1.05, draw: pen => { for (let up = 0; up < 0.84; up += 0.4 / pen.high) { const out = 0.42 * (1 - up / 0.84) ** 1.9 + 0.14, hole = up < 0.44 ? 0.27 * (1 - up / 0.44) ** 0.6 * (1 - up * 0.6) : 0; for (const side of [-1, 1]) pen.box(Math.min(side * out, side * hole), Math.max(side * out, side * hole), up, up + 0.03, white, side < 0 ? 5 : 3) } pen.box(-0.15, 0.15, 0.8, 0.92, white, 4); pen.arches(-0.14, 0.14, 0.83, 0.88, RAMPS.teal[3]); pen.box(-0.1, 0.1, 0.92, 0.97, RAMPS.teal, 4) } },
  'flame-towers': { wide: 1.15, draw: pen => { for (const [x, tall, lean] of [[-0.34, 0.8, 0.16], [0.36, 0.72, -0.14], [0, 1, 0.1]] as const) for (let up = 0; up < tall; up += 0.5 / pen.high) { const share = up / tall, half = 0.15 * Math.sin(Math.min(1, share * 0.75 + 0.42) * Math.PI) ** 0.7, mid = x + lean * share ** 2; pen.box(mid - half, mid + half, up, up + 0.03, (Math.round(up * pen.high) % 4 ? RAMPS.cobalt : RAMPS.sky), share > 0.7 ? 5 : 4) } } },
  bayterek: { wide: 0.6, draw: pen => { pen.box(-0.2, 0.2, 0, 0.06, stone, 4); for (let up = 0.05; up < 0.86; up += 0.5 / pen.high) { const out = 0.05 + 0.2 * Math.abs(up - 0.4) ** 1.7 * (up > 0.4 ? 3.2 : 1.6); for (const side of [-1, 1]) pen.box(side * out - 0.014, side * out + 0.014, up, up + 0.03, white, side < 0 ? 5 : 4); if (Math.round(up * pen.high) % 4 === 0) pen.line(-out, up, out, up, white[3]) } pen.box(-0.025, 0.025, 0.06, 0.8, stone, 5); pen.ball(0, 0.84, 0.125, RAMPS.gold) } },
  'kuwait-towers': { wide: 0.9, draw: pen => { for (const [x, tall] of [[0.24, 0.78], [-0.1, 1]] as const) { pen.rise(x, 0, tall, share => 0.05 * (1 - share) + 0.006, () => white[4]); pen.ball(x, tall * 0.42, 0.13, RAMPS.sky); rect(pen.art, pen.x(x - 0.12), pen.y(tall * 0.42), Math.max(1, pen.x(x + 0.12) - pen.x(x - 0.12)), 1, RAMPS.teal[3]) } pen.ball(-0.1, 0.68, 0.062, RAMPS.sky); pen.rise(-0.38, 0, 0.6, share => 0.035 * (1 - share) + 0.005, () => white[4]) } },
  cathedral: { wide: 0.95, draw: pen => { pen.box(-0.16, 0.42, 0, 0.36, RAMPS.charcoal, 4); pen.rise(0.24, 0.36, 0.52, share => 0.18 * (1 - share), () => RAMPS.charcoal[3]); for (const x of [-0.3, 0]) { pen.box(x - 0.115, x + 0.115, 0, 0.56, RAMPS.charcoal, 4); pen.rise(x, 0.05, 0.24, share => 0.035 * (1 - share), () => ACCENTS.windowGlow); pen.box(x - 0.02, x + 0.02, 0.36, 0.5, RAMPS.charcoal, 1); pen.rise(x, 0.56, 1, share => 0.1 * (1 - share), (_, row) => RAMPS.charcoal[row % 3 ? 4 : 2]); for (const off of [-0.105, 0.105]) pen.rise(x + off, 0.54, 0.66, share => 0.02 * (1 - share), () => RAMPS.charcoal[5]) } } },
  'giant-wheel': { wide: 1.1, draw: pen => { const [cx, cy, r] = [pen.x(0), pen.y(0.55), pen.high * 0.42]; pen.line(-0.26, 0, 0, 0.55, stone[3]); pen.line(0.26, 0, 0, 0.55, stone[2]); for (let n = 0; n < 12; n += 1) { const turn = n / 12 * Math.PI * 2; line(pen.art, cx, cy, Math.round(cx + Math.cos(turn) * r), Math.round(cy + Math.sin(turn) * r), stone[2]) } for (let n = 0; n < 90; n += 1) { const turn = n / 90 * Math.PI * 2; put(pen.art, Math.round(cx + Math.cos(turn) * r), Math.round(cy + Math.sin(turn) * r), stone[4]) } for (let n = 0; n < 10; n += 1) { const turn = n / 10 * Math.PI * 2 + 0.3; rect(pen.art, Math.round(cx + Math.cos(turn) * r) - 1, Math.round(cy + Math.sin(turn) * r) - 1, Math.max(2, Math.round(pen.high * 0.07)), Math.max(2, Math.round(pen.high * 0.07)), red[4]) } } },
  parliament: { wide: 1.9, draw: pen => { pen.box(-0.86, 0.86, 0, 0.36, sand, 5); pen.arches(-0.84, 0.84, 0.06, 0.2, RAMPS.wood[2]); pen.box(-0.86, 0.86, 0.34, 0.4, RAMPS.clay, 3); for (const x of [-0.8, -0.58, -0.36, 0.36, 0.58, 0.8]) pen.rise(x, 0.36, 0.66, share => 0.035 * (1 - share), () => sand[4]); pen.box(-0.2, 0.2, 0.3, 0.54, sand, 4); pen.arches(-0.18, 0.18, 0.4, 0.5, RAMPS.wood[2]); dome(pen, 0, 0.54, 0.2, RAMPS.clay, 1.15); pen.rise(0, 0.76, 1, share => 0.03 * (1 - share), () => sand[4]) } },
  'castle-hill': { wide: 1.7, draw: pen => { pen.rise(0, 0, 0.3, share => 0.8 - share * 0.16, (_, row) => RAMPS.lush[row % 3 ? 2 : 3]); pen.box(-0.64, 0.62, 0.28, 0.46, RAMPS.cream, 4); pen.arches(-0.62, 0.6, 0.32, 0.39, RAMPS.wood[2]); pen.box(-0.66, 0.64, 0.45, 0.5, RAMPS.clay, 3); pen.box(-0.08, 0.34, 0.3, 0.62, RAMPS.charcoal, 4); pen.rise(0.2, 0.62, 0.72, share => 0.14 * (1 - share), () => RAMPS.leaf[3]); for (const [x, tall] of [[-0.14, 1], [0, 0.94], [0.36, 0.86]] as const) { pen.box(x - 0.045, x + 0.045, 0.3, tall - 0.26, RAMPS.charcoal, 4); pen.rise(x, tall - 0.26, tall, share => 0.055 * (1 - share), () => RAMPS.charcoal[3]) } } },
  capitol: { wide: 2.1, draw: pen => { pen.box(-0.98, 0.98, 0, 0.1, white, 3); pen.box(-0.94, 0.94, 0.1, 0.38, white, 4); pen.arches(-0.92, 0.92, 0.14, 0.3, white[2]); pen.box(-0.3, 0.3, 0.1, 0.44, white, 5); pen.arches(-0.28, 0.28, 0.12, 0.34, white[1]); pen.rise(0, 0.44, 0.54, share => 0.3 * (1 - share), () => white[4]); pen.box(-0.21, 0.21, 0.44, 0.62, white, 4); pen.arches(-0.2, 0.2, 0.47, 0.57, white[1]); dome(pen, 0, 0.62, 0.2, white, 1.25); pen.box(-0.045, 0.045, 0.86, 0.94, white, 5); pen.box(-0.01, 0.01, 0.94, 1, RAMPS.gold, 4) } },
  brasilia: { wide: 1.9, draw: pen => { pen.box(-0.9, 0.9, 0, 0.1, white, 4); pen.box(-0.9, 0.9, 0.1, 0.17, white, 5); for (const x of [-0.09, 0.04]) { pen.box(x, x + 0.08, 0.17, 1, white, 5); pen.arches(x, x + 0.08, 0.2, 0.96, RAMPS.teal[3], 3) } dome(pen, -0.52, 0.17, 0.2, white, 0.7); pen.rise(0.52, 0.17, 0.33, share => 0.12 + 0.17 * share ** 0.6, () => white[4]) } },
  registan: { wide: 1.7, draw: pen => { pen.box(-0.6, 0.6, 0, 0.42, RAMPS.ochre, 4); pen.arches(-0.58, 0.58, 0.06, 0.18, RAMPS.cobalt[2], 4); pen.arches(-0.58, 0.58, 0.24, 0.36, RAMPS.cobalt[2], 4); pen.box(-0.3, 0.3, 0, 0.72, RAMPS.teal, 3); pen.box(-0.25, 0.25, 0, 0.67, RAMPS.ochre, 4); pen.rise(0, 0, 0.56, share => share < 0.6 ? 0.17 : 0.17 * Math.max(0, 1 - ((share - 0.6) / 0.42) ** 1.3), share => share < 0.3 ? RAMPS.black[1] : RAMPS.cobalt[2]); for (const x of [-0.44, 0.44]) { pen.box(x - 0.1, x + 0.1, 0.42, 0.5, RAMPS.teal, 3); dome(pen, x, 0.5, 0.12, RAMPS.teal, 1.3) } for (const x of [-0.7, 0.7]) { pen.box(x - 0.045, x + 0.045, 0, 0.92, RAMPS.ochre, 4); pen.box(x - 0.065, x + 0.065, 0.92, 0.98, RAMPS.teal, 4); for (const up of [0.2, 0.44, 0.68]) pen.box(x - 0.045, x + 0.045, up, up + 0.05, RAMPS.cobalt, 3) } } },
  donjon: { wide: 1.2, draw: pen => { pen.rise(0, 0, 0.24, share => 0.5 - share * 0.09, (_, row) => stone[row % 3 ? 3 : 4]); for (const [reach, low] of [[0.38, 0.24], [0.3, 0.44], [0.22, 0.62]] as const) { pen.box(-reach, reach, low, low + 0.12, white, 5); pen.arches(-reach, reach, low + 0.03, low + 0.08, RAMPS.black[2]); pen.rise(0, low + 0.11, low + 0.2, share => (reach + 0.1) * (1 - share * 0.34), share => RAMPS.tin[share < 0.25 ? 4 : 2]) } pen.rise(0, 0.8, 0.96, share => 0.2 * (1 - share), () => RAMPS.tin[3]); for (const side of [-1, 1]) pen.line(side * 0.045, 0.95, side * 0.075, 1, RAMPS.gold[5]) } },
  'golden-temple': { wide: 1.5, draw: pen => { pen.box(-0.7, 0.7, 0, 0.12, RAMPS.water, 3); for (const x of [-0.5, -0.1, 0.3]) pen.box(x, x + 0.16, 0.04, 0.06, RAMPS.gold, 4); pen.box(-0.4, 0.4, 0.12, 0.34, white, 5); pen.arches(-0.38, 0.38, 0.15, 0.27, RAMPS.gold[2], 4); pen.box(-0.4, 0.4, 0.34, 0.62, RAMPS.gold, 4); pen.arches(-0.38, 0.38, 0.4, 0.54, RAMPS.gold[1], 4); for (const x of [-0.38, 0.38]) dome(pen, x, 0.62, 0.06, RAMPS.gold, 1.4); pen.box(-0.16, 0.16, 0.62, 0.7, RAMPS.gold, 3); dome(pen, 0, 0.7, 0.16, RAMPS.gold, 1.2); pen.box(-0.007, 0.007, 0.88, 1, RAMPS.gold, 5) } },
  'lotus-temple': { wide: 1.7, draw: pen => { pen.box(-0.8, 0.8, 0, 0.12, white, 2); const petal = (x: number, lean: number, tall: number, reach: number, tone: number) => { for (let up = 0; up < tall; up += 0.5 / pen.high) { const share = up / tall, half = reach * Math.sin((0.25 + share * 0.75) * Math.PI) ** 0.8, mid = x + lean * share; pen.box(mid - half, mid + half, 0.12 + up, 0.12 + up + 0.03, white, tone) } }; for (const side of [-1, 1]) { petal(side * 0.5, side * 0.2, 0.42, 0.15, 3); petal(side * 0.26, side * 0.12, 0.66, 0.16, 4) } petal(0, 0, 0.88, 0.17, 5); for (const side of [-1, 1]) petal(side * 0.14, side * 0.34, 0.4, 0.13, 5) } },
  boudhanath: { wide: 1.7, draw: pen => { for (const [nth, reach] of [0.78, 0.66, 0.54].entries()) pen.box(-reach, reach, nth * 0.07, nth * 0.07 + 0.07, white, 5 - (nth % 2)); dome(pen, 0, 0.21, 0.44, white, 0.72); pen.box(-0.13, 0.13, 0.5, 0.66, RAMPS.gold, 4); for (const x of [-0.065, 0.065]) { pen.dot(x, 0.6, RAMPS.cobalt[1]); if (pen.high > 30) pen.dot(x - 0.03, 0.6, RAMPS.cobalt[1]) } pen.rise(0, 0.66, 0.94, share => 0.12 * (1 - share), (_, row) => RAMPS.gold[row % 2 ? 4 : 2]); pen.box(-0.05, 0.05, 0.93, 0.97, RAMPS.gold, 5); for (const side of [-1, 1]) for (let n = 0; n < 5; n += 1) pen.line(side * (0.05 + n * 0.14), 0.94 - n * 0.155, side * (0.05 + (n + 1) * 0.14), 0.94 - (n + 1) * 0.155, [RAMPS.cobalt, white, red, RAMPS.leaf, RAMPS.gold][n][4]) } },
  hallgrim: { wide: 1.1, draw: pen => { for (let n = 1; n < 9; n += 1) for (const side of [-1, 1]) pen.box(side * n * 0.058 - 0.026, side * n * 0.058 + 0.026, 0, 0.72 - 0.66 * (n / 9) ** 0.6, stone, side < 0 ? 5 : 4); pen.box(-0.055, 0.055, 0, 0.84, stone, 5); pen.rise(0, 0.84, 0.98, share => 0.06 * (1 - share), () => stone[4]); pen.rise(0, 0.04, 0.2, share => 0.03 * (1 - share), () => ACCENTS.windowGlow); pen.box(-0.012, 0.012, 0.5, 0.74, RAMPS.black, 2) } },
  'marble-cathedral': { wide: 1.5, draw: pen => { pen.rise(0, 0, 0.7, share => share < 0.42 ? 0.64 : 0.64 * (1 - (share - 0.42) / 0.62), (_, row) => RAMPS.rose[row % 6 ? 5 : 4]); for (let n = -4; n <= 4; n += 1) { const x = n * 0.155, foot = 0.7 - Math.abs(n) * 0.092; pen.box(x - 0.022, x + 0.022, 0, foot, white, 5); pen.rise(x, foot, foot + 0.17, share => 0.022 * (1 - share), () => white[4]) } for (const x of [-0.31, 0, 0.31]) pen.rise(x, 0, x ? 0.16 : 0.24, share => 0.05 * (1 - share), () => RAMPS.wood[1]); pen.rise(0, 0.66, 0.97, share => 0.05 * (1 - share), () => white[5]); pen.dot(0, 1, RAMPS.gold[5]) } },
  'tower-houses': { wide: 1.5, draw: pen => { for (const [x, half, tall] of [[-0.5, 0.15, 0.68], [0.52, 0.14, 0.74], [-0.2, 0.16, 0.86], [0.18, 0.17, 1]] as const) { pen.box(x - half, x + half, 0, tall, RAMPS.brick, 3); for (let up = 0.12; up < tall - 0.06; up += Math.max(0.15, 5 / pen.high)) { rect(pen.art, pen.x(x - half), pen.y(up), pen.x(x + half) - pen.x(x - half), 1, white[5]); pen.arches(x - half + 0.02, x + half - 0.02, up + 0.03, up + 0.1, white[4]) } pen.box(x - half, x + half, tall - 0.035, tall, white, 5) } } },
}

/** What a whole city lies in front of. */
const BEHIND: ReadonlySet<Famous> = new Set(['table-mountain', 'golden-gate', 'redeemer', 'namsan'])
export const shapeOf = (kind: Famous): { /** How wide it is for its height. */ wide: number; behind: boolean } => ({ wide: DRAWN[kind].wide, behind: BEHIND.has(kind) })

/** What it is made of shows from close by: a stone here and there is a little darker or lighter than those around it. */
const beside = new Map<Color, readonly [Color, Color]>()
for (const tones of Object.values(RAMPS)) tones.forEach((tone, nth) => { if (nth > 1 && !beside.has(tone)) beside.set(tone, [tones[nth - 1], tones[Math.min(nth + 1, tones.length - 1)]]) })
function weather(art: Sprite): void {
  const before = art.data.slice(), { width, height } = art
  const plainAt = (x: number, y: number, tone: Color) => x >= 0 && x < width && y >= 0 && y < height && before[y * width + x] === tone
  for (let y = 1; y < height - 1; y += 1) for (let x = 1; x < width - 1; x += 1) {
    const tone = before[y * width + x], near = beside.get(tone)
    if (!near || !plainAt(x, y - 1, tone) || !plainAt(x, y + 1, tone)) continue
    // Stones lie in rows, three high and six wide, every other row half a stone farther along.
    const row = Math.floor(y / 3), stone = Math.floor((x + (row % 2) * 3) / 6), roll = hash2(stone, row, 17)
    if (roll > 0.8 && plainAt(x - 1, y, tone) && plainAt(x + 1, y, tone)) art.data[y * width + x] = near[roll > 0.93 ? 1 : 0]
  }
}
/** From this height on somebody is standing in front of it. */
const CLOSE = 84

const drawn = new Map<string, Sprite>()

/** The building, `high` pixels tall and with its outline around it, standing on the last row but one. */
export function famous(kind: Famous, high: number): Sprite {
  const key = `${kind} ${high}`, known = drawn.get(key)
  if (known) return known
  const { wide, draw } = DRAWN[kind]
  const art = sprite(Math.ceil(wide * high) + 4, high + 4)
  draw(new Pen(art, high))
  if (high >= CLOSE) weather(art)
  outline(art, RAMPS.black[1])
  drawn.set(key, art)
  return art
}
