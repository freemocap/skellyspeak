import { glyph } from './glyphs'
import { itemIcon } from './icons'
import { awning } from './openings'
import { RAMPS, type Color, type Ramp } from './palette'
import { fromRows, outline, sprite, stamp, type Sprite } from './pixels'
import { awningCloth, cat, chosenCrop, pictures, treat, vaneShape } from './wishes'

/** What a word on offer looks like, so that whoever does not know the word yet can still choose. The
 * phrases are the phrasebook's; one that no picture fits, like yes or tomorrow, has none. */

const KEY: Record<string, Color> = {
  g: RAMPS.leaf[3], G: RAMPS.leaf[2], y: RAMPS.gold[4], Y: RAMPS.gold[3], o: RAMPS.gold[2],
  r: RAMPS.red[3], R: RAMPS.red[2], q: RAMPS.red[4], p: RAMPS.pink[3], P: RAMPS.pink[2],
  w: RAMPS.white[5], W: RAMPS.white[3], v: RAMPS.white[2], b: RAMPS.sky[3], B: RAMPS.sky[2],
  k: RAMPS.black[1], K: RAMPS.black[3], d: RAMPS.wood[2], D: RAMPS.wood[3], l: RAMPS.wood[4], m: RAMPS.cream[4],
}

const DRAWN = {
  lights: ['k.........k', '.kk.....kk.', '..akkkkka..', '..a..a..a..', '.qqq.a.yyy.', '.qrq.bbbyYy', '.qrr.bBbyYy', '..R..bBB.o.', '......B....'],
  music: ['...kkkkkk.', '...kKKKKk.', '...k....k.', '...k....k.', '...k....k.', '...k....k.', '.kkk..kkk.', 'kkkk.kkkk.', 'kkk..kkk..'],
  flowers: ['.pp....yy..', 'pyp...yry..', '.pp.q.yy...', '..gqyq.g...', '..g.q..g...', '...ggg.g...', '....ggg....', '...ddddd...', '...DDDDD...', '....ddd....'],
  corn: ['....yy....', '...yYyy...', '...yyYy...', '..gyYyyg..', '..gyyYyg..', '.ggyYyygg.', '.gGgyygGg.', '.gGGggGGg.', '..gGGGGg..', '...gGGg...', '....gg....'],
  tomatoes: ['....g.....', '..ggGgg...', '..qrggrr..', '.qqrrrrrr.', '.qrrrrrrR.', '.rrrrrrrR.', '.rrrrrrRR.', '..rrrrRR..', '...RRRR...'],
  'with-milk': ['..wwwww...', '.wwwwwwW..', '..wWWWW...', '..wwwwWWW.', '.wwwwwwW.W', '.wbbbbwW.W', '.wwwwwwWWW', '.wwwwwwW..', '.wwwwwwW..', '..wwwwW...'],
  'with-sugar': ['....www...', '...wwwWv..', '...wwWWv..', '...WWWvv..', '.www..www.', 'wwwWvwwwWv', 'wwWWvwwWWv', 'WWWvvWWWvv'],
  hot: ['..q...q...', '.q...q....', '..q...q...', '...r...r..', '..r...r...', '..........', 'wwwwwwww..', 'wdddddwWW.', 'wwwwwwwW.W', '.wwwwwWWW.', '..wwwWW...'],
  cold: ['....b....', '.b..b..b.', '..b.b.b..', '...bwb...', 'bbbwwwbbb', '...bwb...', '..b.b.b..', '.b..b..b.', '....b....'],
  big: ['..mmmmmmmm..', '.mddddddddm.', 'yyyyyyyyyyyy', 'yYYYYYYYYYYo', '.yYYYYYYYYo.', '.yYYYYYYYYo.', '..yYYYYYYo..', '...oooooo...'],
  small: ['............', '............', '............', '............', '...mmmmm....', '..yyyyyyy...', '...yYYYo....', '....ooo.....'],
  'a-dog': ['.ll....ll....', '.dlllllld....', '.dlklklld....', '..lllllll....', '..lkkllll..l.', '...lllllll.l.', '...llllllllll', '...llllllll..', '...lDl.lDl...', '...ldl.ldl...'],
} as const satisfies Record<string, readonly string[]>

const framed = (rows: readonly string[]): Sprite => {
  const picture = fromRows(rows, { ...KEY, a: RAMPS.black[2] })
  const art = sprite(picture.width + 2, picture.height + 2)
  stamp(art, picture, 1, 1)
  outline(art, RAMPS.black[0], RAMPS.shingle[0])
  return art
}
const edged = (picture: Sprite): Sprite => {
  const art = sprite(picture.width + 2, picture.height + 2)
  stamp(art, picture, 1, 1)
  outline(art, RAMPS.black[0], RAMPS.shingle[0])
  return art
}

/** A length of striped cloth, as it hangs over a door. */
export function cloth(paint: Ramp, width = 22, depth = 10): Sprite {
  const art = sprite(width + 8, depth + 12)
  awning(art, 4, 1, width, depth, paint)
  return art
}

const CATS = ['black', 'white', 'orange']
const TREATS = ['coffee', 'chocolate', 'ice-cream']
const SHAPES = ['rooster', 'fish', 'star']
const GOODS: Record<string, string> = { bread: 'warm-loaf', tea: 'herbal-tea-tin', 'a-cup': 'painted-mug' }
const SKIES: Record<string, 'sun' | 'moon'> = { 'by-day': 'sun', 'by-night': 'moon' }

function draw(phrase: string): Sprite | null {
  const dye = awningCloth({ awning: phrase })
  if (dye) return cloth(RAMPS[dye], 18, 7)
  if (CATS.includes(phrase)) return cat(phrase)!.art
  if (phrase === 'a-cat') return cat('orange')!.art
  if (TREATS.includes(phrase)) return edged(treat(phrase)!)
  if (SHAPES.includes(phrase)) return edged(vaneShape(phrase)!)
  if (GOODS[phrase]) return itemIcon(GOODS[phrase], 'food')
  if (SKIES[phrase]) return glyph(SKIES[phrase])
  return phrase in DRAWN ? framed(DRAWN[phrase as keyof typeof DRAWN]) : null
}

const drawn = new Map<string, Sprite | null>()
export function choicePicture(phrase: string): Sprite | null {
  if (!drawn.has(phrase)) drawn.set(phrase, draw(phrase))
  return drawn.get(phrase)!
}

/** What the village has since the learner decided it, by the wish and the option. */
export function wishPicture(wish: string, option: string): Sprite | null {
  switch (wish) {
    case 'awning': { const dye = awningCloth({ awning: option }); return dye ? cloth(RAMPS[dye], 44, 14) : null }
    case 'cat': return cat(option)?.art ?? null
    case 'sign': return pictures.signboard(option)?.art ?? null
    case 'vane': return pictures.vane(option, 0)?.art ?? null
    case 'bed': return chosenCrop({ bed: option }, 0, 3)?.art ?? null
    case 'square': return option === 'flowers' ? pictures.tub(RAMPS.pink).art : option === 'music' ? pictures.gramophone(0).art : option === 'lights' ? pictures.garland(56).art : null
    default: return null
  }
}
