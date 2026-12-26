// The game's own painters, and the few small drawings that this branch does not have yet.
import { toCanvas } from '../../../../../ui/src/features/world/art/canvas'
import { glyph, type GlyphName } from '../../../../../ui/src/features/world/art/glyphs'
import { itemIcon } from '../../../../../ui/src/features/world/art/icons'
import { ACCENTS, RAMPS, color, type Color } from '../../../../../ui/src/features/world/art/palette'
import { fromRows, outline, sprite, stamp, type Sprite } from '../../../../../ui/src/features/world/art/pixels'

const BRAMBLE = ['1a0f2e', '2f1c49', '4a2f69', '6b4788', '9068aa', 'c39fd0'].map(tone => color(tone))
const DEW = ['1d4a78', '2f7fb6', '57b4dc', '93dcee', 'c9f4f8', 'ffffff'].map(tone => color(tone))
const KEY: Record<string, Color> = {
  m: RAMPS.cream[5], M: RAMPS.cream[4], n: RAMPS.cream[3], N: RAMPS.cream[2], y: RAMPS.gold[4], Y: RAMPS.gold[3], o: RAMPS.gold[2],
  s: RAMPS.silver[4], S: RAMPS.silver[2], z: RAMPS.silver[1], l: RAMPS.wood[4], w: RAMPS.wood[3], W: RAMPS.wood[2], c: ACCENTS.white,
  b: RAMPS.water[2], B: RAMPS.water[4], g: RAMPS.oak[4], G: RAMPS.oak[3], r: RAMPS.red[3], R: RAMPS.red[2],
  p: RAMPS.red[5], q: RAMPS.red[4], t: BRAMBLE[4], T: BRAMBLE[3], h: BRAMBLE[2], H: BRAMBLE[5], A: DEW[3], V: DEW[2], C: DEW[1], X: DEW[5],
}
const SIGNS: Record<string, readonly string[]> = {
  mic: ['...sss...', '..scsSS..', '..ssSSS..', '..scsSS..', 's.ssSSS.z', 's.sSSSS.z', '.s.SSS.z.', '..ssszz..', '....s....', '..ssszz..'],
  keys: ['mmmmmmmmmmmm', 'mWmWmWmWmWmn', 'mmmmmmmmmmmn', 'mmWmWmWmWmmn', 'mmmmmmmmmmmn', 'mWmWWWWWWmWn', 'nnnnnnnnnnnn'],
  tiles: ['......yyyyy.', '......yYYYo.', '......yYYYo.', '......ooooo.', '............', 'mmmmm.mmmmm.', 'mMMMn.mMMMn.', 'mMMMn.mMMMn.', 'mnnnn.mnnnn.'],
  lines: ['mmmmmmmmmm', 'nnnnnnnnnn', '..........', 'yyyyyyyyyy', 'oooooooooo', '..........', 'mmmmmmmmmm', 'nnnnnnnnnn'],
  thorn: ['....H....', '.H.ttt.H.', '..tT.Tt..', '.HT...tH.', '..T.t.T..', '.Hh.TtT..', '..hh..H..', '.H.hhhh.H', '....H..hh'],
  // Loosened, and not gone yet.
  bud: ['....H....', '.H..q..H.', '...pqq...', '..qpqqr..', '..qqqrr..', '.tGrrrGt.', '.hhgGghh.', '.H.hGhh.H', '....g..hh'],
  bloom: ['..pp.pp..', '.pqqpqqp.', '.pqyyyqp.', '..pyYyp..', '.pqyyyqp.', '.pqqpqqp.', '..pp.pp..', '....g.gg.', '....Ggg..'],
  drop: ['...A...', '...A...', '..AAV..', '.AXAVV.', 'AAXAVVV', 'AAAVVVC', 'AAVVVCC', '.VVVCC.', '..CCC..'],
  asks: ['..yyyyy..', '.yyYYYyy.', '.yY...Yy.', '......Yy.', '....yyYo.', '...yyYo..', '...yYo...', '.........', '...yYo...', '...oYo...'],
  say: ['yyyyyyyyyyy.', 'yYYYYYYYYYo.', 'yYmmYmmYmYo.', 'yYYYYYYYYYo.', 'yYmYmmmYYYo.', 'yYYYYYYYYYo.', 'ooYYYoooooo.', '..YYo.......', '..Yo........', '..o.........'],
  pen: ['......mmm', '.....mMmn', '....mMmn.', '...mMmn..', '..mMmn...', '..mmn....', '.Wnn.....', '.W.......', 'W........'],
  send: ['....y....', '...yyy...', '..yyYyy..', '.yy.Y.yy.', '.y..Y..y.', '....Y....', '....Y....', '....o....'],
  up: ['...Y...', '..YYY..', '.YYYYY.', 'ooooooo'],
  words: ['mmmm.....', 'm..mn....', 'mmmmn....', 'm..mnyyyy', 'nn.nny..y', '....ny..y', '.....yyyo', '.....y..o', '.....o..o'],
}
const drawn = new Map<string, Sprite>()
export function sign(name: string): Sprite {
  const known = drawn.get(name)
  if (known) return known
  const rows = SIGNS[name]
  const art = rows ? framed(fromRows(rows, KEY)) : glyph(name as GlyphName)
  drawn.set(name, art)
  return art
}
function framed(picture: Sprite): Sprite {
  const art = sprite(picture.width + 2, picture.height + 2)
  stamp(art, picture, 1, 1)
  outline(art, RAMPS.black[0], RAMPS.shingle[0])
  return art
}

const CUP: Record<string, Color> = { w: RAMPS.white[5], W: RAMPS.white[3], c: RAMPS.cream[5], C: RAMPS.cream[3], d: RAMPS.wood[2], D: RAMPS.wood[1], g: RAMPS.gold[3], G: RAMPS.gold[2], l: RAMPS.leaf[3], p: RAMPS.pink[4], q: RAMPS.pink[3], m: RAMPS.cream[5], k: RAMPS.orange[3], y: RAMPS.gold[4] }
const DISHES: Record<string, readonly string[]> = {
  coffee: ['.wwwwwwww....', 'wdddddddwWW..', 'wwwwwwwwW..W.', 'wwwwwwwwW..W.', 'wwwwwwwWWWW..', '.wwwwwwWW....', '..wwwwWW.....', 'cccccccccccC.', '.CCCCCCCCCC..'],
  tea: ['...l.........', '.wwwwwwww....', 'wgggggGGwWW..', 'wwwwwwwwW..W.', 'wwwwwwwwW..W.', 'wwwwwwwWWWW..', '.wwwwwwWW....', '..wwwwWW.....', 'cccccccccccC.', '.CCCCCCCCCC..'],
  chocolate: ['..pq.wW......', '.ppqqwwWd....', 'wddddddDwWW..', 'wwwwwwwwW..W.', 'wwwwwwwwW..W.', 'wwwwwwwWWWW..', '.wwwwwwWW....', '..wwwwWW.....', 'cccccccccccC.', '.CCCCCCCCCC..'],
  ice: ['...pp....', '..pppp...', '.pppppm..', '.pppmmmm.', '..kmmmm..', '..kykky..', '...kyk...', '...yky...', '....k....'],
}
/** What the café puts down in front of somebody. */
export const dish = (id: string): Sprite | null => id === 'bread' ? itemIcon('warm-loaf', 'food') : DISHES[id] ? framed(fromRows(DISHES[id], CUP)) : null

/** A drawing at whole pixels, as part of the page. */
export function picture(art: Sprite, scale = 2, className = ''): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = art.width; canvas.height = art.height
  canvas.className = `pixel-art ${className}`
  canvas.style.width = `${art.width * scale}px`; canvas.style.height = `${art.height * scale}px`
  canvas.setAttribute('aria-hidden', 'true')
  repaint(canvas, art)
  return canvas
}
export function repaint(canvas: HTMLCanvasElement, art: Sprite): void {
  const paint = canvas.getContext('2d')!
  paint.clearRect(0, 0, canvas.width, canvas.height)
  paint.drawImage(toCanvas(art), 0, 0)
}
