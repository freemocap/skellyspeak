import { babel, secondIn, type Babel } from '../../../domain/world/tongues'
import { color, mix, type Color } from '../art/palette'
import { inksFor } from './inks'

/** A color for every language there is, so that none has the same one as its neighbors. */

const HUES = ['ff9d3d', '35d3ae', 'ff6f86', '6f9bff', 'ffd84a', 'c784ff', '8fe05a', 'ff8fd0', '4fd0ff', 'e0a070', 'd8e27a', '7ee0c8', 'b39ddb', 'ff7a50'].map(tone => color(tone))
const TONES: readonly Color[] = [...HUES, ...HUES.map(tone => mix(tone, color('2a1c45'), 0.28)), ...HUES.map(tone => mix(tone, color('ffffff'), 0.34))]

interface Neighbors { beside: readonly ReadonlySet<number>[]; /** Those with the most land first. */ order: readonly number[] }
let met: Neighbors | null = null
/** Which languages lie beside each other, by their places in `codes`. */
function neighbors(): Neighbors {
  if (met) return met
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
  return met = { beside, order: [...codes.keys()].sort((a, b) => land[b] - land[a]) }
}

let made: { own: string; inks: readonly Color[] } | null = null
/** By the numbers of `babel()`, which begin at one. The learner's `own` have the colors that they have everywhere else, and
 * all others go around those. */
export function babelInks(own: readonly string[]): readonly Color[] {
  const key = own.join(' ')
  if (made?.own === key) return made.inks
  const { codes } = babel(), { beside, order } = neighbors(), mine = inksFor(own)
  const tones: (Color | undefined)[] = codes.map(code => mine.get(code)?.tone)
  for (const nth of order) {
    if (tones[nth] !== undefined) continue
    const taken = new Set([...beside[nth]].map(other => tones[other]))
    const from = [...codes[nth]].reduce((sum, letter) => sum * 7 + letter.charCodeAt(0), 3)
    tones[nth] = Array.from(TONES, (_, step) => TONES[step < HUES.length ? (from + step) % HUES.length : step]).find(tone => !taken.has(tone)) ?? TONES[from % TONES.length]
  }
  made = { own: key, inks: [0, ...tones.map(tone => tone ?? HUES[0])] }
  return made.inks
}
/** The one of a single language. */
export function inkOf(code: string, own: readonly string[]): Color {
  return inksFor(own).get(code)?.tone ?? (babelInks(own)[babel().codes.indexOf(code) + 1] || HUES[0])
}

/** Which language gives a dot of the map its color, by its number, or 0 for none. Where two are spoken, dots of both stand
 * side by side. Of those that are not `shown` there is nothing to be seen, also where one of the two is. */
export function dotOf(all: Babel, n: number, dither: number, shown: Uint8Array | null): number {
  const first = all.first[n]
  const one = all.share[n] / 255 + dither * 0.62 > 0.5 ? first : all.second[n] || first
  if (!shown || shown[one]) return one
  const second = secondIn(all, n)
  return shown[first] ? first : shown[second] ? second : 0
}

/** The numbers of some languages, as `dotOf()` asks for them. */
export function numbersOf(codes: ReadonlySet<string>): Uint8Array {
  return Uint8Array.from([0, ...babel().codes.map(code => codes.has(code) ? 1 : 0)])
}
