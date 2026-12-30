import { ACCENTS, RAMPS, color, type Color } from './palette'
import { fromRows, outline, sprite, stamp, type Sprite } from './pixels'

/** Small signs for the interface, drawn in the same pixels as the village so a
 * button and the place behind it look made by the same hand. */
const KEY: Record<string, Color> = {
  b: RAMPS.water[2], B: RAMPS.water[3], g: RAMPS.oak[4], G: RAMPS.oak[3],
  l: RAMPS.wood[4], w: RAMPS.wood[3], W: RAMPS.wood[2], d: RAMPS.wood[1],
  y: RAMPS.gold[4], Y: RAMPS.gold[3], o: RAMPS.gold[2],
  m: RAMPS.cream[5], M: RAMPS.cream[4], n: RAMPS.cream[3], c: ACCENTS.white,
  s: RAMPS.silver[4], S: RAMPS.silver[2], z: RAMPS.silver[1], k: RAMPS.black[1],
  // A hollow: whatever it is drawn on, seen a little darker.
  u: color('1b1f45', 22), U: color('1b1f45', 58),
  A: RAMPS.dew[3], V: RAMPS.dew[2], C: RAMPS.dew[1], X: RAMPS.dew[5],
  t: RAMPS.bramble[4], T: RAMPS.bramble[3], h: RAMPS.bramble[2], H: RAMPS.bramble[5],
  r: RAMPS.red[3], R: RAMPS.red[2], q: RAMPS.red[4], p: RAMPS.red[5], e: RAMPS.shingle[3], E: RAMPS.shingle[2],
}

const DRAWINGS = {
  map: ['..BBBBB..', '.BBggBBB.', 'BggggBBgB', 'BgggBBggg', 'BBggBBBgG', 'BBBgBBBBB', 'BBggGBBGB', '.BBgGBBB.', '..bbbbb..'],
  // The same world on a sheet that has been folded twice.
  sheet: ['mm.....mm', 'mmmnnnmmm', 'mggngnmBB', 'mggnggmBm', 'mmgngnmmm', 'BmmnnnggB', 'BBmnBnmgm', 'mmmnBnmmm', '...nnn...'],
  bag: ['...www...', '..w...w..', '.lllllll.', 'lwwwwwwwl', 'lwllllwwW', 'wwwyywwwW', 'wwwoowwwW', 'wwwwwwwWW', '.WWWWWWW.'],
  purse: ['...w.w...', '..lwwwl..', '...www...', '..lwwwl..', '.lwwwwwl.', 'lwwyyowwW', 'lwwyyowwW', 'wwwwwwwWW', '.WWWWWWW.'],
  sun: ['....y....', '.y..y..y.', '..yYYYy..', '..YyyYY..', 'yyYyYYYyy', '..YYYYo..', '..yYYoy..', '.y..y..y.', '....y....'],
  moon: ['..mmmm...', '.mmMn....', 'mmMn.....', 'mMMn.....', 'mMMMn...m', 'mmMMMnnMm', '.mmMMMMm.', '..nnnnn..'],
  hammer: ['.sssss...', 'ssSSSSs..', 'sSSSSSSs.', '.zzlwzzz.', '...lw....', '...lw....', '...lw....', '...lw....', '...WW....'],
  call: ['.yyy.', '.yYo.', '.yYo.', '.yYo.', '..o..', '.....', '.yo..', '.Yo..'],
  cross: ['rr...rr', 'rrr.rrr', '.rrrrr.', '..rrr..', '.rrrrr.', 'RRR.RRR', 'RR...RR'],
  coin: ['..YYYYo..', '.YyyyyYo.', 'YyyYYYyYo', 'YyYYoYYYo', 'YyYYoYYYo', 'YyYYoYYYo', 'YYYYYYYYo', '.YYYYYYo.', '..ooooo..'],
  drop: ['...A...', '...A...', '..AAV..', '.AXAVV.', 'AAXAVVV', 'AAAVVVC', 'AAVVVCC', '.VVVCC.', '..CCC..'],
  // A curl of bramble with its thorns out.
  thorn: ['....H....', '.H.ttt.H.', '..tT.Tt..', '.HT...tH.', '..T.t.T..', '.Hh.TtT..', '..hh..H..', '.H.hhhh.H', '....H..hh'],
  // A word that was freed, one that can grow, and one that could be planted.
  butterfly: ['.yy...yy.', 'yYYy.yYYy', 'yqqYkYqqy', '.YqYkYqY.', '..YYkYY..', '.yYqkqYy.', '.yYY.YYy.', '..y...y..'],
  leaf: ['......gg', '....gggG', '..ggGggG', '.ggGgGG.', '.gGgGG..', 'GgGGG...', 'G.......'],
  seed: ['...ll...', '..lwwl..', '.lwwwwW.', '.lwwwwW.', '.wwwwWW.', '..WWWW..'],
  pause: ['mm..mm', 'mm..mm', 'mm..mm', 'mm..mm', 'mm..mm', 'nn..nn'],
  // What a curl of bramble turns into.
  bloom: ['..pp.pp..', '.pqqpqqp.', '.pqyyyqp.', '..pyYyp..', '.pqyyyqp.', '.pqqpqqp.', '..pp.pp..', '....g.gg.', '....Ggg..'],
  heart: ['.qqq.qqq.', 'qpqqrqqrR', 'qpqrrrrrR', 'qqrrrrrrR', 'rrrrrrrRR', '.rrrrrRR.', '..rrrRR..', '...rRR...', '....R....'],
  // The place for one: hollow, with a soft edge of its own instead of the dark one.
  unfilled: ['.lll.lll.', 'lUUUlUUUl', 'lUuuuuuul', 'lUuuuuuul', 'luuuuuuul', '.luuuuul.', '..luuul..', '...lul...', '....l....'],
  // A reply that has been given, and one still to come.
  said: ['yyyyyyyyo', 'yYYYYYYYo', 'yYYYYYYYo', 'yYYYYYYYo', 'ooYYYoooo', '..Yoo....', '..o......'],
  unsaid: ['lllllllll', 'lUUUUUUUl', 'lUuuuuuul', 'lUuuuuuul', 'llluullll', '..lul....', '..ll.....'],
  // Somebody has not understood what that has to do with anything.
  puzzled: ['.YYYYY.', 'YYoooYY', 'YYo..YY', '....YYo', '...YYo.', '..YYo..', '..YYo..', '.......', '..YYo..', '..YYo..'],
  // A window spread out, and one put back among others.
  grow: ['mmmmmmmmm', 'mmmmmmmmm', 'm.......m', 'm.......m', 'm.......m', 'm.......m', 'nnnnnnnnn'],
  shrink: ['..mmmmmmm', '..mmmmmmm', '..m.....m', 'mmmmmmm.m', 'mmmmmmm.m', 'm.....mnn', 'm.....m..', 'nnnnnnn..'],
  lock: ['..sss..', '.s...z.', '.s...z.', 'yyyyyyo', 'yYYkYYo', 'yYYkYYo', 'ooooooo'],
  onward: ['mm....', 'mmm...', '.mmm..', '..mmm.', '..mmm.', '.mmm..', 'nnn...', 'nn....'],
  home: ['....r....', '...rrr...', '..rrrrr..', '.rrrrrrr.', 'RRRRRRRRR', '.mmmmmmn.', '.mbmmWWn.', '.mbmmWWn.', '.mmmmWWn.'],
  voice: ['....m....', '...mm..m.', 'mmmmm...m', 'mmmmm.m.m', 'mmmmm.m.m', 'nnnnn...n', '...nn..n.', '....n....'],
  silent: ['....m....', '...mm....', 'mmmmm.r.r', 'mmmmm..r.', 'mmmmm.r.r', 'nnnnn....', '...nn....', '....n....'],
  // Sheets of a map, one over the other.
  layers: ['....m....', '..mmmmm..', 'mmmmmmmmm', '..mmmmm..', 'g...m...g', '.ggg.ggg.', 'b..ggg..b', '.BBb.bBB.', '...BBB...'],
  // For the journal of a journey.
  compass: ['..wwwww..', '.wmmRmmw.', 'wmmmRmmmw', 'wmmrRmmmw', 'wmmrkbmmw', 'wmmmBbmmw', 'wmmmBmmmw', '.wmmBmmw.', '..wwwww..'],
  list: ['yy.mmmmmm', 'oo.nnnnnn', '.........', 'yy.mmmmmm', 'oo.nnnnnn', '.........', 'yy.mmmmmm', 'oo.nnnnnn'],
  // Two who talk at once.
  tongues: ['yyyyyyy..', 'yYYYYYo..', 'yYYYYYo..', 'yYYYYYoqq', 'ooYooooRr', '.yo..qRRr', '.o...qRRr', '.....rrRr', '.......R.'],
  // Clean 3-node connected network triangle (SkellyNet).
  strand: ['...yyy...', '...yYo...', '..c.o.c..', '.c.....c.', '.c.....c.', 'yy.....yy', 'yYoccccyY', 'oo.....oo', '.........'],
  book: ['rrrr.rrrr', 'rmmmrmmmR', 'rmnnrnnmR', 'rmmmrmmmR', 'rmnnrnnmR', 'rmmmrmmmR', 'RRRRRRRRR'],
  // What there is to play in a town: a gym, a café and a garden.
  barbell: ['.rr...rr.', 'zrR...rRz', 'zrRsssrRz', 'zrRSSSrRz', 'zrR...rRz', '.RR...RR.'],
  cup: ['.mmmmm...', 'mWwwwWm..', 'mmWWWmmmm', 'mmmmmmm.m', 'mmmmmmm.m', 'mmmmmmnm.', '.mmmmn...', 'nnnnnnnnn'],
  can: ['....ggg..', '...g...g.', 'g..gggggg', 'gg.gggGGg', '.gggggGGg', '..ggggGGg', '...gggGG.', '...gGGGG.'],
} as const

export type GlyphName = keyof typeof DRAWINGS
/** Signs for what is not there yet are drawn without the dark line round everything else. */
const FAINT: readonly GlyphName[] = ['unfilled', 'unsaid']

const drawn = new Map<GlyphName, Sprite>()

export function glyph(name: GlyphName): Sprite {
  const known = drawn.get(name)
  if (known) return known
  const picture = fromRows(DRAWINGS[name], KEY)
  const framed = sprite(picture.width + 2, picture.height + 2)
  stamp(framed, picture, 1, 1)
  if (!FAINT.includes(name)) outline(framed, RAMPS.black[0], RAMPS.shingle[0])
  drawn.set(name, framed)
  return framed
}
