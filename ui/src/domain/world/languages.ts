import { WIKIPEDIAS, type FIGURES_BY } from '../links'
import type { UiLang } from '../localization'

/** What the map says about the languages on it, and which of them the app teaches. */

export interface MapLanguage {
  code: string
  name: string
  /** What its speakers call it. */
  own: string
  /** Its name in the languages of the interface, as far as there is one. */
  names: Record<string, string | undefined>
  /** How far the services behind the app know it; see `native/src/configuration/support.rs`. */
  level: 'full' | 'partial' | 'text' | 'unsupported'
  speakers: number | null
  family: string[]
  /** Its closest relatives on the map, by their codes. */
  kin: string[]
  script: string[]
  /** What is worth knowing before the first word; each stands for one sentence. */
  remarkable: string[]
  /** The same shown in the language itself: what is said, that in Latin letters, and what it means. */
  examples: Record<string, [text: string, romanized: string | null, means: string | null][] | undefined>
  /** What the makers of the services behind the app publish about it, and nothing else. Of 100 words so many come out
   * wrong, or at `most` so many; which voices are listed for it; and whether the model that writes is. */
  hears: { wrong: number; by: keyof typeof FIGURES_BY; most: boolean } | null
  speaks: keyof typeof FIGURES_BY | null
  writes: boolean
  wikipedia: Record<string, string | undefined> & { english: string }
}

/** The app's own languages, by the code each has on the map. */
const TAUGHT: Readonly<Record<string, string>> = {
  es: 'spanish', ar: 'arabic', en: 'english', fr: 'french', de: 'german', it: 'italian', pt: 'portuguese', ja: 'japanese', ko: 'korean', zh: 'mandarin', yue: 'cantonese',
  el: 'greek', ga: 'irish', hi: 'hindi', ml: 'malayalam', id: 'indonesian', th: 'thai', tr: 'turkish', vi: 'vietnamese', uk: 'ukrainian', ru: 'russian', bn: 'bengali', ur: 'urdu',
  pl: 'polish', cs: 'czech', sk: 'slovak', hr: 'bosnian-croatian-serbian', nl: 'dutch', sv: 'swedish', no: 'norwegian', da: 'danish', is: 'icelandic', ro: 'romanian', ca: 'catalan', gl: 'galician', ms: 'malay',
  hu: 'hungarian', fi: 'finnish', et: 'estonian', lv: 'latvian', bg: 'bulgarian', mk: 'macedonian', be: 'belarusian', kn: 'kannada',
}
const CODES = new Map(Object.entries(TAUGHT).map(([code, language]) => [language, code]))

/** The language of the app that goes by this code on the map, if it teaches it. */
export const taughtBy = (code: string): string | null => TAUGHT[code] ?? null
/** The code on the map of a language of the app. */
export const codeOf = (language: string): string | null => CODES.get(language) ?? null

let read: Promise<ReadonlyMap<string, MapLanguage>> | null = null
/** Reads all of them, once and only when somebody looks. */
export function mapLanguages(): Promise<ReadonlyMap<string, MapLanguage>> {
  read ??= import('./languages.json').then(({ default: all }) => new Map((all as unknown as MapLanguage[]).map(one => [one.code, one]))).catch((error: unknown) => { read = null; throw error })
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
