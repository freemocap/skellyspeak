import { hash2, noise2 } from '../../../domain/world/noise'
import { INTERIOR, WALL, type Fitting, type Interior, type RoomRole } from '../../../domain/world/interior'
import { TILE } from '../../../domain/world/town'
import { plant } from './flora'
import { bench, woodpile, type Prop } from './furniture'
import { barrel, crate, pot } from './openings'
import { ACCENTS, RAMPS, color, type Ramp } from './palette'
import { PERSON, seated } from './people'
import { crop, disc, glaze, line, outline, put, rect, shade, sprite, stamp, type Sprite } from './pixels'
import { ROOM, room, type RoomPlan } from './rooms'
import type { StageItem } from './stage'
import { cat } from './wishes'
import { dish } from './dishes'
import type { PersonLook, SceneProp } from '../../../generated/contracts'

/** The rooms people walk into, seen from the front like the houses outside. The back wall is the one
 * from their cards, so a place looks the same wherever it is shown; the floor and everything on it is
 * drawn here. */

const WIDE = INTERIOR.width * TILE
const TALL = INTERIOR.height * TILE
/** How far the sides of the back wall in the cards stand out over the room. */
const SIDE = (ROOM.width - WIDE) / 2

const finish = (art: Sprite, glow: Sprite | null, x: number, y: number): Prop => { outline(art, RAMPS.black[0], RAMPS.shingle[0]); return { art, glow, anchor: { x, y } } }

// ── The floor ────────────────────────────────────────────────────────────────

type Surface = (x: number, y: number) => number
const planks = (wood: Ramp): Surface => (x, y) => {
  const board = Math.floor(y / 8)
  const joint = Math.floor(hash2(board, 5) * 60)
  if (y % 8 === 7) return wood[2]
  if ((x + joint) % 62 === 0) return wood[2]
  return shade(wood, 0.66 + hash2(board, Math.floor((x + joint) / 62), 3) * 0.16 + (noise2(x / 9, y / 2, 4) - 0.5) * 0.16 + (y % 8 === 0 ? 0.1 : 0))
}
const tiles = (light: Ramp, dark: Ramp): Surface => (x, y) => {
  const [column, row] = [Math.floor(x / 12), Math.floor(y / 10)]
  const ramp = (column + row) % 2 ? light : dark
  if (x % 12 === 11 || y % 10 === 9) return ramp[2]
  return shade(ramp, 0.72 + (hash2(column, row, 8) - 0.5) * 0.14 + (y % 10 === 0 ? 0.1 : 0))
}
const slabs = (stone: Ramp): Surface => (x, y) => {
  const row = Math.floor(y / 11)
  const shift = (row % 2) * 9
  const column = Math.floor((x + shift) / 18)
  if ((x + shift) % 18 === 17 || y % 11 === 10) return stone[2]
  return shade(stone, 0.6 + hash2(column, row, 6) * 0.2 + (noise2(x / 4, y / 4, 2) - 0.5) * 0.12)
}

function rug(art: Sprite, cx: number, cy: number, half: number, deep: number, cloth: Ramp, trim: Ramp): void {
  for (let y = -deep; y <= deep; y += 1) for (let x = -half; x <= half; x += 1) {
    const edge = Math.min(half - Math.abs(x), deep - Math.abs(y))
    const fringe = Math.abs(x) > half - 2
    if (fringe && (y + deep) % 2) continue
    const lozenge = (Math.abs(((x + 400) % 16) - 8) + Math.abs(((y + 400) % 12) - 6) * 1.3) < 4
    put(art, cx + x, cy + y, fringe ? trim[4] : edge < 2 ? cloth[2] : edge === 3 ? trim[4] : lozenge ? trim[3] : cloth[(x + y) % 3 ? 3 : 4])
  }
}

function floor(role: RoomRole, plan: RoomPlan): Sprite {
  const { look } = plan
  const [accent, second] = [RAMPS[look.accents[0]], RAMPS[look.accents[look.accents.length - 1]]]
  const art = sprite(WIDE, TALL)
  const surface = role === 'workshop' ? slabs(RAMPS[look.stone]) : role === 'cafe' ? tiles(RAMPS.cream, RAMPS.ochre) : planks(role === 'home' ? RAMPS.ochre : RAMPS.wood)
  for (let y = WALL; y < TALL; y += 1) for (let x = 0; x < WIDE; x += 1) put(art, x, y, surface(x, y - WALL))
  if (role === 'home') rug(art, 118, 142, 42, 16, second, RAMPS.cream)
  if (role === 'shop' || role === 'welcome') rug(art, 120, 128, 46, 14, accent, RAMPS.cream)
  stamp(art, crop(room(role, plan).back, SIDE, 0, WIDE, WALL), 0, 0)
  // What grows at the foot of the wall on the card is behind a counter there, and here it is not.
  const planter = role === 'home' ? 207 : role === 'cafe' ? 3 : null
  if (planter !== null) { rect(art, planter, WALL - 9, 22, 8, RAMPS.clay[3]); rect(art, planter, WALL - 9, 22, 1, RAMPS.clay[5]); rect(art, planter, WALL - 2, 22, 1, RAMPS.clay[1]); rect(art, planter + 19, WALL - 8, 3, 6, RAMPS.clay[2]) }
  // Where wall and floor meet, and the shade that lies there.
  rect(art, 0, WALL - 3, WIDE, 3, RAMPS.wood[2]); rect(art, 0, WALL - 3, WIDE, 1, RAMPS.wood[4]); rect(art, 0, WALL - 1, WIDE, 1, RAMPS.wood[0])
  for (let y = 0; y < 7; y += 1) for (let x = 0; x < WIDE; x += 1) glaze(art, x, WALL + y, color('1b1230', 96 - y * 13))
  // The walls to either side and in front are cut off, so the room can be looked into.
  for (let y = 0; y < TALL; y += 1) for (let x = 0; x < 6; x += 1) { glaze(art, x, y, color('1b1230', 90 - x * 15)); glaze(art, WIDE - 1 - x, y, color('1b1230', 90 - x * 15)) }
  for (const x of [0, WIDE - 3]) { rect(art, x, 0, 3, TALL, RAMPS.wood[1]); rect(art, x + (x ? 0 : 2), 0, 1, TALL, RAMPS.wood[3]) }
  rect(art, 0, TALL - 7, WIDE, 7, RAMPS.wood[1]); rect(art, 0, TALL - 7, WIDE, 1, RAMPS.wood[4]); rect(art, 0, TALL - 6, WIDE, 1, RAMPS.wood[2])
  // The way out: the mat, with the light from outside on it.
  const door = 7 * TILE + TILE / 2
  rect(art, door - 13, TALL - 7, 26, 7, plan.night ? RAMPS.indigo[1] : RAMPS.gold[5])
  rect(art, door - 15, TALL - 9, 2, 9, RAMPS.wood[4]); rect(art, door + 13, TALL - 9, 2, 9, RAMPS.wood[2])
  for (let y = 0; y < 9; y += 1) for (let x = -11; x < 11; x += 1) put(art, door + x, TALL - 17 + y, x === -11 || x === 10 || y === 0 || y === 8 ? RAMPS.thatch[2] : RAMPS.thatch[(x + y) % 2 ? 3 : 4])
  if (!plan.night) for (let y = 0; y < 26; y += 1) for (let x = -11 - (26 - y) / 3; x < 11 + (26 - y) / 3; x += 1) glaze(art, Math.round(door + x), TALL - 34 + y, color('fff3c0', 10 + y))
  return art
}

// ── What stands on it ────────────────────────────────────────────────────────

/** The counter as the cards show it, without the part that lies in front of whoever stands there. */
function counter(role: RoomRole, plan: RoomPlan): Prop {
  const [from, wide] = role === 'home' ? [80, 136] : [76, 164]
  const whole = room(role, plan).front
  const height = 44
  const art = sprite(wide, height + 3)
  stamp(art, crop(whole, SIDE + from, ROOM.height - height, wide, height), 0, 0)
  // Its foot, and its end where somebody can walk around it.
  rect(art, 0, height, wide, 2, RAMPS.wood[1]); rect(art, 0, height - 16, 1, 18, RAMPS.black[0])
  return { art, glow: null, anchor: { x: role === 'home' ? 68 : 84, y: height + 2 } }
}

function chair(wood: Ramp, legs = 4): Prop {
  const art = sprite(18 + (legs > 4 ? 4 : 0), 26)
  const wide = legs > 4 ? 16 : 12
  rect(art, 2, 1, 2, 14, wood[3]); rect(art, wide + 1, 1, 2, 14, wood[2]); rect(art, 2, 2, wide + 1, 2, wood[5]); rect(art, 2, 6, wide + 1, 2, wood[4])
  rect(art, 1, 12, wide + 3, 4, wood[4]); rect(art, 1, 12, wide + 3, 1, wood[5]); rect(art, 1, 15, wide + 3, 1, wood[1])
  for (let leg = 0; leg < Math.ceil(legs / 2) + (legs > 4 ? 1 : 0); leg += 1) { const x = 1 + Math.round((leg * wide) / (Math.ceil(legs / 2) - 1 + (legs > 4 ? 1 : 0))); rect(art, x, 16, 2, 7, wood[leg % 2 ? 2 : 3]) }
  if (legs > 4) rect(art, 9, 16, 2, 8, wood[4])
  return finish(art, null, Math.round((wide + 4) / 2), 24)
}

function roundTable(cloth: Ramp): Prop {
  const art = sprite(34, 28)
  rect(art, 16, 12, 3, 12, RAMPS.wood[2]); rect(art, 16, 12, 1, 12, RAMPS.wood[4]); rect(art, 11, 23, 13, 2, RAMPS.wood[2])
  disc(art, 17, 10, 14.4, 6.4, RAMPS.wood[1]); disc(art, 17, 8.6, 14.4, 6.4, cloth[3]); disc(art, 15, 7.6, 9, 3.6, cloth[4])
  for (let x = -13; x < 14; x += 3) put(art, 17 + x, 12 + Math.round(Math.sqrt(Math.max(0, 1 - (x / 14.4) ** 2)) * 3), cloth[5])
  rect(art, 20, 4, 5, 4, RAMPS.white[4]); rect(art, 20, 4, 5, 1, RAMPS.wood[2]); put(art, 25, 5, RAMPS.white[2]); put(art, 25, 6, RAMPS.white[2])
  return finish(art, null, 17, 25)
}

function stove(): Prop {
  const art = sprite(34, 52)
  const glow = sprite(34, 52)
  // Bricks, an iron door with the fire behind it, a pipe, and the soup.
  rect(art, 25, 1, 5, 24, RAMPS.black[3]); rect(art, 25, 1, 1, 24, RAMPS.black[5]); rect(art, 24, 5, 7, 2, RAMPS.black[2])
  for (let y = 24; y < 49; y += 1) for (let x = 2; x < 32; x += 1) { const row = Math.floor(y / 4); put(art, x, y, y % 4 === 3 || (x + (row % 2) * 4) % 8 === 7 ? RAMPS.brick[1] : shade(RAMPS.brick, 0.56 + hash2(Math.floor((x + (row % 2) * 4) / 8), row, 4) * 0.24)) }
  rect(art, 1, 22, 32, 4, RAMPS.black[3]); rect(art, 1, 22, 32, 1, RAMPS.black[5])
  rect(art, 9, 32, 14, 11, RAMPS.black[1]); rect(art, 9, 32, 14, 1, RAMPS.black[4]); rect(art, 11, 36, 10, 5, ACCENTS.ember); rect(art, 12, 38, 8, 3, RAMPS.gold[4])
  rect(glow, 11, 35, 10, 6, ACCENTS.windowGlow)
  for (let y = 11; y < 22; y += 1) for (let x = 6; x < 22; x += 1) if (y < 20 || (x > 7 && x < 20)) put(art, x, y, shade(RAMPS.teal, 0.8 - (x - 6) / 26 - (y - 11) * 0.02))
  rect(art, 5, 10, 18, 2, RAMPS.teal[5]); rect(art, 7, 10, 14, 1, RAMPS.orange[3]); rect(art, 3, 13, 3, 2, RAMPS.teal[2]); rect(art, 22, 13, 3, 2, RAMPS.teal[2])
  line(art, 17, 10, 21, 3, RAMPS.wood[4]); line(art, 18, 10, 22, 3, RAMPS.wood[2])
  return finish(art, glow, 17, 49)
}

function bed(cloth: Ramp, trim: Ramp): Prop {
  const art = sprite(42, 54)
  rect(art, 2, 2, 38, 12, RAMPS.wood[3]); rect(art, 2, 2, 38, 1, RAMPS.wood[5]); for (let x = 6; x < 38; x += 6) rect(art, x, 4, 1, 9, RAMPS.wood[1])
  rect(art, 3, 12, 36, 34, RAMPS.cream[4])
  for (const x of [6, 22]) { rect(art, x, 14, 14, 8, RAMPS.white[4]); rect(art, x, 14, 14, 1, RAMPS.white[5]); rect(art, x, 21, 14, 1, RAMPS.white[2]) }
  for (let y = 24; y < 47; y += 1) for (let x = 3; x < 39; x += 1) put(art, x, y, y === 24 || y === 25 ? trim[5] : Math.floor(x / 6) % 2 === Math.floor(y / 6) % 2 ? shade(cloth, 0.7 - (x / 42) * 0.2) : shade(trim, 0.74 - (x / 42) * 0.2))
  rect(art, 2, 46, 38, 5, RAMPS.wood[3]); rect(art, 2, 46, 38, 1, RAMPS.wood[5]); rect(art, 2, 50, 38, 1, RAMPS.wood[1])
  return finish(art, null, 21, 51)
}

function pottedPlant(petals: Ramp, seed: number): Prop {
  const leaves = plant('bush', seed, 0.66)
  const art = sprite(Math.max(26, leaves.width + 2), leaves.height + 14)
  stamp(art, leaves, 1 + ((art.width - 2 - leaves.width) >> 1), 0)
  pot(art, (art.width >> 1) - 5, art.height - 2, petals)
  for (let y = 0; y < 9; y += 1) for (let x = 0; x < 14 - Math.floor(y / 3) * 2; x += 1) put(art, (art.width >> 1) - 7 + Math.floor(y / 3) + x, art.height - 11 + y, shade(RAMPS.clay, 0.76 - x / 22 - (y === 0 ? -0.16 : 0)))
  return finish(art, null, art.width >> 1, art.height - 2)
}

function sawhorse(): Prop {
  const art = sprite(40, 24)
  for (const x of [6, 28]) { line(art, x, 8, x - 3, 21, RAMPS.wood[3]); line(art, x + 1, 8, x + 4, 21, RAMPS.wood[2]); line(art, x + 1, 8, x - 2, 21, RAMPS.wood[4]) }
  rect(art, 1, 3, 38, 5, RAMPS.wood[5]); rect(art, 1, 7, 38, 1, RAMPS.wood[2]); for (let x = 4; x < 38; x += 8) rect(art, x, 5, 4, 1, RAMPS.wood[4])
  for (const [x, y] of [[14, 21], [18, 22], [23, 21]]) rect(art, x, y, 2, 1, RAMPS.wood[5])
  return finish(art, null, 20, 22)
}

function crates(first: Ramp, second: Ramp): Prop {
  const art = sprite(40, 32)
  crate(art, 2, 18, first); crate(art, 19, 18, second); crate(art, 10, 7, RAMPS.leaf)
  return finish(art, null, 20, 29)
}
function keg(): Prop { const art = sprite(18, 22); barrel(art, 2, 4); return finish(art, null, 8, 19) }

function box(): Prop {
  const art = sprite(26, 24)
  for (let y = 6; y < 21; y += 1) for (let x = 2; x < 24; x += 1) put(art, x, y, shade(RAMPS.shingle, 0.86 - (x / 24) * 0.24 - (y > 18 ? 0.16 : 0)))
  rect(art, 2, 3, 22, 4, RAMPS.shingle[5]); rect(art, 2, 6, 22, 1, RAMPS.shingle[2]); rect(art, 11, 3, 4, 10, RAMPS.gold[4]); rect(art, 11, 12, 4, 1, RAMPS.gold[2])
  return finish(art, null, 13, 38)
}
function letter(): Prop {
  const art = sprite(22, 14)
  rect(art, 2, 2, 18, 10, RAMPS.cream[5]); line(art, 2, 2, 10, 8, RAMPS.cream[2]); line(art, 19, 2, 11, 8, RAMPS.cream[2]); rect(art, 2, 11, 18, 1, RAMPS.cream[2]); disc(art, 10.5, 8, 2, 2, RAMPS.red[3])
  return finish(art, null, 11, 30)
}
function glass(): Prop {
  const art = sprite(16, 22)
  for (let y = 4; y < 20; y += 1) for (let x = 3 + Math.floor((y - 4) / 8); x < 13 - Math.floor((y - 4) / 8); x += 1) put(art, x, y, y < 7 ? ACCENTS.glassShine : shade(RAMPS.wood, 0.42 + (y < 11 ? 0.36 : 0)))
  rect(art, 4, 5, 1, 12, ACCENTS.white); line(art, 9, 7, 12, 0, RAMPS.red[3])
  return finish(art, null, 8, 37)
}

/** Something to eat or drink, put down on the counter. */
function served(id: string): Prop | null {
  const art = dish(id)
  return art && { art, glow: null, anchor: { x: art.width >> 1, y: art.height + 16 } }
}

/** How long a guest goes on before it all begins again, in pictures, and how long a sip takes. */
const [EVENING, SIP] = [86, 11]
/** A guest at a table. Every now and then they drink, each in their own time. */
function guest(look: PersonLook, nth: number): { frames: Sprite[]; anchor: { x: number; y: number } } {
  const [rests, drinks] = [seated(look, false), seated(look, true)]
  const first = Math.floor(hash2(nth, 5, 3) * (EVENING / 2 - SIP))
  const frames = Array.from({ length: EVENING }, (_, at) => [first, first + EVENING / 2].some(from => at >= from && at < from + SIP) ? drinks : rests)
  return { frames, anchor: { x: PERSON.anchorX, y: PERSON.anchorY } }
}

const PROPS: Record<SceneProp, () => Prop> = { box, letter, glass }
const pictured: Partial<Record<SceneProp, Sprite>> = {}
/** What somebody is busy with, by itself. */
export const propPicture = (kind: SceneProp): Sprite => pictured[kind] ??= PROPS[kind]().art

function fitted(kind: Fitting, role: RoomRole, plan: RoomPlan, wishes: { cat?: string }): Prop | null {
  const { look, seed } = plan
  const [accent, second, wood] = [RAMPS[look.accents[0]], RAMPS[look.accents[look.accents.length - 1]], RAMPS[look.frame]]
  switch (kind) {
    case 'counter': return counter(role, plan)
    case 'stove': return stove()
    case 'bed': return bed(accent, RAMPS.cream)
    case 'chair': return chair(wood === RAMPS.wood ? RAMPS.teak : RAMPS.wood)
    case 'odd-chair': return chair(RAMPS.wood, 5)
    case 'round-table': return roundTable(second)
    case 'plant': return pottedPlant(RAMPS.pink, seed)
    case 'bench': return bench()
    case 'woodpile': return woodpile()
    case 'sawhorse': return sawhorse()
    case 'crates': return crates(RAMPS.orange, RAMPS.red)
    case 'barrel': return keg()
    case 'cat': return wishes.cat ? cat(wishes.cat) : null
    case 'box': case 'letter': case 'glass': return PROPS[kind]()
    case 'served': case 'guest': return null
  }
}

export interface InteriorArt { land: Sprite; items: StageItem[] }

const mirrored = (art: Sprite): Sprite => { const turned = sprite(art.width, art.height); stamp(turned, art, 0, 0, true); return turned }

/** The whole room: its floor and walls as one picture, and everything somebody can walk around.
 * `guests` are the people at the tables, who can be picked out like anybody else. */
export function interior(role: RoomRole, laid: Interior, plan: RoomPlan, { guests = [], ...wishes }: { cat?: string; guests?: readonly { id: string; look: PersonLook }[] } = {}): InteriorArt {
  const items = laid.fittings.flatMap(({ kind, x, y, flip, of }, index): StageItem[] => {
    const nth = kind === 'guest' ? guests.findIndex(({ id }) => id === of) : -1
    const sits = nth >= 0 ? guest(guests[nth].look, nth) : null
    const single = kind === 'served' ? served(of!) : fitted(kind, role, plan, wishes)
    const prop = sits ?? (single && { frames: [single.art], anchor: single.anchor })
    if (!prop) return []
    const other = new Map<Sprite, Sprite>()
    const turn = (art: Sprite) => { if (!flip) return art; if (!other.has(art)) other.set(art, mirrored(art)); return other.get(art)! }
    return [{ key: `${kind}-${of ?? index}`, frames: prop.frames.map(turn), glow: null, x, y: Math.floor(y), depth: y, anchor: prop.anchor, sway: 0, shade: 0, light: 0, lightRise: 0, bobbing: false, slotId: sits ? of! : null, sign: sits !== null, smoke: null, flowering: null }]
  })
  return { land: floor(role, plan), items: items.sort((a, b) => a.depth - b.depth) }
}
