import { CLEAR, RAMPS, type Color } from './palette'
import { at, outline, put, sprite, type Sprite } from './pixels'

/** The name of the app as it stands over the world, in the same pixels as everything else. It is a
 * name, so it is the same in every language; its two l's are bones. */

const LETTERS: Readonly<Record<string, { top: number; rows: readonly string[] }>> = {
  S: { top: 0, rows: ['..#####..', '.#######.', '###...###', '###...###', '###......', '######...', '.#######.', '..#######', '.....####', '......###', '###...###', '###...###', '.#######.', '..#####..'] },
  k: { top: 0, rows: ['###......', '###......', '###......', '###......', '###..####', '###.####.', '#######..', '######...', '######...', '#######..', '###.####.', '###..####', '###...###', '###...###'] },
  e: { top: 4, rows: ['..#####..', '.#######.', '###...###', '###...###', '#########', '#########', '###......', '###...###', '.#######.', '..#####..'] },
  l: { top: 0, rows: ['.##.##.', '#######', '#######', '.#####.', '..###..', '..###..', '..###..', '..###..', '..###..', '..###..', '.#####.', '#######', '#######', '.##.##.'] },
  y: { top: 4, rows: ['###...###', '###...###', '###...###', '###...###', '####.####', '.#######.', '..#####..', '...####..', '...###...', '..####...', '.####....', '.###.....'] },
  p: { top: 4, rows: ['######...', '########.', '###..####', '###...###', '###...###', '###...###', '###..####', '########.', '######...', '###......', '###......', '###......'] },
  a: { top: 4, rows: ['..#####..', '.#######.', '......###', '..#######', '.########', '###...###', '###...###', '###..####', '.########', '..###.###'] },
}
const [TALL, GAP, EDGE, DROP] = [16, 2, 1, 2]

export function title(): Sprite {
  const letters = [...'SkellySpeak'].map(letter => LETTERS[letter])
  const width = letters.reduce((sum, { rows }) => sum + rows[0].length + GAP, -GAP)
  const art = sprite(width + 2 * EDGE, TALL + 2 * EDGE + DROP)
  const solid = sprite(art.width, art.height)
  let left = EDGE
  for (const { top, rows } of letters) {
    rows.forEach((row, y) => [...row].forEach((mark, x) => { if (mark === '#') put(solid, left + x, EDGE + top + y, RAMPS.cream[4]) }))
    left += rows[0].length + GAP
  }
  const has = (x: number, y: number) => at(solid, x, y) !== CLEAR
  for (let y = 0; y < art.height; y += 1) for (let x = 0; x < art.width; x += 1) if (has(x, y)) put(art, x, y, bone(has, x, y))
  outline(art, RAMPS.indigo[0], RAMPS.indigo[0])
  // Each letter stands a little way in front of the sky.
  const flat = { ...art, data: art.data.slice() }
  for (let y = 0; y < art.height; y += 1) for (let x = 0; x < art.width; x += 1) if (at(flat, x, y) === CLEAR && (at(flat, x, y - 1) !== CLEAR || at(flat, x, y - 2) !== CLEAR)) put(art, x, y, RAMPS.indigo[0])
  return art
}

/** Lit from the upper left, like everything in the world. */
function bone(has: (x: number, y: number) => boolean, x: number, y: number): Color {
  if (!has(x, y - 1) || !has(x - 1, y)) return RAMPS.cream[5]
  if (!has(x, y + 1) || !has(x + 1, y)) return RAMPS.cream[2]
  return RAMPS.cream[4]
}
