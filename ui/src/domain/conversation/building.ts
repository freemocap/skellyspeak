import type { LineIdea, WordForm, WordForms, WordKind, WordsToBuild } from '../../generated/contracts'

/** When something happens, from what is over to what is still to come. */
export const TIMES = ['before', 'now', 'later'] as const satisfies readonly (keyof WordForms)[]
export type Time = (typeof TIMES)[number]

/** One of the forms of a word, by where it stands among them. */
export interface Turn { time: Time; nth: number }

/** A word where it lies in the line. Any of them can lie there more than once. */
export interface Placed {
  key: string
  /** Where it stands among the words there are, or null for a paper of one's own. */
  word: number | null
  /** What somebody has written on that. */
  own: string
  /** The form that was chosen for it. Without one it lies there as it lay in the tray. */
  turn: Turn | null
  /** It goes on without a pause after it, although one would be usual here. */
  flowing: boolean
}

const KINDS: readonly WordKind[] = ['phrase', 'doing', 'thing', 'quality', 'small']
const FIRST = /\p{L}/u
/** Stands where a word is still missing. */
export const OPEN = '…'

/** The words by what they are good for, with where each of them stands. */
export const sorted = ({ words }: WordsToBuild): { kind: WordKind; words: number[] }[] =>
  KINDS.map(kind => ({ kind, words: words.flatMap((word, at) => word.kind === kind ? [at] : []) })).filter(({ words }) => words.length)

/** The times a word can be turned to. A word that never changes has none. */
export const timesOf = (forms: WordForms | null): readonly Time[] => forms ? TIMES.filter(time => forms[time].length) : []

/** What a word looks like where it lies. */
export function shown({ words }: WordsToBuild, { word, turn, own }: Placed): WordForm {
  if (word === null) return { text: own.trim() || OPEN, romanized: null, meaning: '' }
  return (turn && words[word].forms?.[turn.time][turn.nth]) ?? words[word]
}

/** Whether there is something to send, with nothing missing. */
export const finished = (line: readonly Placed[]): boolean => line.length > 0 && line.every(({ word, own }) => word !== null || own.trim() !== '')

/** Which of its forms that is, or null as long as they are not there. */
export function turned({ words }: WordsToBuild, { word, turn }: Placed): Turn | null {
  if (turn || word === null) return turn
  const nth = words[word].forms?.now.findIndex(({ text }) => text === words[word].text) ?? -1
  return nth < 0 ? null : { time: 'now', nth }
}

/** Whether there is a pause after the word at this place, or null where nobody would make one. What people say
 * by itself is set off from the rest, and that can be changed: "no, I want" and "I don't want" can be the same words. */
export function pauseAfter({ words, marks }: WordsToBuild, line: readonly Placed[], at: number): boolean | null {
  const next = line[at + 1]
  if (!next || !marks.pause) return null
  return [line[at], next].some(({ word }) => word !== null && words[word].kind === 'phrase') ? !line[at].flowing : null
}

/** What stands before and after the words. */
export function around({ marks }: WordsToBuild, asks: boolean): [before: string, after: string] {
  const [before = '', after = ''] = (asks ? marks.asks : marks.says).split(OPEN)
  return [before, after]
}

/** The line as it is sent, with the marks that belong to it. `lang` decides what a capital looks like. */
export function spoken(words: WordsToBuild, line: readonly Placed[], asks: boolean, lang?: string): string {
  const gap = words.spaced ? ' ' : ''
  const text = line.map((placed, at) => {
    const { text } = shown(words, placed)
    if (at === line.length - 1) return text
    return pauseAfter(words, line, at) ? text + words.marks.pause + gap : text + (placed.word !== null && words.words[placed.word].joined ? '' : gap)
  }).join('')
  const [before, after] = around(words, asks)
  return before + text.replace(FIRST, first => first.toLocaleUpperCase(lang)) + after
}

/** A text as it is compared: without marks, capitals and punctuation. */
export const plain = (text: string): string => text.normalize('NFD').replace(/[^\p{L}\p{N}]/gu, '').toLocaleLowerCase()

/** The ideas that these words are enough for, in the forms that are there by now. What only the learner knows is
 * left open in some of them, and is theirs to write. */
export function possible({ words, ideas }: WordsToBuild): LineIdea[] {
  const pieces = [...new Set(words.flatMap(({ text, forms }) => [text, ...TIMES.flatMap(time => forms?.[time].map(form => form.text) ?? [])]).map(plain))].filter(Boolean)
  const made = (line: string) => {
    const reached = new Set([0])
    for (let at = 0; at < line.length; at++) if (reached.has(at)) for (const piece of pieces) if (line.startsWith(piece, at)) reached.add(at + piece.length)
    return reached.has(line.length)
  }
  return ideas.filter(({ text }) => plain(text) !== '' && text.split(OPEN).map(plain).every(made))
}

/** Whether a line says exactly what somebody had in mind, with anything of their own where that is left open. */
export function says(words: WordsToBuild, line: readonly Placed[], { text }: LineIdea): boolean {
  if (!finished(line)) return false
  const said = plain(line.map(placed => shown(words, placed).text).join('')), [before, ...after] = text.split(OPEN).map(plain)
  if (!after.length) return said === before
  const end = after.join('')
  return said.startsWith(before) && said.endsWith(end) && said.length > before.length + end.length
}
