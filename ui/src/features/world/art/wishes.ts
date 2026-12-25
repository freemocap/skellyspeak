import { TILE, type Plot, type TownMap } from '../../../domain/world/town'
import type { Prop } from './furniture'
import type { WorldPaint } from '../../../generated/contracts'
import { ACCENTS, CLEAR, RAMPS, type Ramp } from './palette'
import { disc, fromRows, line, outline, put, rect, sprite, stamp, type Sprite } from './pixels'
import type { StageItem } from './stage'

/** What the learner has decided for people here by saying it, as the village shows it from then on.
 * Every choice has a picture of its own; a word nobody drew yet simply changes nothing. */
export type Wishes = Readonly<Record<string, string>>

const finish = (art: Sprite, glow: Sprite | null, x: number, y: number): Prop => { outline(art, RAMPS.black[0], RAMPS.shingle[0]); return { art, glow, anchor: { x, y } } }

/** The cloth over the shop's counter. */
const CLOTHS: Record<string, WorldPaint> = { red: 'red', blue: 'cobalt', green: 'leaf' }
export const awningCloth = (wishes: Wishes): WorldPaint | undefined => CLOTHS[wishes.awning]

// ── The cat ──────────────────────────────────────────────────────────────────

const CAT = [
  '.a..a...........', '.aa.aa..........', 'aaaaaaa.........', 'aeaaeaa.........', 'aaapaaa.........', '.waaaa..........', '..wwaaaaa.......',
  '..wwaasaaaa.....', '..waaaaasaaa....', '..aaaaaaasaa....', '..aadaaaaaaaa...', '..aadaaaadaaa...', '..wwdwwaaadaa...',
]
/** Where its tail lies from one moment to the next. */
const TAILS = [
  [[12, 12], [13, 12], [14, 12], [15, 11], [15, 10]], [[12, 12], [13, 11], [14, 10], [15, 9], [15, 8]], [[12, 11], [13, 10], [14, 9], [14, 8], [13, 7]],
]
/** Asleep on its feet most of the time: a flick of the tail now and then, and a blink. */
const LAZY = [0, 0, 0, 0, 0, 0, 0, 1, 2, 2, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 2, 1, 0, 0, 0]
const COATS: Record<string, { coat: Ramp; stripe: Ramp; eye: Ramp }> = {
  black: { coat: [RAMPS.black[0], RAMPS.black[1], RAMPS.black[2], RAMPS.black[3], RAMPS.black[4], RAMPS.black[5]], stripe: RAMPS.black, eye: RAMPS.gold },
  white: { coat: RAMPS.white, stripe: RAMPS.white, eye: RAMPS.leaf },
  orange: { coat: RAMPS.orange, stripe: [RAMPS.orange[0], RAMPS.orange[1], RAMPS.orange[1], RAMPS.orange[1], RAMPS.orange[2], RAMPS.orange[3]], eye: RAMPS.black },
}

export function cat(color: string, moment = 0): Prop | null {
  const look = COATS[color]
  if (!look) return null
  const blinking = moment % LAZY.length === 5 || moment % LAZY.length === 16
  const { coat, stripe, eye } = look
  const art = sprite(18, 16)
  stamp(art, fromRows(CAT, {
    a: coat[color === 'black' ? 2 : 3], w: color === 'black' ? coat[3] : RAMPS.white[5], s: stripe[color === 'black' ? 1 : 3], d: coat[1],
    e: blinking ? coat[1] : eye[color === 'orange' ? 1 : 4], p: RAMPS.pink[3],
  }), 1, 1)
  // Lit from the upper left like everything else.
  for (const [x, y] of [[2, 1], [5, 1], [1, 3], [2, 3], [5, 7], [6, 7], [8, 8]]) put(art, x, y, coat[color === 'black' ? 4 : 5])
  for (const [x, y] of TAILS[LAZY[moment % LAZY.length]]) { put(art, x + 1, y + 1, coat[color === 'black' ? 2 : 3]); put(art, x + 1, y, coat[color === 'black' ? 3 : 4]) }
  return finish(art, null, 7, 14)
}

// ── The café's sign ──────────────────────────────────────────────────────────

const TREATS: Record<string, { rows: string[]; key: Record<string, number> }> = {
  coffee: { rows: ['..s..s...', '...s..s..', '..s..s...', '.........', 'wwwwwww..', 'wccccwwww', 'wwwwwww.w', 'wwwwwwwww', '.wwwww...', '.........'], key: { s: RAMPS.silver[3], w: RAMPS.red[3], c: RAMPS.wood[1] } },
  chocolate: { rows: ['.bbbbbbb.', '.bdbdbdb.', '.bbbbbbb.', '.bdbdbdb.', '.bbbbbbb.', '.ggggggg.', '.grgrgrg.', '.ggggggg.', '.grgrgrg.', '.ggggggg.'], key: { b: RAMPS.wood[2], d: RAMPS.wood[1], g: RAMPS.gold[3], r: RAMPS.red[2] } },
  'ice-cream': { rows: ['...pp....', '..pppp...', '.pppppm..', '.pppmmmm.', '..kmmmm..', '..kckck..', '...kck...', '...ckc...', '....k....', '.........'], key: { p: RAMPS.pink[4], m: RAMPS.cream[5], k: RAMPS.orange[3], c: RAMPS.gold[4] } },
}

function signboard(treat: string): Prop | null {
  const picture = TREATS[treat]
  if (!picture) return null
  const art = sprite(22, 30)
  for (const x of [3, 16]) { rect(art, x, 20, 3, 8, RAMPS.wood[2]); rect(art, x, 20, 1, 8, RAMPS.wood[4]) }
  rect(art, 2, 3, 18, 20, RAMPS.wood[3]); rect(art, 2, 3, 18, 1, RAMPS.wood[5]); rect(art, 2, 22, 18, 1, RAMPS.wood[1]); rect(art, 2, 3, 1, 20, RAMPS.wood[4])
  rect(art, 4, 5, 14, 16, RAMPS.cream[5]); rect(art, 4, 5, 14, 1, RAMPS.cream[3])
  stamp(art, fromRows(picture.rows, picture.key), 7, 8)
  return finish(art, null, 11, 27)
}

// ── The weathervane ──────────────────────────────────────────────────────────

const VANES: Record<string, string[]> = {
  rooster: ['..........rr..', 'g.g......rrr..', 'gg.g.....ggy..', '.gggg...ggg...', 'g.gggggggg....', '.ggggggggg....', '..gggggggg....', '...gggggg.....', '....gggg......', '.....y.y......'],
  fish: ['..............', '......ggg.....', 'g...ggggggg...', 'gg.ggggggggg..', '.ggggggggkgg..', '.gggggggggg...', 'gg.ggggggg....', 'g...ggggg.....', '......gg......', '..............'],
  star: ['......g.......', '......g.......', '.....ggg......', '.....ggg......', 'ggggggggggggg.', '..ggggggggg...', '...ggggggg....', '...ggg.ggg....', '..ggg...ggg...', '..g.......g...'],
}
/** It swings in the wind and never quite comes to rest. */
const SWINGS = 18

function vane(shape: string, moment: number): Prop | null {
  const rows = VANES[shape]
  if (!rows) return null
  const art = sprite(26, 30)
  const picture = fromRows(rows, { g: RAMPS.gold[4], y: RAMPS.gold[5], r: RAMPS.red[3], k: RAMPS.black[1] })
  rect(art, 12, 12, 2, 17, RAMPS.black[3]); rect(art, 12, 12, 1, 17, RAMPS.black[5])
  rect(art, 9, 21, 8, 1, RAMPS.black[4]); for (const x of [8, 17]) put(art, x, 21, RAMPS.gold[3])
  const turned = Math.cos(Math.sin((moment / SWINGS) * Math.PI * 2) * 1.25 + 0.2)
  const half = Math.max(1, Math.abs(turned) * (picture.width / 2))
  for (let x = -Math.floor(half); x <= Math.floor(half); x += 1) for (let y = 0; y < picture.height; y += 1) {
    const from = Math.min(picture.width - 1, Math.max(0, Math.round(picture.width / 2 - 0.5 + (x / half) * (picture.width / 2 - 0.5) * Math.sign(turned))))
    const tone = picture.data[y * picture.width + from]
    if (tone !== CLEAR) put(art, 13 + x, 2 + y, x < 0 && tone === RAMPS.gold[4] ? RAMPS.gold[3] : tone)
  }
  return finish(art, null, 13, 28)
}

// ── What stands in the square ────────────────────────────────────────────────

function tub(petals: Ramp): Prop {
  const art = sprite(20, 22)
  disc(art, 9.5, 8, 7.6, 5.6, RAMPS.leaf[2]); disc(art, 8.4, 7, 5.6, 4, RAMPS.leaf[3])
  for (const [x, y] of [[4, 6], [8, 3], [12, 5], [15, 8], [6, 9], [10, 8]]) { rect(art, x - 1, y, 3, 1, petals[4]); rect(art, x, y - 1, 1, 3, petals[4]); put(art, x, y, RAMPS.gold[4]); put(art, x + 1, y + 1, petals[2]) }
  rect(art, 3, 12, 14, 7, RAMPS.wood[3]); rect(art, 3, 12, 14, 1, RAMPS.wood[5]); rect(art, 3, 15, 14, 1, RAMPS.black[3]); rect(art, 14, 13, 3, 6, RAMPS.wood[2]); rect(art, 3, 18, 14, 1, RAMPS.wood[1])
  return finish(art, null, 10, 19)
}

/** Colored bulbs on a cord from one lamp of the square to the other. */
function garland(width: number): Prop {
  const art = sprite(width, 30)
  const glow = sprite(width, 30)
  for (let x = 0; x < width; x += 1) {
    const along = x / (width - 1)
    const y = 3 + Math.round(Math.sin(along * Math.PI) * 13 + Math.abs(Math.sin(along * Math.PI * 4)) * 2)
    put(art, x, y, RAMPS.black[2])
    if (x % 9 !== 4) continue
    const bulb = [RAMPS.gold, RAMPS.red, RAMPS.teal, RAMPS.pink][Math.floor(x / 9) % 4]
    rect(art, x - 1, y + 1, 3, 1, RAMPS.black[3]); disc(art, x + 0.5, y + 4, 1.9, 2.3, bulb[3]); put(art, x, y + 3, bulb[5])
    disc(glow, x + 0.5, y + 4, 1.9, 2.3, bulb[4]); put(glow, x, y + 3, ACCENTS.windowHot)
  }
  return { art, glow, anchor: { x: width >> 1, y: 62 } }
}

const TUNE = 24
const NOTE = ['.nn', '.n.n', '.n..', 'nn..', 'nn..']

/** A gramophone, with whatever it plays rising out of the horn. */
function gramophone(moment: number): Prop {
  const art = sprite(34, 52)
  const beat = Math.sin((moment / TUNE) * Math.PI * 8) * 0.5
  rect(art, 8, 40, 16, 9, RAMPS.wood[3]); rect(art, 8, 40, 16, 1, RAMPS.wood[5]); rect(art, 20, 41, 4, 8, RAMPS.wood[2]); rect(art, 7, 48, 18, 1, RAMPS.wood[1]); rect(art, 11, 44, 6, 2, RAMPS.gold[3])
  disc(art, 15, 39.4, 6, 1.8, RAMPS.black[1])
  line(art, 20, 39, 23, 33, RAMPS.gold[2]); line(art, 21, 39, 24, 33, RAMPS.gold[3])
  disc(art, 17, 27, 9 + beat, 7.4 + beat, RAMPS.gold[2]); disc(art, 16.4, 26.6, 7.8 + beat, 6.2 + beat, RAMPS.gold[4]); disc(art, 17, 27.2, 4.6, 3.6, RAMPS.gold[2]); disc(art, 17.4, 27.4, 2.4, 1.9, RAMPS.black[1])
  for (const turn of [0, 1, 2, 3, 4, 5]) line(art, 17, 27, 17 + Math.cos(turn * 1.05) * 7.4, 27 + Math.sin(turn * 1.05) * 5.8, RAMPS.gold[3])
  outline(art, RAMPS.black[0], RAMPS.shingle[0])
  const note = fromRows(NOTE.map(row => row.padEnd(4, '.')), { n: RAMPS.black[1] })
  for (const start of [0, 9, 17]) {
    const age = (moment + start) % TUNE
    if (age > 17) continue
    stamp(art, note, Math.round(10 + start * 0.6 + Math.sin(age / 3 + start) * 3), Math.round(17 - age))
  }
  return { art, glow: null, anchor: { x: 16, y: 48 } }
}

/** What comes up in the garden instead of a bit of everything. `stage` runs from seedlings to a heavy crop. */
export function chosenCrop(wishes: Wishes, variant: number, stage: number): Prop | null {
  const kind = wishes.bed
  if (kind !== 'corn' && kind !== 'tomatoes' && kind !== 'flowers') return null
  const art = sprite(16, 30)
  const tall = (kind === 'corn' ? 8 : 5) + stage * (kind === 'corn' ? 6 : 4)
  for (const x of [4, 11]) {
    line(art, x, 27, x, 27 - tall, RAMPS.leaf[2])
    for (let up = 2; up < tall - 1; up += 4) for (const side of [-1, 1]) {
      line(art, x, 27 - up, x + side * (kind === 'corn' ? 4 : 3), 25 - up, RAMPS.leaf[side < 0 ? 4 : 3])
      if (kind === 'corn') put(art, x + side * 4, 26 - up, RAMPS.leaf[2])
    }
    if (kind === 'flowers') {
      const petals = [RAMPS.pink, RAMPS.gold, RAMPS.violet, RAMPS.red][(variant + (x > 8 ? 1 : 0)) % 4]
      const y = 26 - tall
      disc(art, x + 0.5, y, stage > 0 ? 2.6 : 1.4, stage > 0 ? 2.6 : 1.4, petals[4]); put(art, x - 1, y - 1, petals[5]); rect(art, x, y, 1, 1, RAMPS.gold[stage > 0 ? 2 : 4])
    } else if (stage > 0) {
      if (kind === 'corn') { rect(art, x + 1, 27 - tall + 4, 2, 5, RAMPS.gold[4]); rect(art, x + 2, 27 - tall + 4, 1, 5, RAMPS.gold[3]); rect(art, x - 1, 26 - tall, 3, 1, RAMPS.thatch[4]) }
      else for (const [dx, dy] of [[-2, -5], [2, -8], [0, -12]].slice(0, stage + 1)) { rect(art, x + dx - 1, 27 + dy, 3, 3, RAMPS.red[3]); put(art, x + dx - 1, 27 + dy, RAMPS.red[5]); put(art, x + dx + 1, 29 + dy, RAMPS.red[1]); put(art, x + dx, 26 + dy, RAMPS.leaf[4]) }
    }
  }
  return { art, glow: null, anchor: { x: 8, y: 27 } }
}

const range = (count: number) => Array.from({ length: count }, (_, index) => index)

/** Everything that stands somewhere because the learner said so. `ridge` is how high a house's roof
 * rises above the ground. Whatever thorns still have shows nothing of it. */
export function* wished(map: TownMap, wishes: Wishes, ridge: (plot: Plot) => number): Generator<StageItem, void, void> {
  const place = (archetypeId: string) => map.plots.find(plot => plot.archetypeId === archetypeId && !plot.thorns)
  const item = (key: string, frames: (Prop | null)[], x: number, y: number, extra: Partial<StageItem> = {}): StageItem | null => {
    const [first] = frames
    if (!first) return null
    return { key: `wish-${key}`, frames: frames.map(frame => frame!.art), glow: first.glow, x: Math.round(x), y: Math.round(y), depth: y, anchor: first.anchor, sway: 0, shade: 0, light: 0, lightRise: 0, bobbing: false, slotId: null, sign: false, smoke: null, flowering: null, ...extra }
  }
  const all: (StageItem | null)[] = []
  const home = place('home')
  if (home && wishes.cat) all.push(item('cat', range(LAZY.length).map(moment => cat(wishes.cat, moment)), home.foot.x - 20, home.foot.y + 15, { shade: 12, slotId: home.slotId }))
  const cafe = place('cafe')
  if (cafe && wishes.sign) all.push(item('sign', [signboard(wishes.sign)], cafe.foot.x - 50, cafe.foot.y + 12, { shade: 18, slotId: cafe.slotId }))
  const workshop = place('workshop')
  if (workshop && wishes.vane) {
    const frames = range(SWINGS).map(moment => vane(wishes.vane, moment))
    const up = ridge(workshop)
    all.push(item('vane', frames, workshop.foot.x, workshop.foot.y, { depth: workshop.foot.y + 0.5, slotId: workshop.slotId, anchor: { x: 13, y: 27 + up } }))
  }
  const square = place('plaza')
  if (square) {
    const at = { x: square.door.x * TILE + TILE / 2, y: square.door.y * TILE }
    if (wishes.square === 'flowers') for (const [index, [dx, dy]] of [[-78, 44], [-31, 44], [31, 44], [78, 44], [-86, 24], [86, 24]].entries())
      all.push(item(`tub-${index}`, [tub([RAMPS.pink, RAMPS.gold, RAMPS.violet, RAMPS.red][index % 4])], at.x + dx, at.y + dy, { shade: 16, slotId: square.slotId }))
    if (wishes.square === 'lights') {
      all.push(item('garland', [garland(148)], at.x, at.y + 22, { depth: at.y + 22.5, slotId: square.slotId }))
      // It lights the square under it, which a picture alone does not.
      for (const dx of [-44, 0, 44]) all.push(item(`glow-${dx}`, [{ art: sprite(1, 1), glow: null, anchor: { x: 0, y: 0 } }], at.x + dx, at.y + 30, { light: 58 }))
    }
    if (wishes.square === 'music') all.push(item('music', range(TUNE).map(gramophone), at.x + 88, at.y + 46, { shade: 20, slotId: square.slotId }))
  }
  for (const one of all) if (one) yield one
}

/** Each picture by itself, for looking at them side by side and for their tests. */
export const pictures = { signboard, vane, tub, garland, gramophone }
export const treat = (id: string): Sprite | null => TREATS[id] ? fromRows(TREATS[id].rows, TREATS[id].key) : null
export const vaneShape = (id: string): Sprite | null => VANES[id] ? fromRows(VANES[id], { g: RAMPS.gold[4], y: RAMPS.gold[5], r: RAMPS.red[3], k: RAMPS.black[1] }) : null
