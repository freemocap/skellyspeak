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
  /** What the learner can take leave with. */
  leaving: readonly Phrase[]
  /** What villagers say first to somebody who is only beginning, by the scene it begins. */
  openers: readonly { id: string; text: string }[]
  /** Any phrase by its id. */
  phrase: (id: string) => Phrase | undefined
  /** What the shop's goods are called, by item id. */
  goods: Readonly<Record<string, PhrasebookLine>>
  /** The same where somebody asks for one: many languages change the word then. */
  asked: Readonly<Record<string, PhrasebookLine>>
  /** What stands in people's rooms, by its id there. */
  things: Readonly<Record<string, Phrase>>
}

/** One line, with what it means in the language of the interface. */
export interface Phrase extends PhrasebookLine { id: string; meaning: string }

/** Marks where the learner's own word goes. */
const GAP = '…'

/** Null for a language nobody has written the first words of yet. */
export function phrasesFor(book: Phrasebook, languageId: string, varietyId: string): LocalPhrases | null {
  const language = book.languages[languageId]
  if (!language) return null
  const own = language.varieties[varietyId]
  const lines = { ...language.lines, ...own?.lines }
  const phrases = book.phrases.map(({ id, group, meaning }) => ({ group, phrase: { id, meaning, ...lines[id] } }))
  const phrase = (wanted: string) => phrases.find(({ phrase }) => phrase.id === wanted)?.phrase
  const openers = { ...language.openers, ...own?.openers }
  const goods = { ...language.goods, ...own?.goods }
  // Where a variety has another word for a thing, the forms of the usual word are not its own.
  const usual = Object.entries(language.asked ?? {}).filter(([id]) => !own?.goods?.[id])
  return {
    notes: [...language.notes, ...(own?.notes ?? [])],
    groups: book.groups.map(({ id, label }) => ({ id, label, phrases: phrases.filter(({ group }) => group === id).map(({ phrase }) => phrase) })),
    welcome: phrase(book.welcome)!,
    farewell: lines[book.farewell],
    leaving: book.suggestions.leaving.map(id => phrase(id)!),
    openers: book.openers.map(({ id }) => ({ id, text: openers[id].text })),
    phrase,
    goods,
    asked: { ...goods, ...Object.fromEntries(usual), ...own?.asked },
    things: Object.fromEntries(book.things.map(({ id, meaning }) => [id, { id, meaning, ...language.things[id], ...own?.things[id] }])),
  }
}

/** A phrase with a gap in it, and something from the shop in the gap. */
function filled(book: Phrasebook, languageId: string, varietyId: string, phraseId: string, itemId: string, form: 'goods' | 'asked'): PhrasebookLine | null {
  const phrases = phrasesFor(book, languageId, varietyId)
  const [phrase, thing] = [phrases?.phrase(phraseId), phrases?.[form][itemId]]
  if (!phrase || !thing) return null
  const put = (into: string, what: string) => { const whole = into.replace(GAP, what); return whole.charAt(0).toLocaleUpperCase() + whole.slice(1) }
  return { text: put(phrase.text, thing.text), romanized: phrase.romanized && thing.romanized ? phrase.romanized.replace(GAP, thing.romanized) : null }
}
/** The sentence that asks for something from the shop, as people here would say it. */
export const asking = (book: Phrasebook, languageId: string, varietyId: string, itemId: string): PhrasebookLine | null => filled(book, languageId, varietyId, book.request, itemId, 'asked')
/** The one that hands something over. */
export const offering = (book: Phrasebook, languageId: string, varietyId: string, itemId: string): PhrasebookLine | null => filled(book, languageId, varietyId, book.offer, itemId, 'goods')

export const hasGap = (text: string): boolean => text.includes(GAP)

/** A line as somebody would say it aloud, without the mark for a missing word. */
export const aloud = (text: string): string => text.replace(new RegExp(`\\s*${GAP}`), '').trim()

/** A line as it goes into the message being written: what is missing at its end is
 * where the learner writes on. */
export const toWrite = (text: string): string => text.endsWith(GAP) ? text.slice(0, -GAP.length) : text
