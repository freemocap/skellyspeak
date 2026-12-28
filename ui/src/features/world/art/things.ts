import { INDEXICAL_PROP_KINDS } from '../../../domain/world/town'
import { plant } from './flora'
import { boat, haystack, rock, well } from './furniture'
import { ACCENTS, RAMPS, color, type Color, type Ramp } from './palette'
import { disc, fromRows, line, outline, put, rect, shade, sprite, stamp, type Sprite } from './pixels'

export { INDEXICAL_PROP_KINDS }

/** Small world props standing beside wilderness travelers, sights, and village squares so
 * whatever somebody talks about can be seen on screen. */
export interface ThingSprite {
  frames: Sprite[]
  ax: number
  ay: number
  /** How many tiles wide the prop stands on. */
  wide: number
}

const KEY: Record<string, Color> = {
  s: RAMPS.stone[4], S: RAMPS.stone[3], d: RAMPS.stone[2], l: RAMPS.limestone[5], L: RAMPS.limestone[4], m: RAMPS.limestone[3],
  g: RAMPS.oak[4], G: RAMPS.oak[3], h: RAMPS.oak[2], b: RAMPS.wood[4], B: RAMPS.wood[3], n: RAMPS.wood[1],
  r: RAMPS.red[3], R: RAMPS.red[2], o: RAMPS.orange[4], O: RAMPS.orange[2], y: RAMPS.gold[4], Y: RAMPS.gold[3],
  w: ACCENTS.white, W: RAMPS.snow[2], c: RAMPS.black[1], C: RAMPS.black[3], i: RAMPS.water[5], I: RAMPS.water[4],
  u: RAMPS.cobalt[3], U: RAMPS.cobalt[1], t: RAMPS.teal[4], T: RAMPS.teal[3], p: RAMPS.pink[4], P: RAMPS.pink[3],
  v: RAMPS.violet[3], V: RAMPS.violet[2], f: color('ff8b3d'), F: color('ffd37a'), M: RAMPS.limestone[2], e: RAMPS.sand[4],
  a: RAMPS.charcoal[3], A: RAMPS.charcoal[2], k: RAMPS.clay[4], K: RAMPS.clay[2], z: RAMPS.olive[4], Z: RAMPS.olive[2], D: RAMPS.teak[2],
}

const drawn = (rows: readonly string[], wide = 1, foot = 1): ThingSprite => {
  const inner = fromRows(rows, KEY)
  const art = sprite(inner.width + 2, inner.height + 2)
  stamp(art, inner, 1, 1)
  outline(art, RAMPS.black[0], RAMPS.shingle[0])
  return { frames: [art], ax: art.width >> 1, ay: art.height - foot, wide }
}

const fromProp = (p: { art: Sprite; anchor: { x: number; y: number } }, wide = 1): ThingSprite =>
  ({ frames: [p.art], ax: p.anchor.x, ay: p.anchor.y, wide })

const over = (under: ThingSprite, top: Sprite, dx: number, dy: number): ThingSprite => {
  const u = under.frames[0]
  const left = Math.max(0, -dx)
  const up = Math.max(0, -dy)
  const art = sprite(Math.max(u.width + left, dx + left + top.width), Math.max(u.height + up, dy + up + top.height))
  stamp(art, u, left, up)
  stamp(art, top, dx + left, dy + up)
  return { frames: [art], ax: under.ax + left, ay: under.ay + up, wide: under.wide }
}

const KITE = ['.......r.......', '......rrR......', '.....rrrRR.....', '....rrryRRR....', '...rrrryRRRR...', '..yyyyyyYYYYY..', '....rrryRRR....', '.....rryRR.....', '......ryR......', '.......r.......', '.......w.......', '......oo.......', '.......w.......', '........w......', '.......tt......', '........w......']
const GOAT = ['............s.s..', '...........s.s...', '...........wwww..', '..........wwcwww.', '..........wwwwwwp', '.wwwwwwwwwwwwww..', 'wwwwwwwwwwwwWWs..', '.wwwwwwwwwwwWWs..', '.wwwwwwwwwwWW....', '.wW.wW..wW.wW....', '.wW.wW..wW.wW....', '.cc.cc..cc.cc....']
const CART = ['.....gGg..gGg.gGg..gGg............', '....gGGGggGGGgGGGggGGGg...........', '...gGgGgGGgGgGGgGgGGgGgG..........', '..bbbbbbbbbbbbbbbbbbbbbbbb........', '..bBBBBBBBBBBBBBBBBBBBBBBb........', '..bBnBnBnBnBnBnBnBnBnBnBBb........', '..bBBBBBBBBBBBBBBBBBBBBBBbbbbbbbbb', '..nnnnnnnnnnnnnnnnnnnnnnnn......bb', '.....nbbbn..............s.........', '....nb.n.bn............sss........', '...nb..n..bn..........ssSSs.......', '...nnnnbnnnn..........sSSSd.......', '...nb..n..bn.........ssSSSdd......', '....nb.n.bn..........sSSSddd......', '.....nbbbn...........SSSdddd......']
const MAILBAG = ['...nnnnnnn...', '..n.......n..', '.n.........n.', '.bbbbbbbbbbb.', 'bbbbbbbbbbbbB', 'bbbbbyybbbbBB', 'BBBBByyBBBBBB', 'bbwwwwwbbbbBB', 'bbwwrwwbbbBBB', '.bwwwwwbbBBB.', '..BBBBBBBBB..']
const BIRD = ['...tt....', '..ttct...', '..ttttoo.', '.tttTT...', 'ttTTTT...', '..TTT....', '...o.....']
const TELESCOPE = ['.................yy.', '...............aayyy', '.............aaaAAy.', '...........aaaAAA...', '.........aaaAAA.....', '.......aaaAAA.......', '......aaAAAb........', '....yyaAA.bb........', '....yyA..b.bb.......', '........b..b.b......', '.......b...b..b.....', '......b....b...b....', '.....b.....b....b...', '....b......b.....b..']
const POT = (n: number) => [['......W....W......W.....', '.......W....W....W......', '......W....W......W.....'], ['.......W....W....W......', '......W....W......W.....', '.......W....W....W......']][n].concat(['..aaaaaaaaaaaaaaaaaaaa..', '.aoooOoooooooOoooooOoaA.', '.aaaaaaaaaaaaaaaaaaaaAA.', 'aa.aaaaaaaaaaaaaaaaAA.aa', 'a..aaaaaaaaaaaaaaaAAA..a', '...aaaaaaaaaaaaaaaAAA...', '...aaaaaaaaaaaaaaAAAA...', '....aaaaaaaaaaaaAAAA....', '.....aaaaaaaaaAAAAA.....', ...(n ? ['....f...fFf...fFf...f...', '...fFf.fFFFf.fFFFf.fFf..'] : ['...f...fFf...f..fFf..f..', '..fFf.fFFf.fFFf.fFFffFf.']), '..nbbbbnnbbbbbbnnbbbbn..', '...nnnnnnnnnnnnnnnnnn...'])
const UMBRELLA = ['...........c............', '........rrrwwRRR........', '.....rrrrrwwwwRRRRR.....', '...rrrrrrrwwwwwRRRRRR...', '..rrrrrrrwwwwwwwRRRRRR..', '.rrrrrrrrwwwwwwwRRRRRRR.', '.r...rr...wccww...RR..R.', '...........cc...........', '...........cc...........', '...........cc...........', '...........cc...........', '...........cc...........', '...........cc...........', '...........cc...........', '...........cc...........', '...........cc...........', '...........cc...........', '...........cc...........']
const HIVE = ['.....yyyy.....', '...yyyyyYYY...', '..OOOOOOOOOO..', '..yyyyyyYYYY..', '.yyyyyyyyYYYY.', '.OOOOOOOOOOOO.', '.yyyyyyyyYYYY.', 'yyyyyyyyyyYYYY', 'OOOOOccccOOOOO', 'yyyyyccccyYYYY', 'yyyyyyyyyyYYYY', '.bbbbbbbbbbbb.', '..n........n..', '..n........n..']
const DRUM = ['..wwwwwwwwww..', '.wwwwwwwwwwww.', '.WwwwwwwwwwWW.', '.rWWWWWWWWWWR.', '.ryrrryrrryRR.', '.rryryrryryRR.', '.rrryrrrryrRR.', '.rryryrryryRR.', '.ryrrryrrryRR.', '.yyyyyyyyyyyy.', '..nnnnnnnnnn..']
const SNOWMAN = ['.......wwww.......', '......wwwwwW......', '.....wwcwcwwW.....', '.....wwwooowW.....', '.....wwwwwwwW.....', '......wwwwwW......', '.....rrrrrrrR.....', '......wwwwrR......', '....wwwwwwrRwW....', '...wwwwcwwwwwwW...', 'n..wwwwwwwwwwwW..n', '.nnwwwwcwwwwwwWnn.', '...wwwwwwwwwwwW...', '...wwwwcwwwwwWW...', '....wwwwwwwwWW....', '...wwwwwwwwwwWW...', '..wwwwwwwwwwwwWW..', '..wwwwwwwwwwwwWW..', '..wwwwwwwwwwwWWW..', '...wwwwwwwwwWWW...']
const ICEHOLE = ['......................bb', '...................bbb..', '................bbb.....', '.............bbb........', '............bw..........', '.............w..........', '.....iiiiiiiiwiiii......', '...iiUUUUUUUUwUUUUii....', '..iUUUUUUUUUUwUUUUUUi...', '..iUUUUuUUUUUUUuUUUUi...', '...iiUUUUUUUUUUUUUii....', '.....iiiiiiiiiiiii......']
const BOTTLE = ['.....tttttttt.....', '...ttTwwwwwTTt....', '..ttTwWWwWwTTtttt.', '..tTTwwwwwwTTttttb', '..tTTwWwWWwTTttttb', '..ttTwwwwwwTTttt..', '...ttTTTTTTTt.....', '.....tttttttt.....']
const MAP = ['....wwwwwwwwwwwwwwww....', '..wwwggwwwwiiwwwwwwwww..', '.wwwgggGwwiiIwwrwwwwwwW.', '.wwwwggwwcciiwwwwggwwWW.', '..WWWWWWWccWWWWWWWWWWW..', '...b.nb...........b.nb..', '...b.n............b.n...', '...b.n............b.n...', '...b..............b.....']
const SUITCASE = ['.......nnnn.......', '......n....n......', '.bbbbbbbbbbbbbbbb.', 'bbbbbbbbbbbbbbbbbB', 'byybbbbbbbbbbbyybB', 'bbbbbbrrrbbbbbbbBB', 'bbbbbbrrrbbbttbbBB', 'bbbbbbbbbbbbttbbBB', 'bBBBBBBBBBBBBBBBBB', '.BBBBBBBBBBBBBBBB.']
const HORN = ['..........................bbb.', '.......................bbbbccb', '....................bbbbBbbcccb', '.................bbbBB..BBbccb', '..............bbbBB......BBbb.', '...........bbbBB..............', '........bbbBB.....n...........', '.....bbbBB.......n.n..........', '..bbbBB..........n.n..........', 'nnBB............n...n.........']
const CRAB = (a: string, b: string) => [`${a}.......${a}`, `${a}${a}.....${a}${a}`, `..${a}c${a}c${a}..`, `.${a}${a}${a}${a}${a}${a}${a}.`, `${a}.${b}${b}${b}${b}${b}.${a}`, `.${b}.${b}.${b}.${b}.`]
const DOUGH = ['.......lllllll..........', '.....lllllllllLL........', '....lllllllllllLLL......', '..lllllllllllllllLL.....', '.llllllllllllllllLLL....', '.lllllllllllllllLLLLL...', '.llllllllllllllLLLLLm...', 'uuuuuuuuuuuuuuuuuuuuuu..', '.uwuuwuuwuuwuuwuuwuuU...', '.uuuuuuuuuuuuuuuuuuUU...', '..uuuuuuuuuuuuuuuuUU....', '...UUUUUUUUUUUUUUUU.....']
const RAFT = ['...b..............................', '...b..............................', '...b..............................', '...b..............................', '...b..............................', '..bbbbbbbbbbbbbbbbbbbbbbbbbbbbbb..', '.bBBBBnBBBBBBnBBBBBBnBBBBBBnBBBBb.', 'bbbbbbnbbbbbbnbbbbbbnbbbbbbnbbbbbb', 'bBBBBBnBBBBBBnBBBBBBnBBBBBBnBBBBBb', '.nnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnn.']
const FLAGPOST = ['..bb..............', '..bBrrrrrRRR......', '..bBrrrrrrRRRR....', '..bBrrrrrrrrRR....', '..bBrrrrrrRR......', '..bBrrrrR.........', '..bB..............', '..bB..............', '..bB..............', '..bB..............', '..bB..............', '..bB..............', '..bB..............', '..bB..............', '..bB..............', '.sSSs.............', 'sSSSSs............']

const SHOWN: Record<string, [string[], number?]> = {
  // What people at something to see work with, or talk about.
  booth: [['.rrwwrrwwrrwwrrww.', '.rrwwrrwwrrwwrrww.', '.rRwWrRwWrRwWrRwW.', '..b............b..', '..b..yyyyyyyy..b..', '..b..ycyccycy..b..', '..b..yyyyyyyy..b..', '..b............b..', '.bbbbbbbbbbbbbbbb.', '.BBBBBBBBBBBBBBBB.', '.BnBBnBBnBBnBBnBB.', '.BBBBBBBBBBBBBBBB.', '.BnBBnBBnBBnBBnBB.', '.nnnnnnnnnnnnnnnn.'], 2],
  sign: [['.bbbbbbbbbbbb.', '.bwwwwwwwwwwb.', '.bwccwcccwwwb.', '.bwwwwwwwwwwb.', '.bwcccwccwwwb.', '.bwwwwwwwwwwb.', '.bwccwwcccwwb.', '.bwwwwwwwwwwb.', '.bbbbbbbbbbbb.', '.....nn.......', '.....nn.......', '.....nn.......', '....nnnn......']],
  camera: [['....aaaa......', '..aaaaaaaa....', '..aAAiiAAa....', '..aAiuuiAa....', '..aAiuuiAa....', '..aAAiiAAa....', '..aaaaaaaa....', '.....nn.......', '....n.nn......', '...n..n.n.....', '..n...n..n....', '.n....n...n...', 'n.....n....n..']],
  picnic: [['........rr............', '...lll..rRr..yyyy.....', '..lLLLl..R..yyYyyy....', '..LOLOL.gg..yYyyyY....', '.rwrwrwrwrwrwrwrwrwr..', 'rwrwrwrwrwrwrwrwrwrwr.', '.rwrwrwrwrwrwrwrwrwrwr', '..rwrwrwrwrwrwrwrwrwr.'], 2],
  busstop: [['..................uuuu.', '.................uwwwwu', '.................uwuuwu', '.................uwwwwu', '..................uuuu.', '...................ss..', '.rr................ss..', '.rRr...............ss..', '.bbbbbbbbbbbbbb....ss..', '.BBBBBBBBBBBBBB....ss..', '..n..........n.....ss..', '..n..........n....ssss.'], 2],
  lantern: [['.....a.....', '....aaa....', '...aaaaa...', '..aFFFFFa..', '..aFyyyFa..', '..aFyfyFa..', '..aFyyyFa..', '..aFFFFFa..', '...aaaaa...', '....nn.....', '....nn.....', '....nn.....', '....nn.....', '...nnnn....']],
  weatherbox: [['...wwwwwwww...', '..wwwwwwwwww..', '..wsssssssSw..', '..wwwwwwwwww..', '..wsssssssSw..', '..wwwwwwwwww..', '..wsssssssSw..', '..wwwwwwwwww..', '...n......n...', '...n......n...', '..nn......nn..', '..n........n..']],
  mailbox: [['...rrrrrr.....', '..rrrrrrrr....', '..rRRRRRRr....', '..rrccccrr....', '..rrrrrrrr.y..', '..rwwwwwwryy..', '..rrrrrrrr.y..', '..RRRRRRRR....', '.....ss.......', '.....ss.......', '.....ss.......', '....ssss......']],
  oldcup: [['..oooooo....', '..oOOOOoo...', '..oyoyoo.o..', '..ooooooo...', '..oOyOyo....', '...oooo.....', '....oo......', '..llllllll..', '.lLLLLLLLLm.', '.LLLLLLLLLm.', '.mmmmmmmmmm.']],
  towels: [['..bb........', '..bB........', '..bBwwwww...', '..bBWWWWW...', '..bBuuuuu...', '..bBwwwww...', '..bBWWWWW...', '..bbbbbbbb..', '..BBBBBBBB..', '..b..b...b..', '..b..b...b..', '..n..n......']],
  crate: [['...rr.yy.rr.yy...', '..rRrryYyrRryYy..', '..rrr.yYyrrr.yy..', '.bbbbbbbbbbbbbbb.', '.BnBBBnBBBnBBBnB.', '.bbbbbbbbbbbbbbb.', '.BnBBBnBBBnBBBnB.', '.bbbbbbbbbbbbbbb.', '.nnnnnnnnnnnnnnn.']],
  rod: [['.............b..', '............bw..', '...........b.w..', '..........b..w..', '.........b...w..', '........b....w..', '..tt...b.....r..', '.tttT.b.........', '.atTab..........', '.awwwwa.........', '.auuuUa.........', '.auuuUa.........', '..aaaa..........']],
  landing: [['.....n..n...........', '.....nnnn...........', '....rrrrrr..........', '....rRRRRr..........', 'bbbbbbbbbbbbbbbbbbbb', 'bnbbnbbnbbnbbnbbnbbn', 'bbbbbbbbbbbbbbbbbbbb', 'BBBBBBBBBBBBBBBBBBBB', '.nn...nn...nn...nn..', '.nn...nn...nn...nn..', '.nn...nn...nn...nn..'], 2],
  // What a town is known for.
  stone: [['...lllllllll...', '..lLLLLLLLLLm..', '.lLcLccLcLLLLm.', '.lLLcLLLcLcLLm.', '.lLLLLLLLLLLLm.', '.lLccLcLLcLcLm.', '.lLLLcLcLLLcLm.', '.lLLLLLLLLLLLm.', '.lLcLcLLLLLLLm.', '.lLLcLLLLLLLLm.', '.lLLLLLLLLLLLm.', 'mmmmmmmmmmmmmmm']],
  vat: [['..bbbbbbbbbbbb........', '.biiuuuuuuuuuib..u.u..', '.bbuuuuuuuuuubb..ucu..', '.BbbbbbbbbbbbbB..uuu..', '.BnBBnBBnBBnBBB.uuuu.u', '.BBBBBBBBBBBBBB.uuuuuu', '.BnBBnBBnBBnBBB.uuuuu.', '.BBBBBBBBBBBBB..U.U.U.', '..nnnnnnnnnnnn........'], 2],
  sack: [['....n..n........', '....bbbb........', '...bLLLLb.......', '..bLLLLLLb......', '..bLLLLLLb.bB...', '.bLLLLLLLLbBBBb.', '.bLLLLLLLLb.bBBb', '.bLLLLLLLLbBb.Bb', '..bbbbbbbb.BBBb.'], 2],
  loom: [['nnnnnnnnnnnnnnnnnn', '.n.rrrrrrrrrrrr.n.', '.n.rrwrrrwrrrwr.n.', '.n.rwwrrwwrrwwr.n.', '.n.rrrrrrrrrrrr.n.', '.n.rrrwrrrwrrrr.n.', '.n.rrwwrrwwrrrr.n.', '.n.rrrrrrrrrrrr.n.', '.n.wwwwwwwwwwww.n.', '.n.w.w.w.w.w.w..n.', 'nnnnnnnnnnnnnnnnnn', '.n..............n.', '.n..............n.'], 2],
  catfish: [['..o.o..............', '..ooo..............', '.ocooo.....t.ttt...', '..ooooo...tttttcT..', '..oOoooO..tttttTT..', '..ooOoooo..t.TTT...', '..ooooOo.o.........', '..O.O.OO.o.........'], 2],
  amber: [['.....yyyyy.....', '...yyYooooyy...', '..yYooooooooy..', '..yooocccoooy..', '..yoccccccooy..', '..yooocccoooy..', '...yyooooyyy...', '.....yyyyy.....', '.bbbbbbbbbbbbb.', '..n.........n..', '..n.........n..', '..n.........n..']],
  net: [['n................n', 'nwwwwwwwwwwwwwwwwn', 'n.w.w.w.w.w.w.w..n', 'nw.w.w.w.w.w.w.w.n', 'n.w.w.w.w.w.w.w..n', 'nw.w.w.w.w.w.w.w.n', 'n.w.w.w.w.w.w.w..n', 'nw.w.w.w.w.w.w.w.n', 'n..w.w.w.w.w.w...n', 'n...o...o...o....n', 'n................n'], 2],
  easel: [['.......n.......', '..nnnnnnnnnnn..', '..niiiiiiiiin..', '..nIIIIIIIIIn..', '..nuuuuuuuuun..', '..nUUUUUUUUUn..', '..ntttttttttn..', '..nTTTTTTTTTn..', '..nwwwwwwwwwn..', '..nnnnnnnnnnn..', '....n..n..n....', '...n...n...n...', '..n....n....n..']],
  parrot: [['...rr..........', '..rrrr.........', '..rcroo........', '..rrrr.........', '..grrr.........', '..gGyr.........', '...gGy.........', '....gG.........', 'nnnnnnnnn......', '...nn..........', '...nn..........', '...nn......bb..', '...nn......bb..', '...nn......bb..', '...nn......bbbb', '..nnnn.....BBBB']],
  bucket: [['........bb..', '.......bb...', '.....wbb....', '....ww......', '..aaaaaaaa..', '.awwwwwwwwa.', '.aaaaaaaaaa.', '.auuuuuuuUa.', '.auuuuuuuUa.', '.auuuuuuuUa.', '..aaaaaaaa..']],
  cups: [['.....C..............', '....CCC...C...C.....', '...cCCCc.cCCcCCc....', '..ccCCCcCcCCccCCc...', '...cCCCc.cccc.cc....', '.bbbbbbbbbbbbbbbbbb.', '.BBBBBBBBBBBBBBBBBB.', '..n..............n..', '..n..............n..', '..n..............n..'], 2],
  plate: [['....uuuuuu....', '..uuwwwwwwuu..', '..uwwuuuuwwu..', '.uwwuwwwwuwwu.', '.uwuwwuuwwuwu.', '.uwuwwuuwwuwu.', '.uwwuwwwwuwwu.', '..uwwuuuuwwu..', '..uuwwwwwwuu..', '....uuuuuu....', '....n....n....', '...n......n...']],
  rocker: [['..b...........', '..bb..........', '..bBb.........', '...bBb........', '...bBb........', '...bBbbbbbb...', '...bbbbbbbb...', '...b......b...', '...b......b...', 'n..b......b..n', '.nnnnnnnnnnnn.']],
  guitar: [['.......n....', '......nn....', '......n.....', '.....nn.....', '....obbo....', '...obbbbo...', '...obnnbo...', '....obbo....', '...obbbbo...', '..obbbbbbo..', '..obbnnbbo..', '...oobboo...']],
  flamingo: [['....pp......', '...pcpc.....', '...ppp......', '.....p......', '.....pp.....', '....pp......', '..ppppppp...', '.ppppppPPp..', '..pPPPPPP...', '....PPP.....', '.....v......', '.....v......', '.....v......', '....vv......']],
  gull: [['...www........', '..wcwwo.......', '..wwww........', '..wwwwwwWW....', '...wwwwWWWWc..', '....wwwWWW....', '.....o.o......', '...LLLLLLLL...', '...rgrgrgrg...', '...LLLLLLLL...']],
  mic: [['....sss....', '...sSSSs...', '...SsSsS...', '...sSSSs...', '...SsSsS...', '....sss....', '.....c.....', '.....c.....', '.....c.....', '.....c.....', '.....c.....', '...ccccc...']],
  board: [['...............rrr', '.............rrrrr', '...........rrryyr.', '.........rrryyrr..', '.......rrryyrr....', '.....rrryyrr......', '...rrryyrr....bb..', '..rryyrr......bb..', '..rrrr........bbbb']],
  clock: [['....bbbbbb....', '..bbwwwwwwbb..', '..bwwwcwwwwb..', '.bwwwwcwwwwwb.', '.bwwwwccccwwb.', '.bwwwwwwwwwwb.', '..bwwwwwwwwb..', '..bbwwwwwwbb..', '...bbbbbbbb...', '...bBnnnnBb...', '...bBnyynBb...', '...bBnyynBb...', '...bBnnnnBb...', '..bbbbbbbbbb..']],
  eggs: [['...eeeeeeeeeeeee.........', '.eeMMMMMMMMMMMMMee.GGG...', 'eeMnnlLnnlLnnlLnMeGgGgGg.', 'eMnlLllLllLllLlLnMGGgGGgc', 'eMnlLllLllLllLlLnMeg..g..', 'eeMnlLnlLnlLnlLnMee......', '.eeeMMMMMMMMMMMeee.......', '....eeeeeeeeeeee.........'], 2],
  bread: [['....lll...lll...lll.....', '...lLLLl.lLLLl.lLLLl....', '...LOLOL.LOLOL.LOLOL.nn.', '....LLL...LLL...LLL.nBBn', '.bbbbbbbbbbbbbbbbbbbbwwb', '.BBBBBBBBBBBBBBBBBBBBBBB', '..n..................n..', '..n..................n..', '..n..................n..'], 2],
  pier: [['.................................bb..', '...............................wbb...', '...............................ww....', 'uuuuuuuuuuuuuuuuuuBBBBBBBBBBBB.aaaaaa.', 'uUuuUuuUuuUuuUuuUuBnBBnBBnBBnBawwwwwwa', 'uuuuuuuuuuuuuuuuuuBBBBBBBBBBBBaaaaaaaa', 'UUUUUUUUUUUUUUUUUUnnnnnnnnnnnnauuuuuUa', '.nn...nn...nn...nn...nn...nn..auuuuuUa', '.nn...nn...nn...nn...nn...nn...aaaaaa.', '.nn...nn...nn...nn...nn...nn..........'], 2],
  trunk: [['.bbbbbbbbbbbbbbbbbbbbbbbbb..', 'bBBnBBBBBBnBBBBBBBnBBBBblLl.', 'BBBBBBnBBBBBBBnBBBBBBBblLMLl', 'BBnBBBBBBBnBBBBBBnBBBBbLMnML', 'BBBBBBBnBBBBBBnBBBBBBBblLMLl', 'nBBnBBBBBBnBBBBBBBnBBBnlLLl.', '.nnnnnnnnnnnnnnnnnnnnnnnnn..'], 2],
  oxcart: [['.rrrrrrrrrrrrrrrrrrr..........l.....l...', '.ryurywryurywryuryur..........ll...ll...', '.rwyuryuwyuryuwyuryr...........LLLLLL...', '.rrrrrrrrrrrrrrrrrrrnnnnnnnnnnnLLcLLcL..', '.....uyyyyu..........LLLLLLLLLLLLLLLLLp.', '...uyrrrrrryu.......LLLLLLLLLLLLLLLLpp..', '..uyrrwwwwrryu......LLLLLLLLLLLLLm......', '..yrrwouuowrry......LLLLLLLLLLLLLm...rr.', '..yrrwuyyuwrry......LLLLLLLLLLLLmm..awwa', '..yrrwouuowrry......LLm.LLm..LLm.LL.arra', '..uyrrwwwwrryu......LL..LL...LL..LL.arra', '...uyrrrrrryu.......LL..LL...LL..LL.aaaa', '.....uyyyyu.........nn..nn...nn..nn.....'], 3],
  hats: [['.......yyyy..........', '......yyyyyy...uuu...', '...rrryyyyyyyyuuuuu..', '..rrrrrccccc.uuuuuuU.', '..rrrrr...bbb..wwww..', 'rrrrrrrrrbbbbbwwwwwwW', '....tttt.bbbbb.oooo..', '..ttttttttnnnnoooooo.', 'ttttttttttttooooooooo'], 2],
  clocks: [['.bbbbb...yyyyy....rrrr..', 'bwwcwwb.ywwwcwy..rwcwwr.', 'bwwcwwb.ywwcwwy..rwwcwr.', 'bwwwcwb.ywwcwwy..rwwwwr.', 'bwwwwwb.ywwwwwy...rrrr..', '.bbbbb...yyyyy....r..r..', 'nnnnnnnnnnnnnnnnnnnnnnnn', '...uuuu....ttttt...ooo..', '..uwwcwu..twwcwwt.owcwo.', '..uwcwwu..twcwwwt.owwco.', '..uwwwwu..twwwwwt.owwwo.', '...uuuu....ttttt...ooo..', 'nnnnnnnnnnnnnnnnnnnnnnnn', '.n....................n.', '.n....................n.'], 2],
  sprouts: [['..gG.....g......Gg.', '...Gg...gG.....gG..', '...G.....G......G..', '...G.....G......G..', '.nnnnnnnnnnnnnnnnn.', 'nBnBBnBBnBBnBBnBBnn', '.nnnnnnnnnnnnnnnnn.'], 2],
  snail: [['..................ggg...', '....bbb..........gGgGg..', '...bBnBb........gGgggGg.', '...bnbBb..l.l...ggGgGgg.', '...bBbBb.lll....gGgGgGg.', '..lllllllll......ggGgg..', '.llllllllll.....nnnnnnn.'], 2],
  pumpkin: [['...........GG...............', '..........GGg...............', '.....oooooGOooooooo.........', '...ooooOooooOooooOooo.......', '..ooooOoooooOoooooOoooO.....', '.ooooOooooooOooooooOoooO.b.b', '.oooOoooooooOoooooooOooOObBb', 'ooooOoooooooOoooooooOooOObBb', 'ooooOoooooooOoooooooOooObbbb', 'ooooOoooooooOoooooooOoOObBBb', '.oooOoooooooOoooooooOoOOb.Bb', '.ooooOooooooOooooooOooO.bbbb', '..ooooOoooooOoooooOoOO..bBBb', '....oOOOooOOOOOooOOO....b..b'], 2],
  goose: [['...www.....', '..wcwoo....', '...ww......', '...ww......', '...ww......', '..wwwwwww..', '.wwwwwwwwW.', '.wwwwwwWWWw', '..wwwwWWW..', '....o.o....', '...oo.oo...']],
  drink: [['.....r.......', '....rr.......', '...wggggw....', '...wgGGgw....', '...wgGGgw....', '....wggw.....', '.....ww......', '....wwww.....', '.bbbbbbbbbbb.', '..n.......n..', '..n.......n..', '..n.......n..']],
  egg: [['....lll....', '...lllll...', '...lllLl...', '..blLLLbb..', '.bBbBbBbBb.', '.bbBbBbBbb.', '..bBbBbBb..', '...bbbbb...']],
  book: [['..wwwwwwwcwwwwwww..', '..wcccccwcwccccww..', '..wwwwwwwcwwwwwww..', '..wccccwwcwcccccw..', '..wwwwwwwcwwwwwww..', '..wcccwwwcwccwwww..', '..WWWWWWWcWWWWWWW..', '.bbbbbbbbbbbbbbbbb.', '....n.........n....', '....n.........n....', '....n.........n....'], 2],
  chair: [['..bb........', '..bB........', '..bB........', '..bB........', '..bbbbbbbb..', '..BBBBBBBB..', '..b..b...b..', '..b..b...b..', '..b..b......', '..n..n......']],
  // Grounded outdoor indexical props tied to real-world place dossiers.
  kiln_pottery: [['......WW..............', '.....WW...............', '....kkkk..............', '...kKKKKk.............', '..kKkkkkKk............', '.kKkKKKKkKk...........', '.kKkkcckkKk...........', 'kKkkcFFckkKk....kk....', 'kKkkcfFckkKk...kKKk...', 'kKkkcffckkKk...kKKk...', 'kKKKcffccKKk..kKkkKk..', 'KKKKcfffcKKK..kKKKKk..', 'sssssSSsssss..kKKKKk..', 'sSSSSSSSSSSs...KKKK...'], 2],
  dye_vat: [['.............bbbbbbbbb', '.............b.uu.rr.b', '..ssssssss...b.uu.rr.b', '.sSiiuuuuSs..b.uU.rR.b', '.sSuuuuuuSs..b.uU.rR.b', '.sSssssssSs..b.uU.rR.b', '.sSSdSSdSSs..b.UU.RR.b', '.sSSSSSSSSs..b.......b', '.sSSdSSdSSs..n.......n', '.sSSSSSSSSs..n.......n', '..dddddddd...n.......n'], 2],
  spice_stall: [['.rrryyrrryyrrryyrrr.', '.rrryyrrryyrrryyrrr.', '.rRrYYrRrYYrRrYYrRr.', '..b..............b..', '..b..............b..', '..b..yy..rr..gg..b..', '..b.yYYyrRRrgGGg.b..', '..b.kkkk.kkkk.kk.b..', '.bbbbbbbbbbbbbbbbbb.', '.bBBBBBBBBBBBBBBBBb.', '.bBnBBnBBnBBnBBnBBb.', '.bBBBBBBBBBBBBBBBBb.', '.bBnBBnBBnBBnBBnBBb.', '.nnnnnnnnnnnnnnnnnn.'], 2],
  fish_rack: [['.bbbbbbbbbbbbbbbbbb.', '.bBBBBBBBBBBBBBBBBb.', '..n..w...w...w...n..', '..n.sSs.tTt.sSs..n..', '..n.sSSstTTtsSSs.n..', '..n.sSdstTdstSds.n..', '..n..sd..Td..sd..n..', '..n..ss..tt..ss..n..', '..n..............n..', '..n..............n..', '.nn..............nn.', '.n................n.'], 2],
  olive_press: [['....bbbbbbbbbb......', '....bBBBnnBBBb......', '....b...bb...b......', '....b...nn...b......', '....b.llllll.b......', '....b.lLLLLl.b..kk..', '...ll.lLmmLl.llkKKk.', '..lLLllllllllLLkKKk.', '..lLLLLLLLLLLLLmkk..', '..lLLmLLmmLLmLLmzz..', '..mmmmmmmmmmmmmmZZ..', '...MMMMMMMMMMMM.kk..'], 2],
  vine_trellis: [['..ggGgggGgggGgggGg..', '.gGGgGgGGgGgGGgGgGg.', '.bbbbbbbbbbbbbbbbbb.', '.bBgGvvGgbBgGvvGgBb.', '..n.gvVvg..n.gvVvg..', '..n..vVv...n..vVv...', '..n..gGg...n..gGg...', '..n.gGgg...n.ggGg...', '..n.gvvg...n.gvvg...', '..n..vV....n..vV....', '..n........n........', '..n........n........', '.nn........nn.......'], 2],
  coffee_rack: [['.bbbbbbbbbbbbbbbbbb.', '.bKkDrKkDrKkDrKkDrb.', '.bDrKkDrKkDrKkDrKkb.', '.bKkDrKkDrKkDrKkDrb.', '.bDrKkDrKkDrKkDrKkb.', '.BBBBBBBBBBBBBBBBBB.', '.nnnnnnnnnnnnnnnnnn.', '..n......n.......n..', '..n......n.......n..', '..n......n.......n..'], 2],
  stone_plaque: [['...llllllll...', '..lLLLLLLLLm..', '.lLLccccccLLm.', '.lLLLLLLLLLLm.', '.lLcccLccccLm.', '.lLLLLLLLLLLm.', '.lLccccLcccLm.', '.lLLLLLLLLLLm.', '.lLcccLccLLLm.', '.mmmmmmmmmmmm.', '..ssssssssss..', '.sSSSSSSSSSSs.', 'sSSSSSSSSSSSSs', 'dddddddddddddd']],
  aqueduct_arch: [['siiiiiiiiiiiiiiiiiiiis', 'sIIIIIIIIIIIIIIIIIIIIs', 'llllllllllllllllllllll', 'lLLLLLLLLLLLLLLLLLLLLm', 'lLLmLLmLLmLLmLLmLLmLLm', 'lLLLLmmmmLLLLmmmmLLLLm', 'lLLLm....mLLm....mLLLm', 'lLLm......mm......mLLm', 'lLLm......mm......mLLm', 'lLLm......mm......mLLm', 'lLLm......mm......mLLm', 'lLLm......mm......mLLm', 'lLLm......mm......mLLm', 'mmmm......mm......mmmm', 'ssss......ss......ssss'], 2],
  ferry_sign: [['....bb........', '..bbBBbbbbbb..', '.buuuuuuuuuub.', '.buwwuwwuwuub.', '.buiiiiiiuiub.', '.buuUUUUuuuub.', '..bbbbbbbbbb..', '....bB........', '....bB........', '....bB...ss...', '....bB..sSSs..', '....bB..sSSs..', '....bB..sSSs..', '...ssss.dddd..']],
  milestone: [['...llllll...', '..lLLLLLLm..', '.lLLLLLLLLm.', '.lLLcLLcLLm.', '.lLLcLLcLLm.', '.lLLLLLLLLm.', '.lLccccccLm.', '.lLLLLLLLLm.', '.lLLmLLmLLm.', '.lLLLLLLLLm.', 'gmmmmmmmmmmg', 'gGssssssssGg', '.dddddddddd.']],
  music_stage: [['.a..................a.', 'aFa.rr..yy..tt..rr.aFa', '.a...rR..yY..tT..rR.a.', '.b..................b.', '.b.....n......ww....b.', '.b....obbo...wwww...b.', '.b...obnnbo..ryyr...b.', '.b....obbo...ryyr...b.', '.b...obbbbo..yyyy...b.', '.bbbbbbbbbbbbbbbbbbbb.', 'bBBBBBBBBBBBBBBBBBBBBb', 'bBnBBnBBnBBnBBnBBnBBnb', 'nnnnnnnnnnnnnnnnnnnnnn', '.nn.......nn.......nn.'], 2],
}

const ORCHID = ['..p.p..', '.pPpPp.', '..pyp..', '.pPpPp.', '..p.p..', '...G...', '..gG...']

function ladder(): ThingSprite {
  const art = sprite(18, 50)
  for (const x of [4, 12]) for (let y = 2; y < 48; y += 1) { put(art, x, y, RAMPS.wood[4]); put(art, x + 1, y, RAMPS.wood[2]) }
  for (let y = 7; y < 46; y += 6) { rect(art, 5, y, 8, 1, RAMPS.wood[5]); rect(art, 5, y + 1, 8, 1, RAMPS.wood[3]) }
  outline(art, RAMPS.black[0], RAMPS.shingle[0])
  return { frames: [art], ax: 9, ay: 48, wide: 1 }
}

function door(): ThingSprite {
  const art = sprite(26, 42)
  rect(art, 2, 2, 22, 38, RAMPS.limestone[3]); rect(art, 2, 2, 22, 2, RAMPS.limestone[5]); rect(art, 2, 2, 2, 38, RAMPS.limestone[4]); rect(art, 5, 6, 16, 33, RAMPS.teal[3])
  for (const [x, y, w, h] of [[7, 9, 5, 11], [14, 9, 5, 11], [7, 23, 5, 13], [14, 23, 5, 13]]) {
    rect(art, x, y, w, h, RAMPS.teal[2]); rect(art, x, y, w, 1, RAMPS.teal[1]); rect(art, x + w - 1, y, 1, h, RAMPS.teal[4])
  }
  disc(art, 18, 22, 1.2, 1.2, RAMPS.gold[4]); rect(art, 1, 38, 24, 3, RAMPS.stone[3]); rect(art, 1, 38, 24, 1, RAMPS.stone[5])
  outline(art, RAMPS.black[0], RAMPS.shingle[0])
  return { frames: [art], ax: 13, ay: 40, wide: 1 }
}

function hammock(): ThingSprite {
  const art = sprite(58, 34)
  for (const x of [3, 52]) for (let y = 3; y < 32; y += 1) for (let k = 0; k < 3; k += 1) put(art, x + k, y, shade(RAMPS.wood, 0.8 - k * 0.25))
  for (let x = 6; x < 53; x += 1) {
    const t = (x - 6) / 46
    const sag = Math.sin(t * Math.PI) * 11
    const body = Math.sin(t * Math.PI) ** 0.7 * 9
    for (let y = 0; y < body; y += 1) {
      const rampKey = Math.floor(x / 4) % 3 === 0 ? 'gold' : Math.floor(x / 4) % 3 === 1 ? 'red' : 'teal'
      put(art, x, Math.round(8 + sag + y), RAMPS[rampKey][y < 2 ? 4 : y > body - 3 ? 2 : 3])
    }
    if (body < 2) put(art, x, Math.round(8 + sag), RAMPS.cream[4])
  }
  outline(art, RAMPS.black[0], RAMPS.shingle[0])
  return { frames: [art], ax: 29, ay: 32, wide: 3 }
}

function drydock(paint: Ramp = RAMPS.red): ThingSprite {
  const b = boat(paint, false)
  const art = sprite(b.art.width, b.art.height + 6)
  for (const x of [16, 46]) {
    line(art, x - 5, 62, x, 54, RAMPS.wood[2])
    line(art, x - 4, 62, x + 1, 54, RAMPS.wood[4])
    line(art, x + 5, 62, x, 54, RAMPS.wood[2])
  }
  stamp(art, b.art, 0, -4)
  outline(art, RAMPS.black[0], RAMPS.black[0])
  return { frames: [art], ax: b.anchor.x, ay: 62, wide: 3 }
}

const MADE: Record<string, (seed: number) => ThingSprite> = {
  flag: () => drawn(FLAGPOST),
  kite: seed => {
    const t = plant('oak', seed, 1.1)
    return over({ frames: [t], ax: t.width >> 1, ay: t.height - 2, wide: 1 }, drawn(KITE).frames[0], (t.width >> 1) - 2, 2)
  },
  goat: seed => {
    const r = rock(seed % 7, RAMPS.stone).art
    const big = sprite(r.width * 2, r.height * 2)
    for (let y = 0; y < big.height; y += 1) for (let x = 0; x < big.width; x += 1) put(big, x, y, r.data[(y >> 1) * r.width + (x >> 1)])
    return over({ frames: [big], ax: big.width >> 1, ay: big.height - 5, wide: 2 }, drawn(GOAT).frames[0], (big.width >> 1) - 9, -5)
  },
  cart: () => drawn(CART, 2),
  herd: () => drawn(GOAT),
  mailbag: () => drawn(MAILBAG),
  ladder: () => over(ladder(), drawn(BIRD).frames[0], 5, -6),
  telescope: () => drawn(TELESCOPE),
  drydock: () => drydock(),
  umbrella: () => drawn(UMBRELLA),
  hive: () => {
    const bees = (n: number): Sprite => {
      const art = drawn(HIVE).frames[0]
      const out = sprite(art.width + 14, art.height + 8)
      stamp(out, art, 7, 8)
      for (const [x, y] of n ? [[2, 9], [12, 2], [25, 6], [22, 17]] : [[3, 6], [16, 1], [23, 9], [26, 15]]) {
        put(out, x, y, RAMPS.gold[4]); put(out, x + 1, y, RAMPS.black[1]); put(out, x + 2, y, RAMPS.gold[3]); put(out, x + 1, y - 1, ACCENTS.white)
      }
      return out
    }
    return { frames: [bees(0), bees(1)], ax: 15, ay: 23, wide: 1 }
  },
  drum: () => drawn(DRUM),
  snowman: () => drawn(SNOWMAN),
  icehole: () => drawn(ICEHOLE),
  bottle: () => drawn(BOTTLE),
  door,
  map: () => drawn(MAP, 2),
  suitcase: () => drawn(SUITCASE),
  hammock,
  horn: () => drawn(HORN, 2),
  dough: () => drawn(DOUGH, 2),
  raft: () => drawn(RAFT, 2),
  ...Object.fromEntries(Object.entries(SHOWN).map(([kind, [rows, wide]]) => [kind, () => drawn(rows, wide ?? 1)])),
  boat: () => fromProp(boat(RAMPS.teal, false), 3),
  newboat: () => drydock(RAMPS.white),
  spoonpot: () => {
    const pots = [0, 1].map(n => drawn(POT(n)).frames[0])
    const spoon = drawn(['.aa..', 'aAAa.', 'aAAa.', '.aa..', '..a..', '..aa.', '...a.', '....a', '....a', '...a.', '..a..', '..a..']).frames[0]
    return {
      frames: pots.map(p => {
        const art = sprite(p.width + 8, p.height)
        stamp(art, p, 0, 0)
        stamp(art, spoon, p.width + 1, p.height - spoon.height)
        return art
      }),
      ax: pots[0].width >> 1,
      ay: pots[0].height - 1,
      wide: 2,
    }
  },
  shower: () => {
    const under = drawn(UMBRELLA).frames[0]
    const blooms = plant('flowers', 5)
    const rain = (n: number) => {
      const art = sprite(46, 44)
      stamp(art, blooms, 2, 44 - blooms.height)
      stamp(art, plant('flowers', 9), 28, 45 - blooms.height)
      stamp(art, under, 10, 43 - under.height)
      for (let i = 0; i < 26; i += 1) {
        const x = (i * 17 + n * 5) % 45
        const y = (i * 11 + n * 7) % 40
        if (Math.abs(x - 23) < 13 && y > 20) continue
        put(art, x, y, RAMPS.water[4]); put(art, x, y + 1, RAMPS.water[5]); put(art, x, y + 2, RAMPS.water[4])
      }
      return art
    }
    return { frames: [0, 1, 2, 3].map(rain), ax: 23, ay: 42, wide: 2 }
  },
  kettle: () => {
    const steam = (n: number) => drawn([
      n ? '..............W...W........' : '.............W...W.........',
      n ? '.............W...W.........' : '..............W...W........',
      '..........nnnn.............', '.........n....n............', '......aaaaaaaaaaaaa........',
      '.....aaaaaaaaaaaaaaa....aa.', '....aawaaaaaaaaaaaaAA..aAa.', '....awaaaaaaaaaaaaaAAaaaA..',
      '....aaaaaaaaaaaaaaaAAaaA...', '....aaaaaaaaaaaaaaaAAA.....', '.....aaaaaaaaaaaaaAAA......',
      '......AAAAAAAAAAAAAA.......',
      n ? '....f...fFf...fFf...f......' : '...f...fFf...f..fFf..f.....',
      n ? '...fFf.fFFFf.fFFFf.fFf.....' : '..fFf.fFFf.fFFf.fFFffFf....',
      '..nbbbbnnbbbbbbnnbbbbn.....', '...nnnnnnnnnnnnnnnnnn......',
    ]).frames[0]
    return { frames: [steam(0), steam(1)], ax: 13, ay: 17, wide: 2 }
  },
  orchid: () => over(ladder(), drawn(ORCHID).frames[0], 5, -6),
  pot: () => ({ ...drawn(POT(0), 2), frames: [drawn(POT(0)).frames[0], drawn(POT(1)).frames[0]] }),
  haystack: () => fromProp(haystack(), 2),
  well: () => fromProp(well(RAMPS.clay), 2),
  crabs: () => {
    const red = drawn(CRAB('r', 'R')).frames[0]
    const blue = drawn(CRAB('u', 'U')).frames[0]
    const art = sprite(34, 16)
    for (let x = 1; x < 33; x += 1) if (x % 5) put(art, x, 13, RAMPS.sand[1])
    stamp(art, red, 3, 4)
    stamp(art, blue, 19, 2)
    return { frames: [art], ax: 17, ay: 13, wide: 2 }
  },
}

/** Maps a sight icon or place keyword to a recognizable centerpiece prop key. */
export function sightThingFor(icon: string | null | undefined, knownFor = '', seed = 1): string {
  switch (icon) {
    case 'spring': return 'well'
    case 'cave': return 'stone'
    case 'lighthouse': return 'telescope'
    case 'bus': return 'oxcart'
    case 'pools': return 'crabs'
    case 'volcano': return 'pot'
    case 'canoe': return 'boat'
    case 'radio': return 'mic'
    case 'turtle': return 'eggs'
    case 'temple': return 'stone'
    case 'waterfall': return 'well'
    case 'flag': return 'flag'
    default: {
      const lower = knownFor.toLowerCase()
      if (lower.includes('dye') || lower.includes('indigo') || lower.includes('vat')) return 'vat'
      if (lower.includes('weav') || lower.includes('loom') || lower.includes('cloth') || lower.includes('blanket')) return 'loom'
      if (lower.includes('fish') || lower.includes('shrimp') || lower.includes('net') || lower.includes('lagoon')) return 'net'
      if (lower.includes('coffee') || lower.includes('tea') || lower.includes('cocoa')) return 'cups'
      if (lower.includes('potter') || lower.includes('clay') || lower.includes('ceramic')) return 'plate'
      if (lower.includes('bread') || lower.includes('bak')) return 'bread'
      if (lower.includes('guitar') || lower.includes('music') || lower.includes('marimba')) return 'guitar'
      if (lower.includes('boat') || lower.includes('harbor') || lower.includes('port')) return 'boat'
      if (lower.includes('amber') || lower.includes('jade') || lower.includes('gold')) return 'amber'
      if (lower.includes('hat') || lower.includes('straw')) return 'hats'
      if (lower.includes('bird') || lower.includes('parrot') || lower.includes('macaw')) return 'parrot'
      if (lower.includes('clock')) return 'clocks'
      if (lower.includes('book') || lower.includes('library')) return 'book'
      const fallback = ['stone', 'map', 'kettle', 'drum', 'telescope']
      return fallback[Math.abs(seed) % fallback.length]
    }
  }
}

export const thingSprite = (kind: string, seed: number): ThingSprite | null => MADE[kind]?.(seed) ?? null
export const THINGS = Object.keys(MADE)
