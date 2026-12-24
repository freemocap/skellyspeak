import { sequence } from '../../../domain/world/noise'
import { RAMPS, mix } from './palette'
import { disc, rect, sprite, type Sprite } from './pixels'

/** The billowing front of a bank of cloud, solid on the left and repeating from top
 * to bottom. Two of them close over the view while the next place is drawn. */
export const CLOUD_FRONT = { width: 352, height: 192 } as const
/** Pixels from the right that belong to the front itself; the rest is its body. */
const EDGE = 104

/** Shadow, body and light, by day and under the moon. */
const TONES = {
  day: { far: [mix(RAMPS.sky[3], RAMPS.indigo[3], 0.35), mix(RAMPS.sky[4], RAMPS.indigo[3], 0.16), RAMPS.sky[4]], near: [mix(RAMPS.sky[5], RAMPS.indigo[3], 0.2), RAMPS.snow[4], RAMPS.white[5]] },
  night: { far: [RAMPS.indigo[0], mix(RAMPS.indigo[0], RAMPS.indigo[1], 0.6), mix(RAMPS.indigo[1], RAMPS.indigo[2], 0.35)], near: [mix(RAMPS.indigo[0], RAMPS.indigo[1], 0.7), mix(RAMPS.indigo[1], RAMPS.indigo[2], 0.62), mix(RAMPS.indigo[2], RAMPS.indigo[3], 0.5)] },
} as const

export function cloudFront(seed: number, far: boolean, night: boolean): Sprite {
  const { width, height } = CLOUD_FRONT
  const random = sequence(seed)
  const art = sprite(width, height)
  const [shadow, body, lit] = TONES[night ? 'night' : 'day'][far ? 'far' : 'near']
  const [hollow, swell] = [mix(shadow, body, 0.55), mix(lit, body, 0.45)]
  rect(art, 0, 0, width - 60, height, body)
  const wrapped = (x: number, y: number, rx: number, ry: number, tone: number) => { for (const lap of [-height, 0, height]) disc(art, x, y + lap, rx, ry, tone) }
  // Deeper in, the bank rolls on more quietly, until it is plain at its far end.
  for (let index = 0; index < 52; index += 1) {
    const radius = 13 + random() * 19
    const x = radius + random() * (width - EDGE - radius)
    const y = random() * height
    wrapped(x, y + 2, radius, radius * 0.8, hollow)
    wrapped(x, y, radius, radius * 0.76, body)
    wrapped(x - radius * 0.12, y - radius * 0.22, radius * 0.66, radius * 0.4, swell)
  }
  const puffs = Array.from({ length: 30 }, (_, index) => {
    const radius = 11 + random() * 15
    return { x: width - EDGE + 30 + random() * (EDGE - 34 - radius), y: ((index + random() * 0.8) / 30) * height, radius }
  }).sort((a, b) => b.x - a.x)
  // Each puff is lit from above and lays its shade on the one behind it.
  for (const { x, y, radius } of puffs) {
    wrapped(x, y + 2, radius, radius * 0.92, shadow)
    wrapped(x, y, radius, radius * 0.88, body)
    wrapped(x - radius * 0.14, y - radius * 0.26, radius * 0.72, radius * 0.52, lit)
  }
  return art
}
