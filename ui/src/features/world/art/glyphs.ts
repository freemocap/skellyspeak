import { ACCENTS, RAMPS, type Color } from './palette'
import { fromRows, outline, sprite, stamp, type Sprite } from './pixels'

/** Small signs for the interface, drawn in the same pixels as the village so a
 * button and the place behind it look made by the same hand. */
const KEY: Record<string, Color> = {
  b: RAMPS.water[2], B: RAMPS.water[3], g: RAMPS.oak[4], G: RAMPS.oak[3],
  l: RAMPS.wood[4], w: RAMPS.wood[3], W: RAMPS.wood[2], d: RAMPS.wood[1],
  y: RAMPS.gold[4], Y: RAMPS.gold[3], o: RAMPS.gold[2],
  m: RAMPS.cream[5], M: RAMPS.cream[4], n: RAMPS.cream[3], c: ACCENTS.white,
  s: RAMPS.silver[4], S: RAMPS.silver[2], z: RAMPS.silver[1], k: RAMPS.black[1],
  r: RAMPS.red[3], R: RAMPS.red[2], p: RAMPS.red[5], e: RAMPS.shingle[3], E: RAMPS.shingle[2],
}

const DRAWINGS = {
  map: ['..BBBBB..', '.BBggBBB.', 'BggggBBgB', 'BgggBBggg', 'BBggBBBgG', 'BBBgBBBBB', 'BBggGBBGB', '.BBgGBBB.', '..bbbbb..'],
  bag: ['...www...', '..w...w..', '.lllllll.', 'lwwwwwwwl', 'lwllllwwW', 'wwwyywwwW', 'wwwoowwwW', 'wwwwwwwWW', '.WWWWWWW.'],
  sun: ['....y....', '.y..y..y.', '..yYYYy..', '..YyyYY..', 'yyYyYYYyy', '..YYYYo..', '..yYYoy..', '.y..y..y.', '....y....'],
  moon: ['..mmmm...', '.mmMn....', 'mmMn.....', 'mMMn.....', 'mMMMn...m', 'mmMMMnnMm', '.mmMMMMm.', '..nnnnn..'],
  hammer: ['.sssss...', 'ssSSSSs..', 'sSSSSSSs.', '.zzlwzzz.', '...lw....', '...lw....', '...lw....', '...lw....', '...WW....'],
  call: ['.yyy.', '.yYo.', '.yYo.', '.yYo.', '..o..', '.....', '.yo..', '.Yo..'],
  cross: ['rr...rr', 'rrr.rrr', '.rrrrr.', '..rrr..', '.rrrrr.', 'RRR.RRR', 'RR...RR'],
  coin: ['..YYYYo..', '.YyyyyYo.', 'YyyYYYyYo', 'YyYYoYYYo', 'YyYYoYYYo', 'YyYYoYYYo', 'YYYYYYYYo', '.YYYYYYo.', '..ooooo..'],
  heart: ['.rr...rr.', 'rpprrrrrR', 'rprrrrrrR', 'rrrrrrrrR', '.rrrrrrR.', '..rrrrR..', '...rrR...', '....R....'],
  unfilled: ['.ee...ee.', 'eEEEeEEEe', 'eEEEEEEEe', 'eEEEEEEEe', '.eEEEEEe.', '..eEEEe..', '...eEe...', '....e....'],
  lock: ['..sss..', '.s...z.', '.s...z.', 'yyyyyyo', 'yYYkYYo', 'yYYkYYo', 'ooooooo'],
  onward: ['mm....', 'mmm...', '.mmm..', '..mmm.', '..mmm.', '.mmm..', 'nnn...', 'nn....'],
  home: ['....r....', '...rrr...', '..rrrrr..', '.rrrrrrr.', 'RRRRRRRRR', '.mmmmmmn.', '.mbmmWWn.', '.mbmmWWn.', '.mmmmWWn.'],
  voice: ['....m....', '...mm..m.', 'mmmmm...m', 'mmmmm.m.m', 'mmmmm.m.m', 'nnnnn...n', '...nn..n.', '....n....'],
  silent: ['....m....', '...mm....', 'mmmmm.r.r', 'mmmmm..r.', 'mmmmm.r.r', 'nnnnn....', '...nn....', '....n....'],
  book: ['rrrr.rrrr', 'rmmmrmmmR', 'rmnnrnnmR', 'rmmmrmmmR', 'rmnnrnnmR', 'rmmmrmmmR', 'RRRRRRRRR'],
} as const

export type GlyphName = keyof typeof DRAWINGS

const drawn = new Map<GlyphName, Sprite>()

export function glyph(name: GlyphName): Sprite {
  const known = drawn.get(name)
  if (known) return known
  const picture = fromRows(DRAWINGS[name], KEY)
  const framed = sprite(picture.width + 2, picture.height + 2)
  stamp(framed, picture, 1, 1)
  outline(framed, RAMPS.black[0], RAMPS.shingle[0])
  drawn.set(name, framed)
  return framed
}
