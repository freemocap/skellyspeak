import { describe, expect, it } from 'vitest'
import type { WordComparison } from '../../generated/contracts'
import { comparedParts, comparedWords, wordsInText, type WordInText } from './text-part'

const written = ({ text, part }: WordInText) => part ? text.slice(part.start, part.end) : text
const words = (text: string) => comparedParts(text).map(part => written({ text, part }))
const same = (target: string, transcript = target): WordComparison => ({ kind: 'same', target, transcript, similarity: null })

describe('the words of a text that were compared', () => {
  it('stand between spaces, without the punctuation around them and with everything that is on their letters', () => {
    expect(words('¿Cómo estás, amigo?')).toEqual(['Cómo', 'estás', 'amigo'])
    expect(words('أَنَا مَبْسُوط. وَأَنْتَ؟')).toEqual(['أَنَا', 'مَبْسُوط', 'وَأَنْتَ'])
    expect(words("J'ai «faim» - très-très…")).toEqual(["J'ai", 'faim', 'très-très'])
    expect(words('cafe\u0301 a\u0301.')).toEqual(['cafe\u0301', 'a\u0301'])
  })
  it('are all of it where nobody writes spaces, and none where there is only punctuation', () => {
    expect(words('我想喝茶。')).toEqual(['我想喝茶'])
    expect(words(' … ?! \u0301 ')).toEqual([])
    expect(words('')).toEqual([])
  })
})

describe('the words that were heard in a recording', () => {
  it('are looked for one after the other, and only where a word begins and ends', () => {
    const text = 'La casa, ¿a ti te gusta la casa?'
    expect(wordsInText(text, ['La', ' casa,', 'a', 'casa', 'perro'])).toEqual([
      { text, part: { start: 0, end: 2 } }, { text, part: { start: 3, end: 7 } }, { text, part: { start: 10, end: 11 } }, { text, part: { start: 27, end: 31 } }, { text: 'perro' },
    ])
    expect(wordsInText('我想喝茶。', ['我', '喝茶']).map(written)).toEqual(['我', '喝茶'])
  })
  it('stay as they came where nobody knows the text, or a word is not to be read', () => {
    expect(wordsInText('', ['Hola', '•••'])).toEqual([{ text: 'Hola' }, { text: '•••' }])
  })
})

describe('the words of an attempt', () => {
  it('are those of the texts, one after the other, and not what was compared', () => {
    const compared = comparedWords({ target: '¿Cómo estás tú?', transcript: 'Como, ay, estás', words: [
      same('como'), { kind: 'extra', target: null, transcript: 'ay', similarity: null }, same('estas'), { kind: 'missing', target: 'tu', transcript: null, similarity: null },
    ] })
    expect(compared.map(({ kind, target, transcript }) => [kind, target && written(target), transcript && written(transcript)])).toEqual([
      ['same', 'Cómo', 'Como'], ['extra', null, 'ay'], ['same', 'estás', 'estás'], ['missing', 'tú', null],
    ])
    // The whole sentence says what each of them means.
    expect(compared[2].target).toEqual({ text: '¿Cómo estás tú?', part: { start: 6, end: 11 } })
  })
  it('stay as they came if the text has others', () => {
    const [first] = comparedWords({ target: 'uno dos', transcript: 'uno', words: [same('uno')] })
    expect(first).toEqual({ kind: 'same', target: { text: 'uno' }, transcript: { text: 'uno', part: { start: 0, end: 3 } } })
  })
})
