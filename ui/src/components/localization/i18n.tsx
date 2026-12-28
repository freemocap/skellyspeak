import { createContext, Fragment, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { t, requireUiLocale, formatNumber, formatDate, browserLocale, loadLocale, localeLoaded } from '../../domain/localization'
import { reportFault } from '../../platform/diagnostics/faults'

const LocaleContext = createContext('english')
/** Everything under it is shown in one language. When that changes, the one before stays until the next has been read. */
export function I18nProvider({ locale, children }: { locale: string; children: ReactNode }) {
  const wanted = requireUiLocale(locale)
  const [shown, setShown] = useState(() => localeLoaded(wanted) ? wanted : null)
  useEffect(() => {
    let current = true
    if (!localeLoaded(wanted)) void loadLocale(wanted).then(() => { if (current) setShown(wanted) }, (error: unknown) => reportFault('Loading language', error))
    return () => { current = false }
  }, [wanted])
  const ready = localeLoaded(wanted) ? wanted : shown
  return ready === null ? null : <LocaleContext value={ready}>{children}</LocaleContext>
}
export function useI18n() {
  const locale = useContext(LocaleContext)
  return useMemo(() => Object.assign((key: string, vars?: Record<string, string | number>) => t(locale, key, vars), {
    locale,
    browserLocale: browserLocale(locale),
    number: (value: number, options?: Intl.NumberFormatOptions) => formatNumber(locale, value, options),
    date: (value: Date | number, options?: Intl.DateTimeFormatOptions) => formatDate(locale, value, options),
    dateTime: (value: Date | number) => formatDate(locale, value, { dateStyle: 'short', timeStyle: 'medium' }),
    /** A message whose placeholders hold elements, such as a styled
     * target-language word, placed wherever each language's wording puts them. */
    rich: (key: string, nodes: Record<string, ReactNode>): ReactNode[] =>
      t(locale, key, Object.fromEntries(Object.keys(nodes).map(name => [name, `\u0000${name}\u0000`])))
        .split('\u0000').map((part, index) => index % 2 ? <Fragment key={index}>{nodes[part]}</Fragment> : part),
  }), [locale])
}
