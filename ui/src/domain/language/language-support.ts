import type { HeardFigure, LanguageSupport } from '../../generated/contracts'
import { messageKey } from '../localization'

type Say = (key: string, vars?: Record<string, string | number>) => string

const LEVELS: Record<LanguageSupport['level'], string> = {
  full: messageKey('Full support'),
  partial: messageKey('Partial support'),
  text: messageKey('Text only'),
  unsupported: messageKey('Not supported'),
}

export function supportLevel(tr: Say, support: LanguageSupport): string {
  return tr(LEVELS[support.level])
}

/** What a published figure counted, and the share of it that was right. */
export function heardShare(tr: Say & { number: (value: number, options?: Intl.NumberFormatOptions) => string }, figure: HeardFigure): { counted: string; share: string } {
  const share = tr.number((100 - figure.wrong) / 100, { style: 'percent', maximumFractionDigits: 0 })
  return { counted: figure.characters ? tr('Characters understood') : tr('Words understood'), share: figure.atMost ? tr('{share} or more', { share }) : share }
}

/** What there is to say where nobody has published a figure. */
export function hearingLine(tr: Say, support: LanguageSupport): string | null {
  if (support.hears === 'no') return tr('Does not hear this language. Type, build or pick.')
  return support.heard.length ? null : tr('Hears you. No published figures.')
}

export function voiceLine(tr: Say, support: LanguageSupport): string {
  return support.speaksWith ? tr('It reads aloud.') : tr('There is no voice that reads aloud.')
}
