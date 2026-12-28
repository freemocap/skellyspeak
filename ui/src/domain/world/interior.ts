import type { LocationRole } from '../../generated/contracts'
import type { Tile } from './route'
import { TILE, type Plot, type TownMap } from './town'

/** Lays out a room somebody can walk into: a back wall with things on it, whoever it belongs to in
 * front of that, something to stand at, and the floor with the way out at its foot. Where people can
 * walk and what has a name is decided here; how any of it looks belongs to the art modules. */

export const INTERIOR = { width: 15, height: 11 } as const
/** The part of the room that is wall, in world pixels. */
export const WALL = 4 * TILE

/** The rooms there are. The square and the garden have no walls to be inside of. */
export const ROOMED = ['welcome', 'shop', 'home', 'cafe', 'workshop'] as const satisfies readonly LocationRole[]
export type RoomRole = typeof ROOMED[number]
export const hasRoom = (role: LocationRole): role is RoomRole => (ROOMED as readonly LocationRole[]).includes(role)

/** The way out, among the places of a room. */
export const DOORWAY = 'doorway'

export type Fitting = 'counter' | 'stove' | 'bed' | 'chair' | 'odd-chair' | 'round-table' | 'plant' | 'bench' | 'woodpile' | 'sawhorse' | 'crates' | 'barrel' | 'cat' | 'box' | 'letter' | 'glass' | 'guest' | 'served'

/** Something standing in the room, by the world pixel where it touches the floor. `of` tells which
 * one it is where that is not all the same: which guest, and what was served. */
export interface Fitted { kind: Fitting; x: number; y: number; flip?: boolean; of?: string }
/** Something with a name: where it can be seen, and where to stand to look at it. */
export interface Named { id: string; left: number; top: number; width: number; height: number; stop: Tile }

interface Layout {
  fittings: readonly Fitted[]
  /** Tiles that are taken, as left, top, width and height. */
  taken: readonly (readonly [number, number, number, number])[]
  named: readonly Named[]
  /** Where whoever lives or works here is, and where a visitor stands to talk with them. */
  keeper: Tile
  meet: Tile
  /** Where guests can sit, in the order in which the places fill, each with the place to stand to
   * talk with them. Whoever sits to the right of a table looks to the left. */
  seats?: readonly { x: number; y: number; flip: boolean; stop: Tile }[]
}

const { width: W, height: H } = INTERIOR
const FOOT = 6 * TILE
/** What stands at the counter's row: from here to the right wall. */
const COUNTER: Fitted = { kind: 'counter', x: 160, y: FOOT }
const BEHIND: Pick<Layout, 'keeper' | 'meet'> = { keeper: { x: 7, y: 4 }, meet: { x: 7, y: 6 } }
const named = (id: string, left: number, top: number, width: number, height: number, x: number, y = 6): Named => ({ id, left, top, width, height, stop: { x, y } })

/** Where the café's tables stand: two on either side of the way to the counter. */
const CAFE_TABLES = [[40, 122], [196, 122], [46, 158], [190, 158]] as const
const seat = (table: number, flip: boolean, x: number, y = 7) => ({ x: CAFE_TABLES[table][0] + (flip ? 20 : -20), y: CAFE_TABLES[table][1] - 3, flip, stop: { x, y } })

/** How many things fit on the counter to the left of whoever works there. */
const ROOM_FOR = 2

/** What the shop has on its wall comes from its shelves; see `layInterior`. */
const SHELF = { left: 112, top: 20, step: 24 }

const LAYOUTS: Record<RoomRole, Layout> = {
  shop: {
    ...BEHIND, fittings: [COUNTER, { kind: 'crates', x: 26, y: 9 * TILE }, { kind: 'barrel', x: 222, y: 9 * TILE - 2 }, { kind: 'plant', x: 222, y: 7 * TILE + 8 }],
    taken: [[5, 5, 10, 1], [0, 8, 3, 1], [13, 8, 2, 1], [13, 7, 2, 1]], named: [],
  },
  welcome: {
    ...BEHIND, fittings: [COUNTER, { kind: 'bench', x: 30, y: 8 * TILE }, { kind: 'plant', x: 224, y: 8 * TILE + 6 }],
    taken: [[5, 5, 10, 1], [1, 7, 2, 1], [13, 8, 2, 1]],
    named: [named('window', 4, 12, 28, 38, 2, 5), named('map', 114, 14, 58, 36, 9), named('books', 180, 22, 46, 22, 12), named('book', 124, 76, 34, 10, 8), named('bell', 166, 70, 20, 16, 10), named('flag', 202, 58, 18, 26, 12), named('bench', 14, 108, 32, 20, 2, 8), named('plant', 212, 96, 24, 38, 12, 8)],
  },
  home: {
    ...BEHIND, fittings: [{ ...COUNTER, x: 148 }, { kind: 'stove', x: 28, y: 5 * TILE + 2 }, { kind: 'bed', x: 214, y: 10 * TILE - 2 }, { kind: 'chair', x: 104, y: 7 * TILE + 8 }, { kind: 'chair', x: 176, y: 7 * TILE + 8, flip: true }, { kind: 'plant', x: 18, y: 9 * TILE }],
    taken: [[5, 5, 9, 1], [0, 4, 4, 1], [12, 8, 3, 2], [6, 7, 1, 1], [10, 7, 2, 1], [0, 8, 2, 1]],
    named: [named('window', 112, 8, 42, 42, 8), named('picture', 160, 10, 44, 38, 11), named('stove', 14, 46, 30, 36, 2, 5), named('pot', 16, 34, 26, 14, 3, 5), named('table', 84, 78, 130, 18, 8), named('chair', 96, 98, 18, 24, 5, 7), named('bed', 196, 112, 38, 46, 11, 9), named('plant', 6, 106, 24, 38, 2, 8)],
  },
  cafe: {
    ...BEHIND, fittings: [COUNTER, ...CAFE_TABLES.flatMap(([x, y]): Fitted[] => [{ kind: 'round-table', x, y }, { kind: 'chair', x: x - 22, y: y - 4 }, { kind: 'chair', x: x + 22, y: y - 4, flip: true }])],
    taken: [[5, 5, 10, 1], [1, 7, 3, 1], [10, 7, 4, 1], [1, 9, 4, 1], [10, 9, 4, 1]],
    named: [named('cups', 110, 14, 56, 14, 9), named('menu', 172, 10, 36, 40, 12), named('cup', 128, 70, 14, 14, 8), named('pastry', 154, 72, 30, 12, 10), named('table', 26, 96, 28, 24, 2, 8), named('chair', 54, 94, 16, 26, 4, 8), named('lamp', 18, 4, 14, 20, 2, 5)],
    seats: [seat(1, false, 9), seat(1, true, 14), seat(2, false, 0, 9), seat(3, true, 14, 9), seat(3, false, 9, 9), seat(0, false, 1, 8)],
  },
  workshop: {
    ...BEHIND, fittings: [COUNTER, { kind: 'woodpile', x: 26, y: 8 * TILE + 4 }, { kind: 'odd-chair', x: 200, y: 8 * TILE + 8 }, { kind: 'sawhorse', x: 148, y: 9 * TILE + 6 }],
    taken: [[5, 5, 10, 1], [0, 7, 3, 1], [12, 7, 1, 1], [8, 8, 3, 1]],
    named: [named('window', 4, 10, 28, 38, 2, 5), named('hammer', 112, 8, 20, 34, 8), named('saw', 130, 10, 40, 20, 9), named('wrench', 172, 6, 14, 34, 11), named('paint', 138, 32, 72, 14, 10), named('wood', 10, 108, 34, 24, 3, 8), named('chair', 190, 112, 20, 26, 11, 8)],
  },
}

/** Somebody at a table, by the world pixel where their chair stands, and where to stand to talk with them. Whoever is `flip`ped
 * looks to the left. */
export interface Seated { id: string; x: number; y: number; flip: boolean; stop: Tile }
export interface Interior extends Pick<Layout, 'fittings' | 'named' | 'keeper' | 'meet'> { map: TownMap; entry: Tile; seated: readonly Seated[] }

/** How many guests a room has places for. */
export const seatsIn = (role: RoomRole): number => LAYOUTS[role].seats?.length ?? 0

/** `goods` are what stands on the shop's shelf, from left to right, `props` what somebody is busy with
 * at the moment, `served` what the learner has in front of them on the counter, and `guests` who sits at
 * the tables, each on a chair of their own. */
export function layInterior(role: RoomRole, { goods = [], props = [], cat = false, served = [], guests = [] }: { goods?: readonly string[]; props?: readonly Fitting[]; cat?: boolean; served?: readonly string[]; guests?: readonly { id: string; seat: number }[] } = {}): Interior {
  const layout = LAYOUTS[role]
  const blocked = new Uint8Array(W * H)
  const block = (x: number, y: number) => { if (x >= 0 && y >= 0 && x < W && y < H) blocked[y * W + x] = 1 }
  for (let y = 0; y < H; y += 1) for (let x = 0; x < W; x += 1) if (y < 4 || (y === H - 1 && x !== 7)) block(x, y)
  for (const [left, top, width, height] of layout.taken) for (let y = top; y < top + height; y += 1) for (let x = left; x < left + width; x += 1) block(x, y)

  const fittings = [...layout.fittings]
  const names = [...layout.named, ...goods.map((id, index) => named(id, SHELF.left + index * SHELF.step, SHELF.top, 24, 24, Math.round((SHELF.left + index * SHELF.step + 12) / TILE - 0.5)))]
  // What they are busy with lies on the counter, right in front of them.
  for (const [index, kind] of props.entries()) {
    const x = 104 - index * 18
    fittings.push({ kind, x, y: FOOT + 0.5 })
    names.push(named(kind, x - 11, FOOT - 36, 22, 20, 6))
  }
  // What the learner has ordered is put down beside that, the last of it first.
  for (const [index, of] of served.slice(-ROOM_FOR + props.length).reverse().entries()) fittings.push({ kind: 'served', of, x: 102 - (props.length + index) * 17, y: FOOT + 0.6 })
  const seated = guests.flatMap(({ id, seat }) => {
    const place = layout.seats?.[seat]
    if (!place) return []
    const { x, y, flip, stop } = place
    fittings.push({ kind: 'guest', of: id, x, y, flip })
    return [{ id, x, y, flip, stop }]
  })
  if (cat) { fittings.push({ kind: 'cat', x: 150, y: 9 * TILE + 4 }); block(9, 8); names.push(named('cat', 140, 9 * TILE - 14, 20, 20, 8, 8)) }

  const plots: Plot[] = names.map(({ id, stop }) => ({ slotId: id, archetypeId: 'thing', x: 0, y: 0, tier: 1, door: stop, stop, foot: { x: stop.x * TILE + TILE / 2, y: stop.y * TILE } }))
  const out: Tile = { x: 7, y: H - 1 }
  plots.push({ slotId: DOORWAY, archetypeId: DOORWAY, x: 0, y: 0, tier: 1, door: out, stop: out, foot: { x: out.x * TILE + TILE / 2, y: H * TILE } })
  const map: TownMap = { width: W, height: H, setting: 'crossroads', ground: Array.from({ length: W * H }, () => 'dock' as const), blocked, plots, props: [], plaza: { x: 7, y: 8 }, arrival: out }
  return { map, entry: { x: 7, y: 8 }, fittings, named: names, seated, keeper: layout.keeper, meet: layout.meet }
}
