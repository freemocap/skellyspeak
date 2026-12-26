import type { LanguageSupport } from '../../generated/contracts'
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

/** How well speech recognition gets this language, by its maker's own figures. */
export function hearingLine(tr: Say, support: LanguageSupport): string {
  const wrong = Math.max(1, Math.round(support.misheard ?? 0))
  if (support.hears === 'well') return tr('The app hears you well: about {value0} of 100 words come out wrong.', { value0: wrong })
  if (support.hears === 'poorly') return tr('The app often mishears you: about {value0} of 100 words come out wrong.', { value0: wrong })
  if (support.hears === 'unrated') return tr('The app hears you. Nobody has published how well.')
  return tr('The app does not hear this language. You type, build or pick your answers.')
}

export function voiceLine(tr: Say, support: LanguageSupport): string {
  return support.speaks ? tr('It reads aloud.') : tr('There is no voice that reads aloud.')
}
