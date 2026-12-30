import type { DrillComparison, WordComparison } from '../../generated/contracts'
import { readingWords } from './word-boundaries'

/** Some of a text, in UTF-16 units. */
export interface TextPart { start: number; end: number }
/** A word, and the text that it is a word of. That text is what says which word it is, and what it means there. */
export interface WordInText { text: string; part?: TextPart }

/** What the core compares: whatever stands between two spaces, as far as there is more to it than punctuation and marks. The
 * punctuation around it is no part of the word. */
const COMPARED = /[^\p{P}\p{M}\p{White_Space}!-/:-@\[-`{-~](?:\P{White_Space}*[^\p{P}\p{White_Space}!-/:-@\[-`{-~])?/gu

export function comparedParts(text: string): TextPart[] {
  return [...text.matchAll(COMPARED)].map(({ index, 0: word }) => ({ start: index, end: index + word.length }))
}

/** The words that were heard in a recording, in the text of it: each of them is looked for after the one before, and only where a word
 * begins and ends. Whatever does not stand there stays as it came. */
export function wordsInText(text: string, words: readonly string[]): WordInText[] {
  const all = readingWords(text), [starts, ends] = [new Set(all.map(({ start }) => start)), new Set(all.map(({ end }) => end))]
  let from = 0
  return words.map(raw => {
    const [own] = comparedParts(raw), word = own ? raw.slice(own.start, own.end) : ''
    for (let start = word ? text.indexOf(word, from) : -1; start >= 0; start = text.indexOf(word, start + 1)) if (starts.has(start) && ends.has(start + word.length)) {
      from = start + word.length
      return { text, part: { start, end: from } }
    }
    return { text: raw.trim() }
  })
}

export interface ComparedWord { kind: WordComparison['kind']; target: WordInText | null; transcript: WordInText | null }

/** The words of an attempt as they are written. They were compared without marks, capitals and punctuation
 * (native/src/drill/comparison.rs), and so they are no words to read or to look up: "estás" has become "estas" there. Each of them is
 * the next one in its text. If a text has other words than were compared, they stay as they came. */
export function comparedWords({ target, transcript, words }: Pick<DrillComparison, 'target' | 'transcript' | 'words'>): ComparedWord[] {
  const inText = (text: string, side: 'target' | 'transcript') => {
    const parts = comparedParts(text), known = parts.length === words.filter(word => word[side] !== null).length
    return (word: string): WordInText => known ? { text, part: parts.shift() } : { text: word }
  }
  const [wanted, said] = [inText(target, 'target'), inText(transcript, 'transcript')]
  return words.map(word => ({ kind: word.kind, target: word.target === null ? null : wanted(word.target), transcript: word.transcript === null ? null : said(word.transcript) }))
}
