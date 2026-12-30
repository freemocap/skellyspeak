import { expect, it } from 'vitest'
import type { AudioInspection, InspectionWordTiming } from '../../../generated/contracts'
import { inOneGo, marksOf, withoutWords } from './pictures'

const timing = (...words: string[]): InspectionWordTiming => ({ status: 'available', reason: null, unsupported: [], words: words.map((word, index) => ({ index, word, start: index, end: index + 0.8, providerStart: index, providerEnd: index + 0.8, clipped: false })) })
const wordsOf = (text: string, parts: readonly string[]) => { let from = 0; return parts.map(part => { const start = text.indexOf(part, from); from = start + part.length; return { start, end: from } }) }

it('marks each word of the picture with what became of it in the line', () => {
  const text = '¿Te gusta la comida, la de aquí?', line = { text, words: wordsOf(text, ['Te', 'gusta', 'la', 'comida', 'la', 'de', 'aquí']) }
  expect(marksOf(line, timing('Te', 'gusta', 'la', 'comida', 'la', 'de', 'aquí'), ['came', 'nearly', 'missed', 'came', 'came', 'missed', 'came']))
    .toEqual(['same', 'unknown', 'missing', 'same', 'same', 'missing', 'same'])
  // One that is not in the line belongs to nothing.
  expect(marksOf(line, timing('Te', 'otra', 'gusta'), ['came', 'came'])).toEqual(['same', 'unknown', 'same'])
})

it('finds the parts of a line that has no spaces between its words', () => {
  const text = '我想喝咖啡。', line = { text, words: wordsOf(text, ['我想', '喝咖', '啡']) }
  expect(marksOf(line, timing('我', '想', '喝', '咖', '啡'), ['came', 'missed', 'came'])).toEqual(['same', 'same', 'missing', 'missing', 'same'])
})

it('hides the words that are covered, and leaves where they are said', () => {
  const text = 'Uno dos tres', line = { text, words: wordsOf(text, ['Uno', 'dos', 'tres']) }, shown = withoutWords(line, timing('Uno', 'dos', 'tres'), word => word === 1)
  expect(shown.words.map(({ word, start }) => [word, start])).toEqual([['Uno', 0], ['•••', 1], ['tres', 2]])
})

it('puts recordings one after the other', () => {
  const part = (duration: number, word: string): AudioInspection => ({
    recordingId: word, duration, sampleRate: 16_000, owner: { kind: 'drillItem', id: word }, waveform: { binSeconds: 0.5, min: [0], max: [1] },
    spectrogram: { frameStartSeconds: [0, 0.5], bins: [[1], [2]], dbMin: -duration * 10, dbMax: 0 } as unknown as AudioInspection['spectrogram'],
    activity: { regions: [{ start: 0.1, end: 0.4 }], pauses: [] } as unknown as AudioInspection['activity'], wordTiming: { ...timing(word), words: timing(word).words },
  })
  const all = inOneGo([part(1, 'uno'), part(2, 'dos')])
  expect(all).toMatchObject({ duration: 3, waveform: { min: [0, 0] }, spectrogram: { frameStartSeconds: [0, 0.5, 1, 1.5], dbMin: -20 }, activity: { regions: [{ start: 0.1, end: 0.4 }, { start: 1.1, end: 1.4 }] } })
  expect(all.wordTiming.words.map(({ index, word, start }) => [index, word, start])).toEqual([[0, 'uno', 0], [1, 'dos', 1]])
  expect(() => inOneGo([])).toThrow()
})
