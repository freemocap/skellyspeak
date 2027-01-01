import type { LanguageSupport } from '../../generated/contracts'
import { WIKIPEDIAS } from '../links'
import type { UiLang } from '../localization'

/** What the map says about the languages on it, and which of them the app teaches. */

export interface MapLanguage {
  code: string
  name: string
  /** What its speakers call it. */
  own: string
  /** Its name in the languages of the interface, as far as there is one. */
  names: Record<string, string | undefined>
  /** How far the services behind the app know it, and who says so; worked out in `native/src/configuration/support.rs`. */
  support: LanguageSupport
  speakers: number | null
  family: string[]
  /** Its closest relatives on the map, by their codes. */
  kin: string[]
  script: string[]
  /** What is worth knowing before the first word; each stands for one sentence. */
  remarkable: string[]
  /** The same shown in the language itself: what is said, that in Latin letters, and what it means. */
  examples: Record<string, [text: string, romanized: string | null, means: string | null][] | undefined>
  wikipedia: Record<string, string | undefined> & { english: string }
}

/** The app's own languages, by the code each has on the map. */
const TAUGHT: Readonly<Record<string, string>> = {
  es: 'spanish', ar: 'arabic', en: 'english', fr: 'french', de: 'german', it: 'italian', pt: 'portuguese', ja: 'japanese', ko: 'korean', zh: 'mandarin', yue: 'cantonese',
  el: 'greek', ga: 'irish', hi: 'hindi', ml: 'malayalam', id: 'indonesian', th: 'thai', tr: 'turkish', vi: 'vietnamese', uk: 'ukrainian', ru: 'russian', bn: 'bengali', ur: 'urdu',
  pl: 'polish', cs: 'czech', sk: 'slovak', hr: 'bosnian-croatian-serbian', nl: 'dutch', sv: 'swedish', no: 'norwegian', da: 'danish', is: 'icelandic', ro: 'romanian', ca: 'catalan', gl: 'galician', ms: 'malay',
  hu: 'hungarian', fi: 'finnish', et: 'estonian', lv: 'latvian', bg: 'bulgarian', mk: 'macedonian', be: 'belarusian', kn: 'kannada',
  mr: 'marathi', fa: 'persian', fil: 'tagalog', ne: 'nepali', sw: 'swahili', kk: 'kazakh', hy: 'armenian', lt: 'lithuanian', ka: 'georgian', mt: 'maltese',
}
const CODES = new Map(Object.entries(TAUGHT).map(([code, language]) => [language, code]))

/** The language of the app that goes by this code on the map, if it teaches it. */
export const taughtBy = (code: string): string | null => TAUGHT[code] ?? null
/** The code on the map of a language of the app. */
export const codeOf = (language: string): string | null => CODES.get(language) ?? null

let read: Promise<ReadonlyMap<string, MapLanguage>> | null = null
/** Reads all of them, once and only when somebody looks. */
export function mapLanguages(): Promise<ReadonlyMap<string, MapLanguage>> {
  read ??= Promise.all([import('./languages.json'), import('../../generated/language-support.json')]).then(([{ default: all }, { default: known }]) => {
    const support = known as Record<string, unknown> as Record<string, LanguageSupport>
    return new Map((all as unknown as Omit<MapLanguage, 'support'>[]).map(one => [one.code, { ...one, support: support[one.code] }]))
  }).catch((error: unknown) => { read = null; throw error })
  return read
}

/** What to call it for somebody who reads the app in `locale`. */
export const nameIn = (one: MapLanguage, locale: UiLang): string => one.names[locale] ?? one.name

/** Its article: in the language somebody reads the app in, or else in English. */
export function articleOn(one: MapLanguage, locale: UiLang): string {
  const own = one.wikipedia[locale]
  const title = own ?? one.wikipedia.english
  return `https://${own ? WIKIPEDIAS[locale] ?? 'en' : 'en'}.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`
}

/** Finds languages by any of their names, whatever marks are left out, the best match first. */
export function findLanguages(all: Iterable<MapLanguage>, wanted: string): MapLanguage[] {
  const plain = (text: string) => text.normalize('NFKD').replace(/\p{M}/gu, '').toLocaleLowerCase()
  const word = plain(wanted.trim())
  if (!word) return [...all]
  const rank = (one: MapLanguage) => Math.min(...[one.own, one.name, ...Object.values(one.names)].filter(name => name !== undefined).map(name => { const at = plain(name).indexOf(word); return at < 0 ? Infinity : at === 0 ? 0 : 1 }))
  return [...all].map(one => ({ one, at: rank(one) })).filter(({ at }) => at < Infinity).sort((a, b) => a.at - b.at || (b.one.speakers ?? 0) - (a.one.speakers ?? 0)).map(({ one }) => one)
}
