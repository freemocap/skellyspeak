import { expect, it } from 'vitest'
import type { HeardFigure, LanguageSupport } from '../../generated/contracts'
import { formatNumber, t } from '../localization'
import { hearingLine, heardShare, supportLevel, voiceLine } from './language-support'

const tr = Object.assign((key: string, vars?: Record<string, string | number>) => t('english', key, vars), { number: (value: number, options?: Intl.NumberFormatOptions) => formatNumber('english', value, options) })
const figure = (change: Partial<HeardFigure> = {}): HeardFigure => ({ by: 'OpenAI', wrong: 2.8, independent: false, atMost: false, characters: false, ...change })
const support = (change: Partial<LanguageSupport>): LanguageSupport => ({ level: 'full', hears: 'well', hearsWith: 'whisper-large-v3', heard: [figure()], speaksWith: 'eleven_v4_turbo', writes: 'listed', ...change })

it.each([
  // A figure stands by itself, with whoever measured it.
  [support({}), 'Full support', null, 'It reads aloud.'],
  [support({ level: 'partial', hears: 'unrated', heard: [] }), 'Partial support', 'Hears you. No published figures.', 'It reads aloud.'],
  [support({ level: 'text', hears: 'no', hearsWith: null, heard: [], speaksWith: null }), 'Text only', 'Does not hear this language. Type, build or pick.', 'There is no voice that reads aloud.'],
  [support({ level: 'unsupported', hears: 'no', hearsWith: null, heard: [], speaksWith: null, writes: 'unknown' }), 'Not supported', 'Does not hear this language. Type, build or pick.', 'There is no voice that reads aloud.'],
])('says what works in a language', (known, level, hearing, voice) => {
  expect([supportLevel(tr, known), hearingLine(tr, known), voiceLine(tr, known)]).toEqual([level, hearing, voice])
})

it.each([
  [figure(), 'Words understood', '97%'],
  [figure({ wrong: 23, independent: true }), 'Words understood', '77%'],
  // The upper end of a class says no more than that.
  [figure({ wrong: 5, atMost: true }), 'Words understood', '95% or more'],
  [figure({ wrong: 3.1, characters: true }), 'Characters understood', '97%'],
])('says what a figure counted and how much of it was right', (one, counted, share) => {
  expect(heardShare(tr, one)).toEqual({ counted, share })
})
