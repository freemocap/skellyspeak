import { color, type Color } from '../art/palette'

/** The colors languages glow in on the globe. A language keeps its own as long as nobody next to it on the
 * list has taken it. */
const INKS = ['ff9d3d', '35d3ae', 'ff6f86', '6f9bff', 'ffd84a', 'c784ff', '8fe05a', 'ff8fd0', '4fd0ff', 'e0a070'] as const
const FIRST: Readonly<Record<string, number>> = { es: 0, ar: 1, en: 2, fr: 3, de: 4, pt: 6, it: 6, zh: 4, yue: 8, ja: 7, ko: 5, hi: 0, ru: 5 }

export interface Ink { css: string; tone: Color }
const ink = (nth: number): Ink => ({ css: `#${INKS[nth]}`, tone: color(INKS[nth]) })

export function inksFor(codes: readonly string[]): Map<string, Ink> {
  const taken = new Set<number>()
  return new Map(codes.map(code => {
    let nth = FIRST[code] ?? [...code].reduce((sum, letter) => sum * 7 + letter.charCodeAt(0), 3) % INKS.length
    while (taken.has(nth) && taken.size < INKS.length) nth = (nth + 1) % INKS.length
    taken.add(nth)
    return [code, ink(nth)]
  }))
}
