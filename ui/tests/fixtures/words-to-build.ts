import type { WordForm, WordForms, WordKind, WordsToBuild, WordToBuild } from '../../src/generated/contracts'

/** One word as a line of text, the way the model writes it: "quiero | I want", with " > " before the forms it has now,
 * " < " before those for what is over and " >> " before those for what is still to come, one after the other with " · ".
 * In another writing the reading stands in the middle: "بِدِّي | biddī | I want". A hyphen joins it to the next word. */
export type Entry = string

const form = (entry: string): WordForm => {
  const parts = entry.split('|').map(part => part.trim())
  return { text: parts[0], romanized: parts.length > 2 ? parts[1] : null, meaning: parts.at(-1)! }
}
const NONE: WordForms = { now: [], before: [], later: [] }

/** `coming` are words whose forms are not there yet. */
export function word(kind: WordKind, entry: Entry, coming = false): WordToBuild {
  const forms = { ...NONE }
  const [own, ...rest] = entry.split(/ (?=(?:>>|>|<) )/)
  for (const part of rest) {
    const [, sign, all] = /^(>>|>|<) (.*)$/s.exec(part)!
    forms[({ '>': 'now', '<': 'before', '>>': 'later' } as const)[sign as '>']] = all.split(' · ').map(form)
  }
  const { text, romanized, meaning } = form(own), joined = text.endsWith('-')
  return { kind, text: joined ? text.slice(0, -1) : text, romanized, meaning, joined, forms: coming ? null : forms }
}

export function wordsToBuild({ marks: [says, asks, pause], ideas, spaced = true, ...kinds }: Record<WordKind, readonly Entry[]> & {
  marks: readonly [says: string, asks: string, pause: string]
  ideas: readonly Entry[]
  spaced?: boolean
}): WordsToBuild {
  return {
    spaced, marks: { says, asks, pause }, ideas: ideas.map(idea => { const { text, meaning } = form(idea); return { text, meaning } }),
    words: (['doing', 'thing', 'quality', 'small', 'phrase'] as const).flatMap(kind => kinds[kind].map(entry => word(kind, entry))),
  }
}

/** What somebody gets at a level, first without the forms and then with them. For whoever has just begun a verb lies there
 * as "I want", and for everybody else as "to want". */
export function wordsAt(words: WordsToBuild, difficulty: string): { first: WordsToBuild; whole: WordsToBuild } {
  const own = (word: WordToBuild): WordToBuild => difficulty === 'absolute_zero' && word.kind === 'doing' ? { ...word, ...word.forms?.now[0] } : word
  const whole = { ...words, words: words.words.map(own) }
  return { whole, first: { ...whole, words: whole.words.map(word => word.kind === 'phrase' ? word : { ...word, forms: null }) } }
}
