import { RAMPS, type Color } from './palette'
import { fromRows, outline, sprite, stamp, type Sprite } from './pixels'
import { itemIcon } from './icons'
import { treat } from './wishes'

/** What the café puts down in front of somebody, by the phrase that orders it or by what it is called on the menu. The words on offer have
 * pictures of their own in `choices.ts`: there tea is what the shop has, and here it is in a cup. */

const KEY: Record<string, Color> = {
  w: RAMPS.white[5], W: RAMPS.white[3], v: RAMPS.white[2], c: RAMPS.cream[5], C: RAMPS.cream[3],
  d: RAMPS.wood[2], D: RAMPS.wood[1], g: RAMPS.gold[3], G: RAMPS.gold[2], l: RAMPS.leaf[3], p: RAMPS.pink[4], q: RAMPS.pink[3],
  L: RAMPS.leaf[4], r: RAMPS.red[3], R: RAMPS.red[2], o: RAMPS.orange[3], O: RAMPS.orange[4], b: RAMPS.sky[4], B: RAMPS.sky[3], e: RAMPS.sky[5],
  m: RAMPS.ochre[3], M: RAMPS.ochre[2], n: RAMPS.ochre[4], N: RAMPS.ochre[5], y: RAMPS.gold[4], s: RAMPS.silver[4], S: RAMPS.silver[2],
}
const CUPS: Record<string, readonly string[]> = {
  coffee: ['.wwwwwwww....', 'wdddddddwWW..', 'wwwwwwwwW..W.', 'wwwwwwwwW..W.', 'wwwwwwwWWWW..', '.wwwwwwWW....', '..wwwwWW.....', 'cccccccccccC.', '.CCCCCCCCCC..'],
  // A jug of milk stands beside it.
  'milk-coffee': ['.wwwwwwww..........', 'wnnnnnnmwWW........', 'wwwwwwwwW..W.......', 'wwwwwwwwW..W.sssS..', 'wwwwwwwWWWW.swwwSs.', '.wwwwwwWW...sssSS.s', '..wwwwWW....sssSS.s', 'cccccccccccCsssSSs.', '.CCCCCCCCCC.sssSS..', '............sssSS..'],
  // In a glass, with the tag of its bag hanging out.
  tea: ['wvvvvvsvw....', 'w.....s.wWW..', 'wNgyggsGw..W.', 'wNggggsGw..W.', 'wNggggsGwWW..', 'wgggGGsGw....', '.wggGrrrw....', 'ccccCrRrcccC.', '.CCCCrrrCCC..'],
  chocolate: ['..pq.wW......', '.ppqqwwWd....', 'wddddddDwWW..', 'wwwwwwwwW..W.', 'wwwwwwwwW..W.', 'wwwwwwwWWWW..', '.wwwwwwWW....', '..wwwwWW.....', 'cccccccccccC.', '.CCCCCCCCCC..'],
}
/** What comes in a glass or on a plate, and does not steam. */
const COLD: Record<string, readonly string[]> = {
  water: ['wvvvvvvvw', 'w.......w', 'webbbbbew', 'webbbbbBw', 'wewbbbbBw', 'wewbbbbBw', 'webbbbbBw', 'webbbbbBw', '.wbbbbBw.', '.wbbbBBw.', '.wwwwwww.'],
  juice: ['......R..', 'oOO..RR..', 'OyyO.R...', 'wOOvRvvvw', 'wOOORoooW', 'wOyooooow', 'wOyooooow', 'wOoooooow', 'wOoooooow', '.wooooow.', '.wooooow.', '.wwwwwww.'],
  cake: ['.......rR.....', '......prr.....', '....ppppppp...', '..ppppppppppq.', 'pwwwwwwwwwwwwq', 'nnnnnnnnnnnnnm', 'rrrrrrrrrrrrrR', 'nNnnNnnnNnnnnm', 'nnnnnnnnnnnnnm', 'cccccccccccccC', '.CCCCCCCCCCCC.'],
  'ice-cream': ['...pppp...', '..pwpppq..', '.pwppppqq.', '.pppppppq.', '.pppppppq.', 'wcpppqpccC', '.cccccccC.', '.nMnnMnnM.', '.nnMnnMnm.', '..nnMnnm..', '..MnnMnm..', '...nMnm...', '...nnMm...', '....nm....', '....nm....'],
  sandwich: ['.......mm.....', '.....mNNNm....', '...mNNNNNNNm..', '.mNNNNNNNNNNNm', 'LlLLlLLLlLLlLL', 'yyrrrryyrrrryy', 'lLLlLLlLLLlLLl', 'mNNNNNNNNNNNNm', 'mnnnnnnnnnnnnm', 'cccccccccccccC', '.CCCCCCCCCCCC.'],
}
const STEAM = [[0, 5], [1, 4], [1, 3], [0, 2], [4, 4], [5, 3], [5, 2], [4, 1]] as const
const OVER = 7

export function dish(id: string): Sprite | null {
  if (COLD[id]) return framed(fromRows(COLD[id], KEY))
  const rows = CUPS[id]
  if (!rows) return id === 'ice-cream' ? framed(treat(id)!) : id === 'bread' ? itemIcon('warm-loaf', 'food') : null
  const cup = framed(fromRows(rows, KEY))
  const art = sprite(cup.width, cup.height + OVER)
  stamp(art, cup, 0, OVER)
  for (const [x, y] of STEAM) stamp(art, dot, 3 + x, y)
  return art
}
const dot: Sprite = { width: 1, height: 1, data: Uint32Array.of(RAMPS.white[4]) }

function framed(picture: Sprite): Sprite {
  const art = sprite(picture.width + 2, picture.height + 2)
  stamp(art, picture, 1, 1)
  outline(art, RAMPS.black[0], RAMPS.shingle[0])
  return art
}
