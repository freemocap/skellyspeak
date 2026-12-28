import { babel } from '../../../domain/world/tongues'
import { color, mix, type Color } from '../art/palette'

/** A color for every language there is, so that none has the same one as its neighbors. */

const HUES = ['ff9d3d', '35d3ae', 'ff6f86', '6f9bff', 'ffd84a', 'c784ff', '8fe05a', 'ff8fd0', '4fd0ff', 'e0a070', 'd8e27a', '7ee0c8', 'b39ddb', 'ff7a50'].map(tone => color(tone))
const TONES: readonly Color[] = [...HUES, ...HUES.map(tone => mix(tone, color('2a1c45'), 0.28)), ...HUES.map(tone => mix(tone, color('ffffff'), 0.34))]

let made: readonly Color[] | null = null
/** By the numbers of `babel()`, which begin at one. */
export function babelInks(): readonly Color[] {
  if (made) return made
  const { width, height, codes, first, second } = babel()
  const beside = codes.map(() => new Set<number>())
  const land = new Uint32Array(codes.length)
  const meet = (a: number, b: number) => { if (a && b && a !== b) { beside[a - 1].add(b - 1); beside[b - 1].add(a - 1) } }
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
    const n = y * width + x
    if (!first[n]) continue
    land[first[n] - 1] += 1
    meet(first[n], second[n])
    meet(first[n], first[y * width + (x + 1) % width])
    if (y + 1 < height) meet(first[n], first[n + width])
  }
  const tones: (Color | undefined)[] = codes.map(() => undefined)
  // The languages with the most land choose first.
  for (const nth of [...codes.keys()].sort((a, b) => land[b] - land[a])) {
    const taken = new Set([...beside[nth]].map(other => tones[other]))
    const from = [...codes[nth]].reduce((sum, letter) => sum * 7 + letter.charCodeAt(0), 3)
    tones[nth] = Array.from(TONES, (_, step) => TONES[step < HUES.length ? (from + step) % HUES.length : step]).find(tone => !taken.has(tone)) ?? TONES[from % TONES.length]
  }
  return made = [0, ...tones.map(tone => tone ?? HUES[0])]
}
