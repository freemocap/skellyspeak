import { hash2 } from '../../../domain/world/noise'
import { LETTERS } from '../art/letters'

/** What brambles look like from far off: calm dark land with curls on it, and letters of many scripts between them, any
 * way up. */

/** It is so many dots wide and high, a power of two, and fits to itself on all sides. */
export const WEAVE = 512
/** The first tone of the letters among those of the brambles, and how many there are. */
const SCRIPT = 4
export const SCRIPTS = 6
/** One thing to every square of so many dots, somewhere in it. */
const SQUARE = 32

/** Which tone each dot of it has: 0 and 1 are the land under the brambles, 2 and 3 their curls, and then come the letters. */
export const weave = (() => {
  const dots = new Uint8Array(WEAVE * WEAVE), across = WEAVE / SQUARE
  const put = (x: number, y: number, tone: number) => { dots[(Math.round(y) & (WEAVE - 1)) * WEAVE + (Math.round(x) & (WEAVE - 1))] = tone }
  const patch = (x: number, y: number) => {
    const at = (a: number, b: number) => hash2(a % across, b % across, 41)
    const ease = (t: number) => t * t * (3 - 2 * t)
    const [i, j, u, v] = [Math.floor(x / SQUARE), Math.floor(y / SQUARE), ease((x % SQUARE) / SQUARE), ease((y % SQUARE) / SQUARE)]
    return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v
  }
  for (let y = 0; y < WEAVE; y += 1) for (let x = 0; x < WEAVE; x += 1) if (patch(x, y) > 0.52) dots[y * WEAVE + x] = 1
  for (let row = 0; row < across; row += 1) for (let column = 0; column < across; column += 1) {
    const roll = (n: number) => hash2(column, row, 50 + n)
    const [x, y] = [column * SQUARE + 6 + roll(1) * 13, row * SQUARE + 8 + roll(2) * 12]
    if (roll(3) > 0.8) {
      const { large } = LETTERS[Math.floor(roll(4) * LETTERS.length)]
      const way = Math.floor(roll(6) * 4), tone = SCRIPT + Math.floor(roll(7) * SCRIPTS)
      large.forEach((line, down) => [...line].forEach((ink, right) => {
        if (ink === '#') put(x + (way === 0 ? right : way === 1 ? -down : way === 2 ? -right : down), y + (way === 0 ? down : way === 1 ? right : way === 2 ? -down : -right), tone)
      }))
    } else if (roll(3) > 0.36) {
      // A shoot that curls in on itself, and is thinner toward its tip.
      const side = roll(5) > 0.5 ? 1 : -1
      let turn = -Math.PI / 2 - side * 0.3, [a, b] = [x, y + 14]
      for (let step = 0; step < 46; step += 1) {
        const tone = step > 13 ? 3 : 2
        put(a, b, tone)
        if (step < 34) { put(a + 1, b, tone); if (step < 20) put(a, b + 1, tone) }
        turn += side * (0.026 + step * 0.0056)
        a += Math.cos(turn) * 0.85
        b += Math.sin(turn) * 0.85
      }
    }
  }
  return dots
})()
