import { hash2 } from '@domain/noise'
import { toCanvas } from '@art/canvas'
import { RAMPS, color } from '@art/palette'
import { fromRows, outline, sprite, stamp, type Sprite } from '@art/pixels'
import { hushed } from '@art/thorns'
import { flag, hamlet } from '@globe/ornaments'
import { sightSmall, twice, type Sight } from '../sights'
import type { Spot } from './model'
import { snare } from './snared'

/** Throwaway: the pictures of places, free and caught, large for the map and small for the globe. */
const PAINTS = ['ochre', 'rose', 'white', 'mint', 'cobalt', 'cream'] as const, ROOFS = ['clay', 'clay', 'teal', 'slate', 'thatch'] as const, FLOWERS = [RAMPS.pink, RAMPS.gold, RAMPS.white], CLOTHS = ['red', 'gold', 'teal', 'violet', 'orange', 'cobalt'] as const
const halved = (s: Sprite): Sprite => { const out = sprite(Math.ceil(s.width / 2), Math.ceil(s.height / 2)); for (let y = 0; y < out.height; y++) for (let x = 0; x < out.width; x++) out.data[y * out.width + x] = s.data[Math.min(s.height - 1, y * 2) * s.width + Math.min(s.width - 1, x * 2)]; return out }
export interface Looks { free: HTMLCanvasElement[]; snared: HTMLCanvasElement; /** Where the place itself is in there. */ dx: number; dy: number; w: number; h: number; small: HTMLCanvasElement; smallSnared: HTMLCanvasElement; /** The brambles in flower, then less and less of them. */ going: () => HTMLCanvasElement[] }
const made = new Map<string, Looks>()
export function looksOf(s: Spot, order: number): Looks {
  const known = made.get(s.place.id); if (known) return known
  const n = Math.abs(Math.round(s.place.lat * 173 + s.place.lon * 311)), pick = <X>(k: number, list: readonly X[]) => list[Math.floor(hash2(n, k, 3) * list.length)]
  if (s.camp !== null) { const cloth = CLOTHS[order % CLOTHS.length], free = [0, 1, 2, 3].map(f => toCanvas(twice(flag(cloth, f)))), small = toCanvas(flag(cloth, 0)), looks: Looks = { free, snared: free[0], dx: 0, dy: 0, w: 26, h: 32, small, smallSnared: small, going: () => [] }; made.set(s.place.id, looks); return looks }
  const little = s.place.icon ? sightSmall(s.place.icon as Sight) : hamlet(pick(1, PAINTS), pick(2, ROOFS), 1 + Math.floor(hash2(n, 3, 3) * 3), false), art = twice(little), caught = snare(art, n % 97 + 3); let going: HTMLCanvasElement[] | null = null
  const looks: Looks = { free: [toCanvas(art)], snared: toCanvas(caught.art), dx: caught.dx, dy: caught.dy, w: art.width, h: art.height, small: toCanvas(little), smallSnared: toCanvas(halved(caught.art)), going: () => going ??= [1, .8, .55, .3, .12].map(grown => toCanvas(snare(art, n % 97 + 3, { bloom: pick(4, FLOWERS), grown }).art)) }
  made.set(s.place.id, looks); return looks
}
void hushed
const mark = (rows: string[], key: Record<string, number>, dark: string): HTMLCanvasElement => { const inner = fromRows(rows, key), art = sprite(inner.width + 2, inner.height + 2); stamp(art, inner, 1, 1); outline(art, color(dark)); return toCanvas(art) }
const HOUSE = ['..r..', '.rrr.', 'rrrrr', '.www.', '.wdw.']
/** Small enough to be seen from far off. */
export const MARKS = {
  free: mark(HOUSE, { r: RAMPS.clay[4], w: RAMPS.cream[5], d: RAMPS.wood[1] }, '4a2a10'), sight: mark(['..y..', '.yYy.', 'yYYYy', '.yYy.', '..y..'], { y: RAMPS.gold[3], Y: RAMPS.gold[5] }, '4a2a10'), caught: mark(HOUSE, { r: RAMPS.bramble[4], w: RAMPS.bramble[5], d: RAMPS.bramble[1] }, '1a0f2e'),
  flag: mark(['wrrr.', 'wrrrr', 'wrrr.', 'w....', 'w....'], { r: RAMPS.red[3], w: RAMPS.cream[5] }, '2a1020'), told: mark(['.yyy.', 'yy.yy', '...yy', '..yy.', '..yy.', '.....', '..yy.'], { y: RAMPS.gold[4] }, '3a2410'),
}
export const ASKING = (() => { const q = fromRows(['.yyyy.', 'yy..yy', '....yy', '...yy.', '..yy..', '......', '..yy..'], { y: RAMPS.gold[4] }), f = sprite(8, 9); stamp(f, q, 1, 1); outline(f, RAMPS.black[1]); return toCanvas(twice(f)) })()
export const BOAT = toCanvas(twice(sightSmall('canoe')))
/** A picture made larger with its slants kept, for a sight one walks up to. */
export function larger(s: Sprite, times: number): Sprite {
  let now = s
  for (let n = 0; n < times; n++) { const { width: w, height: h, data } = now, at = (x: number, y: number) => x < 0 || y < 0 || x >= w || y >= h ? 0 : data[y * w + x], out = sprite(w * 2, h * 2); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const p = at(x, y), a = at(x, y - 1), b = at(x + 1, y), c = at(x - 1, y), d = at(x, y + 1), o = y * 2 * w * 2 + x * 2; out.data[o] = c === a && c !== d && a !== b ? a : p; out.data[o + 1] = a === b && a !== c && b !== d ? b : p; out.data[o + w * 2] = d === c && d !== b && c !== a ? c : p; out.data[o + w * 2 + 1] = b === d && b !== a && d !== c ? d : p } now = out }
  return now
}
