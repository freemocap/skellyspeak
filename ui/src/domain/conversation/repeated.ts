import { OPEN, plain } from './building'

/** How much of a line has to be there. Speech recognition writes down what it has understood, which is seldom all of a
 * line that somebody says for the first time. */
const ENOUGH = 0.7

/** How many letters change between two texts. */
function changes(one: readonly string[], other: readonly string[]): number {
  let before = other.map((_, at) => at + 1)
  one.forEach((letter, row) => {
    let corner = row, last = row + 1
    before = other.map((next, at) => {
      last = Math.min(corner + Number(letter !== next), before[at] + 1, last + 1)
      corner = before[at]
      return last
    })
  })
  return before.at(-1) ?? one.length
}

/** From 0, when nothing is the same, to 1. */
const alike = (one: readonly string[], other: readonly string[]): number => one.length + other.length === 0 ? 1 : 1 - changes(one, other) / Math.max(one.length, other.length)

/** How much of a line somebody has said. What it leaves open can be anything, as long as it is something. */
function said(text: readonly string[], line: string): number {
  const [before, ...rest] = line.split(OPEN).map(part => [...plain(part)]), after = rest.flat()
  if (!rest.length) return alike(text, before)
  if (text.length <= before.length + after.length) return 0
  return Math.min(alike(text.slice(0, before.length), before), alike(text.slice(text.length - after.length), after))
}

/** Which of these lines somebody has said after, or null when the words are their own. */
export function repeated(text: string, lines: readonly string[]): string | null {
  const letters = [...plain(text)]
  if (!letters.length) return null
  const nearest = lines.map(line => ({ line, much: said(letters, line) })).sort((one, other) => other.much - one.much).at(0)
  return nearest && nearest.much >= ENOUGH ? nearest.line : null
}
