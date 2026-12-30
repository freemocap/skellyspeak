import { dewdrop } from './icons'
import { RAMPS } from './palette'
import { line, put, sprite, stamp, type Sprite } from './pixels'
import { SHINING, type View } from './skeleton'
import { Relief } from './solid'
import { GARDEN_STUFFS, layCan, layFork, layHorn } from './tools'

/** What there is to do in the garden, as pictures for its keys: the same things that Skelly has in his hands. */
const SIZE = { width: 56, height: 48 }
const { red: RED, dew: DEW, clay: CLAY } = RAMPS

function still(lay: (to: Relief, view: View) => void, view: View): Sprite {
  const art = sprite(SIZE.width, SIZE.height), relief = new Relief(SIZE.width, SIZE.height)
  lay(relief, view)
  relief.ink(art.data, GARDEN_STUFFS, SHINING, { bold: 1 })
  return art
}

const TOOLS = {
  slingshot(): Sprite {
    const art = still((to, view) => layFork(to, view, [0, 0, 0], [0.1, 0.99, 0], [0.98, -0.1, 0.2], 1), { x: 33, y: 28, scale: 165 })
    for (const [x, y] of [[26, 11], [41, 13]] as const) { line(art, x, y, 9, 27, CLAY[4]); line(art, x, y + 1, 9, 28, CLAY[2]) }
    stamp(art, dewdrop(0), 3, 22)
    return art
  },
  megaphone(): Sprite {
    const art = still((to, view) => layHorn(to, view, [0, 0, 0], [0.86, 0.3, 0.4], 1), { x: 6, y: 31, scale: 134 })
    // What comes out of it, in three strokes.
    const strokes = [[43, 9, 48, 4], [46, 18, 53, 16], [46, 27, 52, 30]] as const
    for (const [x1, y1, x2, y2] of strokes) for (const [side, tone] of [[0, RED[3]], [1, RED[2]]] as const) {
      line(art, x1, y1 + side, x2, y2 + side, tone)
    }
    return art
  },
  watering(): Sprite {
    const art = still((to, view) => layCan(to, view, [0, 0.12, 0], 18, 1), { x: 20, y: 24, scale: 128 })
    for (const [x, y] of [[49, 33], [53, 36], [47, 39], [51, 41], [48, 45]] as const) {
      put(art, x, y, DEW[3]); put(art, x, y + 1, DEW[2]); put(art, x + 1, y + 1, DEW[1]); put(art, x, y + 2, DEW[1])
    }
    return art
  },
}
const made = new Map<string, Sprite>()
export function gardenTool(game: keyof typeof TOOLS): Sprite {
  const known = made.get(game)
  if (known) return known
  const art = TOOLS[game]()
  made.set(game, art)
  return art
}
