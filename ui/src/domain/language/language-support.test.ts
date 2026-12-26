import { expect, it } from 'vitest'
import type { LanguageSupport } from '../../generated/contracts'
import { t } from '../localization'
import { hearingLine, supportLevel, voiceLine } from './language-support'

const tr = (key: string, vars?: Record<string, string | number>) => t('english', key, vars)
const support = (change: Partial<LanguageSupport>): LanguageSupport => ({ level: 'full', hears: 'well', misheard: 2.8, speaks: true, writes: true, ...change })

it.each([
  [support({}), 'Full support', 'The app hears you well: about 3 of 100 words come out wrong.', 'It reads aloud.'],
  // Nobody is told that nothing at all goes wrong.
  [support({ misheard: 0.2 }), 'Full support', 'The app hears you well: about 1 of 100 words come out wrong.', 'It reads aloud.'],
  [support({ level: 'partial', hears: 'unrated', misheard: null }), 'Partial support', 'The app hears you. Nobody has published how well.', 'It reads aloud.'],
  [support({ level: 'text', hears: 'no', misheard: null, speaks: false }), 'Text only', 'The app does not hear this language. You type, build or pick your answers.', 'There is no voice that reads aloud.'],
  [support({ level: 'unsupported', hears: 'no', misheard: null, speaks: false, writes: false }), 'Not supported', 'The app does not hear this language. You type, build or pick your answers.', 'There is no voice that reads aloud.'],
])('says what works in a language', (known, level, hearing, voice) => {
  expect([supportLevel(tr, known), hearingLine(tr, known), voiceLine(tr, known)]).toEqual([level, hearing, voice])
})
