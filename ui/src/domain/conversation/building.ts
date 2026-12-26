import type { LinesToBuild, WordForm } from '../../generated/contracts'
import { seedFrom, sequence } from '../world/noise'

/** A word to put into a line. Which language it belongs to is nobody's business here: other forms are
 * whatever the language has, and whether there are spaces between words came with them. */
export interface Tile {
  id: string
  /** The one that belongs in its line first, then others of the same word. */
  forms: readonly WordForm[]
  /** What follows it stands right beside it, as after an apostrophe. */
  glued: boolean
}
/** A tile where it lies, with one of its forms on top. */
export interface Laid { tile: Tile; shown: number }

/** A text as it is compared: without marks, capitals and punctuation. */
const plain = (text: string): string => text.normalize('NFD').replace(/[^\p{L}\p{N}]/gu, '').toLocaleLowerCase()

/** The words of all lines, each as often as one line needs it, in an order that is the same every time
 * for the same `seed`. On top lies the right form where it should be easy, and otherwise any of them,
 * so that every word has to be looked at. */
export function deal({ lines }: LinesToBuild, seed: string, easy: boolean): Laid[] {
  const tiles = new Map<string, Tile>()
  for (const { pieces } of lines) {
    const met = new Map<string, number>()
    for (const { text, romanized, meaning, glued, others } of pieces) {
      const nth = met.get(text) ?? 0
      met.set(text, nth + 1)
      const id = `${text} ${nth}`
      if (!tiles.has(id)) tiles.set(id, { id, forms: [{ text, romanized, meaning }, ...others], glued })
    }
  }
  const next = sequence(seedFrom(seed))
  return [...tiles.values()].map(tile => ({ at: next(), tile }))
    .sort((a, b) => a.at - b.at)
    .map(({ tile }) => ({ tile, shown: easy ? 0 : Math.floor(next() * tile.forms.length) }))
}

const letters = /[\p{L}\p{N}]/u
const marks = /\p{M}/u

/** Where a word stands in a line, looking on from `from`. */
function find(line: string, word: string, from: number): [number, number] | null {
  const wanted = plain(word)
  let start = -1, met = '', at = from
  for (const letter of line.slice(from)) {
    const end = at + letter.length
    if (letters.test(letter) || (start >= 0 && marks.test(letter))) {
      if (start < 0) start = at
      if (met.length >= wanted.length && !marks.test(letter)) return met === wanted ? [start, at] : null
      met += plain(letter)
      if (!wanted.startsWith(met)) return null
    } else if (met === wanted && start >= 0) return [start, at]
    at = end
  }
  return met === wanted && start >= 0 ? [start, at] : null
}

const upper = (text: string) => { const first = letters.exec(text)?.[0]; return first !== undefined && first !== first.toLocaleLowerCase() }
const capital = (text: string) => text.replace(letters, first => first.toLocaleUpperCase())

/** One of the lines with the forms that were chosen in it, so that it keeps its marks. */
function turned(line: string, laid: readonly Laid[]): string | null {
  let text = '', from = 0
  for (const { tile: { forms }, shown } of laid) {
    const place = find(line, forms[0].text, from)
    if (!place) return null
    const [start, end] = place, stands = line.slice(start, end)
    text += line.slice(from, start) + (shown === 0 ? stands : upper(stands) && !upper(forms[0].text) ? capital(forms[shown].text) : forms[shown].text)
    from = end
  }
  return text + line.slice(from)
}

/** What was put together, as it is sent. */
export function spoken({ spaced, lines }: LinesToBuild, laid: readonly Laid[]): string {
  const whole = lines.find(({ pieces }) => pieces.length === laid.length && pieces.every(({ text }, at) => plain(text) === plain(laid[at].tile.forms[0].text)))
  const known = whole && turned(whole.text, laid)
  if (known) return known
  const text = laid.map(({ tile, shown }, at) => tile.forms[shown].text + (spaced && !tile.glued && at < laid.length - 1 ? ' ' : '')).join('')
  return lines.every(line => upper(line.text)) ? capital(text) : text
}
