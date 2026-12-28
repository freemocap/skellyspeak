import { placeholders } from './messages'
export { validateLocales, messageKey } from './messages'
// English defines the message contract; an incomplete locale is an error, never an implicit English translation. The build
// checks all of them (tools/check-languages.ts), so the app only reads the one that is shown.
import type { Dict } from './dict'
export type UiLang = string
const files = import.meta.glob<Dict>('./locales/*.json', { import: 'default' })
/** The dictionaries that have been read. */
export const LOCALES: Record<string, Dict> = {}
const reading = new Map<string, Promise<void>>()

export const localeLoaded = (locale: string): boolean => Object.hasOwn(LOCALES, locale)
/** Reads the dictionary of an interface language, once. Nothing can be shown in it before that. */
export function loadLocale(value: string | null | undefined): Promise<void> {
  const locale = requireUiLocale(value)
  let own = reading.get(locale)
  if (!own) {
    own = files[`./locales/${locale}.json`]().then(dict => { LOCALES[locale] = dict })
    reading.set(locale, own)
    own.catch(() => reading.delete(locale))
  }
  return own
}

export function requireUiLocale(value: string | null | undefined): UiLang {
  // English is the explicit pre-settings startup locale only.
  const locale = value ?? 'english'
  if (!Object.hasOwn(UI_LOCALE_METADATA, locale)) throw new Error(`Missing UI locale: ${locale}`)
  return locale
}
/** Browser locale identifiers belong only at the formatting boundary. */
export const UI_LOCALE_METADATA: Record<string, { name: string; endonym: string; tag: string; direction: 'ltr' | 'rtl' }> = {
  english: { name: 'English', endonym: 'English', tag: 'en', direction: 'ltr' },
  spanish: { name: 'Spanish', endonym: 'Español', tag: 'es', direction: 'ltr' },
  arabic: { name: 'Arabic', endonym: 'العربية', tag: 'ar', direction: 'rtl' },
  mandarin: { name: 'Mandarin Chinese', endonym: '普通话（简体）', tag: 'zh-Hans', direction: 'ltr' },
  cantonese: { name: 'Cantonese', endonym: '廣東話', tag: 'yue-Hant-HK', direction: 'ltr' },
  french: { name: 'French', endonym: 'Français', tag: 'fr', direction: 'ltr' },
  german: { name: 'German', endonym: 'Deutsch', tag: 'de', direction: 'ltr' },
  portuguese: { name: 'Portuguese', endonym: 'Português', tag: 'pt', direction: 'ltr' },
}
export function browserLocale(lang: UiLang): string {
  const id = requireUiLocale(lang)
  const metadata = UI_LOCALE_METADATA[id]
  if (!metadata) throw new Error(`Missing browser locale mapping: ${id}`)
  return metadata.tag
}
/** Before any language is known, what went wrong at the start is still told in English, whose messages are their own keys. */
const ENGLISH: Dict = {}
function dictionary(locale: UiLang): Dict {
  if (Object.hasOwn(LOCALES, locale)) return LOCALES[locale]
  if (locale === 'english') return ENGLISH
  throw new Error(`The interface language was not read yet: ${locale}`)
}
/** Authored proper names need not be keys in the interface message catalog. */
export function translatedName(lang: UiLang, name: string): string {
  return Object.hasOwn(dictionary(requireUiLocale(lang)), name) ? t(lang, name) : name
}
/** Authored scene titles may be localized catalog keys or dynamic templates (e.g. wilderness travelers). */
export function translatedScene(lang: UiLang, scene: string, vars: Record<string, string | number> = {}): string {
  const locale = requireUiLocale(lang)
  if (Object.hasOwn(dictionary(locale), scene)) return t(locale, scene, vars)
  return scene.replace(/\{([A-Za-z][A-Za-z0-9_]*)\}/g, (whole, name: string) =>
    Object.hasOwn(vars, name)
      ? (typeof vars[name] === 'number' ? formatNumber(locale, vars[name] as number) : String(vars[name]))
      : whole)
}
export function t(lang: UiLang, key: string, vars: Record<string, string | number> = {}): string {
  const locale = requireUiLocale(lang)
  const dict = dictionary(locale)
  const message = Object.hasOwn(dict, key) ? dict[key] : dict === ENGLISH ? key : undefined
  if (message === undefined) throw new Error(`Missing UI message: ${locale}.${key}`)
  if (typeof message !== 'string' && (typeof vars.count !== 'number' || !Number.isFinite(vars.count))) throw new Error(`Plural message requires a finite count: ${locale}.${key}`)
  const text = typeof message === 'string' ? message : message[pluralRules(browserLocale(locale)).select(vars.count as number)]
  if (!text.includes('{')) return text
  const expected = placeholders(text)
  if (expected.some(name => !Object.hasOwn(vars, name))) throw new Error(`Missing UI interpolation: ${locale}.${key}`)
  return text.replace(/\{([A-Za-z][A-Za-z0-9_]*)\}/g, (_, name: string) => typeof vars[name] === 'number' ? formatNumber(locale, vars[name] as number) : String(vars[name]))
}

/** The browser takes longer to make one of these than to use it a hundred times, so each is made once. */
function once<T, O>(make: (tag: string, options?: O) => T): (tag: string, options?: O) => T {
  const made = new Map<string, T>()
  return (tag, options) => {
    const key = options ? tag + JSON.stringify(options) : tag
    let own = made.get(key)
    if (own === undefined) made.set(key, own = make(tag, options))
    return own
  }
}
const pluralRules = once(tag => new Intl.PluralRules(tag))
const numbers = once((tag, options?: Intl.NumberFormatOptions) => new Intl.NumberFormat(tag, options))
const dates = once((tag, options?: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(tag, options))
const spans = once(tag => new Intl.RelativeTimeFormat(tag, { numeric: 'auto' }))

export function formatNumber(lang: UiLang, value: number, options?: Intl.NumberFormatOptions): string {
  return numbers(browserLocale(lang), options).format(value)
}
export function formatDate(lang: UiLang, value: Date | number, options?: Intl.DateTimeFormatOptions): string {
  return dates(browserLocale(lang), options).format(value)
}

export function formatRelativeTime(lang: UiLang, value: number, unit: Intl.RelativeTimeFormatUnit): string {
  return spans(browserLocale(lang)).format(value, unit)
}
