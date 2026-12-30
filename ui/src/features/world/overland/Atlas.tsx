import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { useI18n } from '../../../components/localization/i18n'
import { OwnName } from '../../../components/localization/OwnName'
import { findLanguages, nameIn, taughtBy, type MapLanguage } from '../../../domain/world/languages'
import type { TownRange } from '../../../generated/contracts'
import { useSkyStore } from '../../../state/world/sky'
import { AmongKeys } from '../Layers'
import { useMapPane } from '../map-pane'
import { Glyph } from '../PixelArt'
import { LanguagePage } from './LanguagePage'

/** A language of the map, and what of it there is in the app: villages where people speak it, only the chat, or
 * nothing yet. */
export type Standing = 'villages' | 'chat' | 'map'

/** The languages of the map to look through, in the colors that they have on the globe behind it, and a page about each.
 * Its keys say which of them there are, here and there. One that is looked at glows alone. */
export function Atlas({ languages, readIn, favorites, standing, instead, looked, ink, cities, onLook, onFavorite, onCity, onChat, onClose }: {
  languages: ReadonlyMap<string, MapLanguage>
  /** The language somebody reads the app in, by its code: what is the same there is not remarkable. */
  readIn: string | null
  /** The learner's own choice, by their codes. */
  favorites: readonly string[]
  standing: (code: string) => Standing
  /** What people speak with the learner where they would speak this one, if the app does not know it yet. */
  instead: (code: string) => string | null
  /** The one whose page is open. */
  looked: string | null
  ink: (code: string) => string | undefined
  /** Where it is spoken: the largest cities, with what pressing one goes to. */
  cities: (code: string) => { id: string; name: string; range: TownRange | null }[]
  onLook: (code: string | null) => void
  onFavorite: (code: string, on: boolean) => void
  onCity: (id: string) => void
  onChat: (code: string) => void
  onClose: () => void
}) {
  const tr = useI18n()
  const [wanted, setWanted] = useState('')
  const { pane, grips } = useMapPane<HTMLElement>({ id: 'map-languages', inner: 'end', least: { width: 280, height: 180 } })
  const body = useRef<HTMLDivElement>(null)
  const one = looked === null ? undefined : languages.get(looked)
  // A page begins at its top. The list is found again where it was left.
  const left = useRef(0)
  const open = (code: string | null) => { if (looked === null) left.current = body.current?.scrollTop ?? 0; onLook(code) }
  useEffect(() => { if (body.current) body.current.scrollTop = looked === null ? left.current : 0 }, [looked])
  const found = useMemo(() => findLanguages(languages.values(), wanted), [languages, wanted])
  const among = useSkyStore(state => state.among)
  const groups = useMemo(() => {
    // Whoever looks for one looks through all of them.
    const asked = (code: string) => wanted.trim() !== '' || among === 'all' || (among === 'mine' ? favorites.includes(code) : standing(code) === 'villages')
    const by = (test: (code: string) => boolean) => found.filter(({ code }) => asked(code) && test(code))
    const mine = by(code => favorites.includes(code))
    const others = (supported: boolean) => {
      const list = by(code => !favorites.includes(code) && (standing(code) === 'villages') === supported)
      // Whoever looks for one gets the best match first, and everybody else the languages most people speak.
      return wanted.trim() ? list : list.sort((a, b) => (b.speakers ?? 0) - (a.speakers ?? 0))
    }
    return ([
      [tr('Your languages'), mine],
      [tr('Supported'), others(true)],
      [tr('Not supported yet'), others(false)],
    ] as const).filter(([, list]) => list.length > 0)
  }, [among, found, favorites, standing, tr, wanted])
  const star = (language: MapLanguage) => {
    const on = favorites.includes(language.code)
    return <button type="button" className="world-button icon atlas-star" aria-pressed={on} aria-label={tr('One of your languages: {language}', { language: nameIn(language, tr.locale) })} title={on ? tr('One of your languages') : tr('Add to your languages')}
      onClick={() => onFavorite(language.code, !on)}><Glyph name={on ? 'heart' : 'unfilled'} /></button>
  }
  const people = (count: number) => tr.number(count, { notation: 'compact', maximumSignificantDigits: 2 })

  return <aside {...pane} className="overland-panel world-frame map-pane atlas" aria-label={tr('Languages')}>
    {grips}
    <header className="atlas-head one-row" style={{ '--tongue': one && ink(one.code) } as CSSProperties}>
      {one ? <>
        <button type="button" className="world-button icon atlas-back" aria-label={tr('All languages')} title={tr('All languages')} onClick={() => open(null)}><Glyph name="onward" /></button>
        <i aria-hidden="true" /><h2 className="world-heading">{nameIn(one, tr.locale)}{nameIn(one, tr.locale) !== one.own && <small><OwnName lang={one.code} dir="auto">{one.own}</OwnName></small>}</h2>
        {taughtBy(one.code) && star(one)}
      </> : <input type="search" className="field atlas-search" value={wanted} placeholder={tr('Find a language')} aria-label={tr('Find a language')} onChange={event => setWanted(event.target.value)} />}
      <button type="button" className="world-button icon atlas-close" aria-label={tr('Close')} onClick={onClose}><Glyph name="cross" /></button>
    </header>
    {!one && <AmongKeys />}
    <div ref={body} className="map-pane-body">{one ? <LanguagePage one={one} standing={standing(one.code)} instead={instead(one.code)} from={readIn ? languages.get(readIn) : undefined}
      kin={one.kin.flatMap(code => languages.get(code) ?? [])} cities={cities(one.code)} onCity={onCity} onLook={open} onChat={() => onChat(one.code)} /> : <>
      {groups.map(([title, list]) => <section key={title} aria-label={title}>{groups.length > 1 && <h3>{title}</h3>}<ul className="atlas-list">{list.map(language => <li key={language.code} style={{ '--tongue': ink(language.code) } as CSSProperties}>
        <button type="button" className="atlas-row" onClick={() => open(language.code)}><i aria-hidden="true" data-lit={ink(language.code) ? '' : undefined} data-standing={standing(language.code)} /><strong data-supported={standing(language.code) === 'villages' || undefined}>{nameIn(language, tr.locale)}</strong><span><OwnName lang={language.code} dir="auto">{nameIn(language, tr.locale) === language.own ? '' : language.own}</OwnName></span>{language.speakers && <small>{people(language.speakers)}</small>}</button>
        {taughtBy(language.code) && star(language)}
      </li>)}</ul></section>)}
      {found.length === 0 && <p className="world-note">{tr('No language found.')}</p>}
    </>}</div>
  </aside>
}
