import type { Phrasebook, PhrasebookLine } from '../../generated/contracts'

/** The first words of a language, as one of its varieties says them. */
export interface LocalPhrases {
  /** What to know about the language before the first word. Interface text. */
  notes: readonly string[]
  groups: readonly { id: string; label: string; phrases: readonly Phrase[] }[]
  /** What makes somebody new welcome. */
  welcome: Phrase
  /** What villagers say as the learner leaves. */
  farewell: PhrasebookLine
  /** What they say when they are given something. */
  thanks: Phrase
  /** What villagers say first to somebody who is only beginning, with what answers it. */
  openers: readonly { id: string; text: string; answers: readonly Phrase[] }[]
  /** For when somebody cannot follow. */
  lost: readonly Phrase[]
  /** What the shop's goods are called, by item id. */
  goods: Readonly<Record<string, PhrasebookLine>>
}

/** One line, with what it means in the language of the interface. */
export interface Phrase extends PhrasebookLine { id: string; meaning: string }

/** Marks where the learner's own word goes. */
const GAP = '…'
const LOST = ['dont-understand', 'say-again', 'slowly']

/** The letters of a line. Vowel marks, capitals, spacing and punctuation may be written
 * differently without anything else having been said. */
const letters = (text: string): string => text.normalize('NFD').replace(/[\p{M}\p{P}\p{White_Space}]/gu, '').toLowerCase()

const OFFERS = 'choosing'

/** What could be said to a line: the answers written for it where it is a first line, or else the
 * choices it names, when it names more than one. Null when neither is known. */
export function answersTo(phrases: LocalPhrases, said: string): readonly Phrase[] | null {
  const heard = letters(said)
  const written = phrases.openers.find(opener => letters(opener.text) === heard)
  if (written) return written.answers
  const words = said.split(/\s+/).map(letters)
  const offered = phrases.groups.find(({ id }) => id === OFFERS)?.phrases.filter(phrase => [phrase.text, ...phrase.also].some(form => {
    const parts = form.split(/\s+/).map(letters)
    return words.some((_, at) => parts.every((part, next) => words[at + next] === part))
  })) ?? []
  return offered.length > 1 ? offered : null
}

/** Null for a language nobody has written the first words of yet. */
export function phrasesFor(book: Phrasebook, languageId: string, varietyId: string): LocalPhrases | null {
  const language = book.languages[languageId]
  if (!language) return null
  const own = language.varieties[varietyId]
  const lines = { ...language.lines, ...own?.lines }
  const phrases = book.phrases.map(({ id, group, meaning }) => ({ group, phrase: { id, meaning, ...lines[id] } }))
  const phrase = (wanted: string): Phrase => phrases.find(({ phrase }) => phrase.id === wanted)!.phrase
  const openers = { ...language.openers, ...own?.openers }
  return {
    notes: [...language.notes, ...(own?.notes ?? [])],
    groups: book.groups.map(({ id, label }) => ({ id, label, phrases: phrases.filter(({ group }) => group === id).map(({ phrase }) => phrase) })),
    welcome: phrase(book.welcome),
    farewell: lines[book.farewell],
    thanks: phrase(book.thanks),
    openers: book.openers.map(({ id, answers }) => ({ id, text: openers[id].text, answers: answers.map(phrase) })),
    lost: LOST.map(phrase),
    goods: { ...language.goods, ...own?.goods },
  }
}

/** The sentence that asks for something from the shop, as people here would say it. */
export function asking(book: Phrasebook, languageId: string, varietyId: string, itemId: string): PhrasebookLine | null {
  const phrases = phrasesFor(book, languageId, varietyId)
  const request = phrases?.groups.flatMap(group => group.phrases).find(phrase => phrase.id === book.request)
  const wanted = phrases?.goods[itemId]
  if (!request || !wanted) return null
  return {
    text: request.text.replace(GAP, wanted.text),
    romanized: request.romanized && wanted.romanized ? request.romanized.replace(GAP, wanted.romanized) : null,
    also: [],
  }
}

export const hasGap = (text: string): boolean => text.includes(GAP)

/** A line as somebody would say it aloud, without the mark for a missing word. */
export const aloud = (text: string): string => text.replace(new RegExp(`\\s*${GAP}`), '').trim()

/** A line as it goes into the message being written: what is missing at its end is
 * where the learner writes on. */
export const toWrite = (text: string): string => text.endsWith(GAP) ? text.slice(0, -GAP.length) : text
