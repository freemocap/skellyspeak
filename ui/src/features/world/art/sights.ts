import { ACCENTS, RAMPS, color, type Color } from './palette'
import { at, fromRows, outline, put, sprite, stamp, type Sprite } from './pixels'

/** Toy-sized pixel-art drawings for sights on the map besides villages. */
const KEY: Record<string, Color> = {
  s: RAMPS.stone[4], S: RAMPS.stone[3], d: RAMPS.stone[2], D: RAMPS.stone[1],
  l: RAMPS.limestone[5], L: RAMPS.limestone[4], m: RAMPS.limestone[3], M: RAMPS.limestone[2],
  g: RAMPS.oak[4], G: RAMPS.oak[3], h: RAMPS.oak[2], H: RAMPS.oak[1],
  b: RAMPS.wood[3], B: RAMPS.wood[2], n: RAMPS.wood[1],
  r: RAMPS.red[3], R: RAMPS.red[2], o: RAMPS.orange[3], O: RAMPS.orange[2], y: RAMPS.gold[3], Y: RAMPS.gold[4],
  w: ACCENTS.white, W: RAMPS.snow[3], c: RAMPS.black[1], C: RAMPS.black[2],
  i: RAMPS.water[5], I: RAMPS.water[4], u: RAMPS.water[3], U: RAMPS.water[2],
  t: RAMPS.teal[4], T: RAMPS.teal[3], p: RAMPS.pink[4], P: RAMPS.pink[3], v: RAMPS.violet[3],
  f: color('ff8b3d'), F: color('ffd37a'), e: RAMPS.sand[4], E: RAMPS.sand[3], a: RAMPS.charcoal[3], A: RAMPS.charcoal[2],
}

const DRAWN = {
  temple: ['........lL........', '........cm........', '.......llLm.......', '.......lcLm.......', '......lllLmm......', '.....llllLLmm.....', '.....lllwLLmm.....', '....llllwLLLmm....', '...lllllwLLLLmm...', '...lllllwLLLLmm...', '..llllllwLLLLLmm..', '.lllllllwLLLLLLmm.', 'llllllllwLLLLLLLmm'],
  volcano: ['.........w.........', '........ww.w.......', '.......w.ww........', '........fF.........', '.......fFFf........', '......afFfAA.......', '......aaffAAA......', '.....aaafAAAA......', '.....aaaaAAAAA.....', '....aaaaaAAAAAA....', '...aaaaaAAAAAAAA...', '..aaaaaaAAAAAAAAA..', '.aaaaaaAAAAAAAAAAA.', 'aaaaaaaAAAAAAAAAAAA'],
  ash: ['.......cc..........', '......cCCc.........', '.....cCCCCc........', '....cCCCCCCc.......', '...cCCCCCCCCcrr....', '..cCCCCCCCCCCrwb...', '.cCCCCCCCCCCCCcb...', 'cCCCCCCCCCCCCCCCc..', 'CCCCCCCCCCCCCCCCCcc'],
  ceiba: ['......ggGG........', '...gggggGGGGh.....', '.ggggGggggGGGGh...', 'ggggggGGgggGGGGhh.', '.ggGgggggGGgGGhhh.', '..gggGGggggGGGhh..', '....GhhnBbnhh.....', '.......nBb........', '.......nBb........', '.......nBb........', '......nnBbb.......', '.....nBnBbBb......', '....nB.nBb.Bb.....'],
  bus: ['..yyyyyyyyyyyyy...', '.rrrrrrrrrrrrrrr..', '.rwiwiwiwiwiwirr..', '.rwIwIwIwIwIwIrrr.', '.yyyyyyyyyyyyyyyyy', '.uuuuuuuuuuuuuuuYw', '.uRuyuRuyuRuyuuuu.', '.cCcuuuuuuuucCcu..', '..c..........c....'],
  pools: ['...hh........hh....', '..hggh..ss..hggh...', '..GggG.siis.GggG...', '...Gh.sIiiIs.Gh....', '.sssssIiiiiIsssss..', 'siiiiisIIIIsiiiiis.', 'sIiiiiiIsssiiiiiIs.', '.sIIIIIIiiiiIIIIs..', '..ssssIIIIIIIsss...', '......ssssssss.....'],
  cave: ['......ssss.......', '...ssssSSSSs.....', '..ssSScccSSSSs...', '.ssSScciccSSSSd..', '.sSSciccicccISd..', 'ssSScIiccicciISd.', 'sSScccIicccIiISSd', 'sSSciccIiccwiccSd', 'SSScIiccwicIiiSSd', 'SSccIiiIiiwIiiSSd', 'dddcIiiIiiiIiiddd'],
  lighthouse: ['....rr....', '...rrRR...', '...yYYy...', '...yYYy...', '..rrrrRR..', '...wwwW...', '...wwwW...', '...rrRR...', '...rrRR...', '..wwwwWW..', '..wwwwWW..', '..rrrRRR..', '..rrrRRR..', '.wwwwwWWW.', '.wwwncWWW.', 'sssssSSSdd'],
  balls: ['.....ssss.........', '...sssSSSSd.......', '..ssSSSSSSdd......', '..sSSSSSSSdD.sss..', '..sSSSSSSddDssSSd.', '..SSSSSSSddDsSSSdD', '...SSSSddDD.SSSddD', '.gg..ddDD...dSddD.', 'gGGg.......gGgDDgg'],
  spring: ['....w....w.......', '...w..w...w......', '....w..w.w.......', '..ss.w..w..sss...', '.sSiiiiiiiiisSd..', 'sSiiIIIIIIIiiiSd.', 'sSiIIuuuuuIIiiSd.', '.SdiIIIIIIIIidd..', '..ddddddddddd....'],
  cenote: ['...ggLLLLLLgg....', '.gGLLMMMMMMLLGg..', '.LLMMcUUUUcMMLL..', 'LLMcUUuuuuUUcMLm.', 'LMMcUuuiiuuUcMMm.', '.mMMcUUuuUUcMMm..', '..mmmMMMMMMmmm...', '....mmmmmmmm.....'],
  radio: ['.....rr.....', '.y...rw...y.', 'y..y.wr.y..y', '.y...rw...y.', '.....wr.....', '....r..w....', '....w..r....', '....rwrw....', '...r....w...', '...w....r...', '...rwrwrw...', '..r..bb..w..', '..w.bbbB.r..', '.rr.bnbB.ww.'],
  salt: ['.....w.......w.....', '....www.....www....', '...wwwwW...wwwwW...', '.pppppppppppppppp..', 'pPPpppPPPppppPPPpp.', '.ppPPPppppPPPpppp..', '..pppppppppppppp...'],
  quetzal: ['....ggGG......', '..ggggGGGh....', '.gggggtGGGh...', '.ggggttTGGh...', '..gg.trT.Gh...', '....BtrTBbbb..', '.....tt.......', '...b.gt.......', '...bbgt.......', '...bBg........', '...bBg........', '..nbBb........'],
  canoe: ['.........b........', '........b.........', 'b......b.........b', 'bb....b.........bb', '.bbbbbbbbbbbbbbbb.', '..BBBBBBBBBBBBBB..', 'iI.iiI..iIi.iiI.iI'],
  turtle: ['......GGGG.......', '....GGghGghG..gg.', '...GghGGhGGhGgcg.', '..gGGhGGhGGhGgg..', '.gg.GGGGGGGGG....', '...gg......gg....', 'EeeEeeeEEeeeEEeeE'],
} as const

export type Sight = keyof typeof DRAWN

export const SIGHTS = Object.keys(DRAWN) as Sight[]

export function twice(s: Sprite, n = 2): Sprite {
  const out = sprite(s.width * n, s.height * n)
  for (let y = 0; y < out.height; y += 1) {
    for (let x = 0; x < out.width; x += 1) {
      put(out, x, y, at(s, Math.floor(x / n), Math.floor(y / n)))
    }
  }
  return out
}

const smallCache = new Map<Sight, Sprite>()

export function sightSmall(kind: Sight): Sprite {
  const cached = smallCache.get(kind)
  if (cached) return cached
  const picture = fromRows(DRAWN[kind], KEY)
  const framed = sprite(picture.width + 2, picture.height + 2)
  stamp(framed, picture, 1, 1)
  outline(framed, RAMPS.black[1], RAMPS.shingle[1])
  smallCache.set(kind, framed)
  return framed
}

export function sight(kind: Sight): Sprite {
  return twice(sightSmall(kind))
}
