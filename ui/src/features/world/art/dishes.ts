import { RAMPS, type Color } from './palette'
import { fromRows, outline, sprite, stamp, type Sprite } from './pixels'
import { itemIcon } from './icons'
import { treat } from './wishes'

/** What the café puts down in front of somebody, by the phrase that orders it. The words on offer have
 * pictures of their own in `choices.ts`: there tea is what the shop has, and here it is in a cup. */

const KEY: Record<string, Color> = {
  w: RAMPS.white[5], W: RAMPS.white[3], v: RAMPS.white[2], c: RAMPS.cream[5], C: RAMPS.cream[3],
  d: RAMPS.wood[2], D: RAMPS.wood[1], g: RAMPS.gold[3], G: RAMPS.gold[2], l: RAMPS.leaf[3], p: RAMPS.pink[4], q: RAMPS.pink[3],
}
const CUPS: Record<string, readonly string[]> = {
  coffee: ['.wwwwwwww....', 'wdddddddwWW..', 'wwwwwwwwW..W.', 'wwwwwwwwW..W.', 'wwwwwwwWWWW..', '.wwwwwwWW....', '..wwwwWW.....', 'cccccccccccC.', '.CCCCCCCCCC..'],
  tea: ['...l.........', '.wwwwwwww....', 'wgggggGGwWW..', 'wwwwwwwwW..W.', 'wwwwwwwwW..W.', 'wwwwwwwWWWW..', '.wwwwwwWW....', '..wwwwWW.....', 'cccccccccccC.', '.CCCCCCCCCC..'],
  chocolate: ['..pq.wW......', '.ppqqwwWd....', 'wddddddDwWW..', 'wwwwwwwwW..W.', 'wwwwwwwwW..W.', 'wwwwwwwWWWW..', '.wwwwwwWW....', '..wwwwWW.....', 'cccccccccccC.', '.CCCCCCCCCC..'],
}
const STEAM = [[0, 5], [1, 4], [1, 3], [0, 2], [4, 4], [5, 3], [5, 2], [4, 1]] as const
const OVER = 7

export function dish(id: string): Sprite | null {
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
