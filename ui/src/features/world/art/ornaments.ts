import { ACCENTS, RAMPS, type Color, type RampName } from './palette'
import { fromRows, outline, put, rect, sprite, stamp, type Sprite } from './pixels'

/** The toy-sized things that stand on the globe beside its places: peaks and flags. */

const ROCK: Record<string, Color> = { w: ACCENTS.white, W: RAMPS.snow[2], s: RAMPS.stone[3], S: RAMPS.stone[2], d: RAMPS.stone[1] }
const PEAKS = {
  peak: ['.....w.....', '....wwW....', '...wwsSW...', '...ssSSd...', '..sssSSdd..', '.ssssSSddd.', 'ssssSSSdddd'],
  crag: ['....s....', '...ssS...', '...sSSd..', '..ssSSd..', '.sssSSdd.', 'sssSSSddd'],
} as const

/** A mountain with snow on it, or one without. */
export function mountain(kind: keyof typeof PEAKS): Sprite {
  const picture = fromRows([...PEAKS[kind]], ROCK)
  const framed = sprite(picture.width + 2, picture.height + 2)
  stamp(framed, picture, 1, 1)
  outline(framed, RAMPS.black[1], RAMPS.shingle[1])
  return framed
}

export const FLAG_FRAMES = 4

/** A little flag for places nobody has settled yet, caught by the wind. */
export function flag(cloth: RampName, frame: number): Sprite {
  const art = sprite(13, 16)
  rect(art, 3, 2, 1, 12, RAMPS.cream[5]); put(art, 3, 2, RAMPS.gold[4])
  for (let column = 0; column < 7; column += 1) {
    const wave = Math.round(Math.sin(column * 0.95 - (frame / FLAG_FRAMES) * Math.PI * 2) * Math.min(1, column * 0.3))
    const lit = Math.cos(column * 0.95 - (frame / FLAG_FRAMES) * Math.PI * 2) > 0
    rect(art, 4 + column, 3 + wave, 1, 5, RAMPS[cloth][lit ? 4 : 3]); put(art, 4 + column, 7 + wave, RAMPS[cloth][2])
  }
  rect(art, 2, 14, 3, 1, RAMPS.cream[2])
  outline(art, RAMPS.black[0], RAMPS.black[1])
  return art
}
