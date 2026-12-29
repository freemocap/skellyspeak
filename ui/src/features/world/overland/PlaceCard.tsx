import { useEffect } from 'react'
import { useI18n } from '../../../components/localization/i18n'
import { translatedName, UI_LOCALE_METADATA } from '../../../domain/localization'
import { kmTo, type At } from '../../../domain/world/land'
import { everybodyAt } from '../../../domain/world/spoken-there'
import { heardAt, type Tongue } from '../../../domain/world/tongues'
import { estimatedBaseLinkKm, formatPopulation, type SkellyNetNodeView } from '../../../state/world/board'
import { Coins } from '../Counters'
import { useMapPane } from '../map-pane'
import { Glyph } from '../PixelArt'
import { wayTo, whereIs, type OverlandSpot, type SpotVisibility } from './state'
import type { Called } from './tongue-names'

const quote = (text: string) => `“${text}”`
const cap = (text: string) => text ? text[0].toUpperCase() + text.slice(1) : text
/** The language that is used to describe the places and the people in them. */
const WRITTEN_IN = 'en'
/** Somebody is known by name or described, "a baker who sings". A description starts small, and nobody like that is met there. */
const isName = (who: string) => /^\p{Lu}/u.test(who)

/** What to call a place, also one that nobody has named. */
export function placeName(tr: ReturnType<typeof useI18n>, { place, camp }: OverlandSpot): string {
  return place.name ? translatedName(tr.locale, place.name) : camp !== null ? tr('Wilderness camp') : place.village ? tr('A village') : tr('A sight')
}

/** What pressing the way in says. A place that nobody has named has none in there, and one that is only described,
 * "The glowing cave", goes on small. */
export function enterName(tr: ReturnType<typeof useI18n>, spot: OverlandSpot): string {
  return spot.place.name ? tr('Enter {name}', { name: placeName(tr, spot).replace(/^The (?=\p{Ll})/u, 'the ') }) : tr('Enter')
}

/** What there is to know about a place, while Skelly is on his way there, and the way in. */
export default function PlaceCard({ spot, visibility, talked, lit, called, hub, coins = 0, hubBusy = false, onUpgradeHub, onOpenNetwork, onClose, onEnter, onWhoTold, onLanguage, onLayout }: {
  spot: OverlandSpot
  visibility: SpotVisibility
  /** In which language people there will talk, and whether it is one of theirs. */
  talked: { language: string; theirs: boolean } | null
  /** The languages that glow on the globe, with the color of each. */
  lit: ReadonlyMap<string, string>
  /** What to call a language, and whether there are villages for it. */
  called: (code: string, own: string) => Called
  /** Online SkellyNet hub info when this cleared place is on the network. */
  hub?: SkellyNetNodeView | null
  coins?: number
  hubBusy?: boolean
  onUpgradeHub?: (villageId: string) => void
  onOpenNetwork?: (villageId: string) => void
  onClose: () => void
  onEnter: (spot: OverlandSpot) => void
  onWhoTold: (at: At) => void
  onLanguage: (tongue: Tongue) => void
  onLayout?: (spot: OverlandSpot, rect: DOMRect) => void
}) {
  const tr = useI18n()
  const { pane, grips } = useMapPane<HTMLDivElement>({ id: 'map-card', inner: 'start', least: { width: 260, height: 110 } }), card = pane.ref
  useEffect(() => {
    const frame = requestAnimationFrame(() => { if (card.current) onLayout?.(spot, card.current.getBoundingClientRect()) })
    return () => cancelAnimationFrame(frame)
  }, [spot, onLayout, card])

  const { place, camp, told } = spot
  const lines: string[] = []
  // To somebody who does not read that language a description is a riddle, and they do well without it.
  const readable = UI_LOCALE_METADATA[tr.locale].tag === WRITTEN_IN, who = isName(place.who) ? place.who : ''
  if (camp !== null) lines.push(tr('{done} of {total} travelers freed from the brambles.', { done: spot.done, total: spot.cast.length }))
  else {
    if (readable && place.known) lines.push(`${cap(place.known)}.`)
    // Whoever is named runs the welcome center, and brambles never have them.
    if (who) lines.push(tr('Here: {who}', { who }))
    if (visibility === 'free' && place.gives) lines.push(tr('Unlocked: {gives}', { gives: place.gives }))
  }
  if (spot.lost) lines.push(tr('The brambles grew back here on day {day}.', { day: spot.lost }))
  const km = told ? Math.round(kmTo(told, place) / 10) * 10 : 0
  const title = placeName(tr, spot)
  const peopleK = hub?.peopleK ?? place.people ?? null
  const showCityFacts = camp === null && place.village && (Boolean(peopleK) || Boolean(place.capital))
  return <div {...pane} className="overland-panel world-frame map-pane overland-card" role="region" aria-label={title}>
    {grips}
    <header className="one-row"><h2 className="world-heading"><span dir="auto">{title}</span>{place.own && <small dir="auto">{place.own}</small>}</h2>
      <button type="button" className="world-button icon overland-close" aria-label={tr('Close')} onClick={onClose}><Glyph name="cross" /></button></header>
    <div className="map-pane-body">
      {showCityFacts && <div className="overland-city-facts">
        {place.capital && <span className="overland-city-pill">{tr('Capital')}</span>}
        {peopleK && <span className="overland-city-stat">{tr('Pop. {count}', { count: formatPopulation(tr.locale, peopleK) })}</span>}
        {!hub && <span className="overland-city-stat">{tr('Range {km} km', { km: estimatedBaseLinkKm(peopleK) })}</span>}
      </div>}
      {lines.length > 0 && <div className="overland-about">{lines.map(line => <p key={line}>{line}</p>)}</div>}
      {told && <figure className="overland-said"><blockquote dir="auto">{quote(told.said)}</blockquote>
        <figcaption>{told.where ? tr('{by} in {where}, {km} km {way}', { by: told.by, where: told.where, km, way: tr(wayTo(place, told) || 'nearby') }) : tr('{by}, {km} km {way}', { by: told.by, km, way: tr(wayTo(place, told) || 'nearby') })}
          {' '}<button type="button" className="md-term" onClick={() => onWhoTold(told)}>{tr('Show who mentioned it')}</button></figcaption></figure>}
      {hub && <div className="overland-hub" role="group" aria-label={tr('SkellyNet')}>
        <div className="overland-hub-meta">
          <span className="overland-hub-pips" aria-label={tr('Rank {rank}', { rank: hub.rank })}>
            {[1, 2, 3, 4].map(step => <i key={step} data-on={step <= hub.rank ? '' : undefined} aria-hidden="true" />)}
          </span>
          <strong>{tr('Rank {rank}', { rank: hub.rank })}</strong>
          <span className="overland-hub-stat">{tr('{km} km', { km: hub.maxLinkKm })}</span>
          {hub.feederCount > 0 && <span className="overland-hub-badge">+{hub.synergyPct}%</span>}
          {hub.hops !== null && <span className="overland-hub-stat">{hub.hops === 0 ? tr('Here') : tr('{hops} hops', { hops: hub.hops })}</span>}
        </div>
        <div className="overland-hub-actions">
          {hub.upgradeCost > 0 && onUpgradeHub && (
            <button
              type="button"
              className="world-button overland-hub-btn"
              disabled={hubBusy || coins < hub.upgradeCost}
              onClick={() => onUpgradeHub(hub.villageId)}
            >
              <span>{tr('Upgrade')}</span>
              <Coins amount={hub.upgradeCost} small />
            </button>
          )}
          {onOpenNetwork && (
            <button
              type="button"
              className="world-button overland-hub-btn"
              onClick={() => onOpenNetwork(hub.villageId)}
            >
              <Glyph name="strand" scale={1} />
              <span>{tr('SkellyNet')}</span>
            </button>
          )}
        </div>
      </div>}
      {talked && !talked.theirs && <p className="world-note">{tr('Not supported yet: people here speak {language} with you.', { language: talked.language })}</p>}
    </div>
    <div className="overland-row">
      <button type="button" className="world-button primary" onClick={() => onEnter(spot)}>{enterName(tr, spot)}</button>
      <span className="overland-chips" role="group" aria-label={tr('Spoken here:')}>
      {everybodyAt(whereIs(place).lat) ? <span className="overland-chip"><i aria-hidden="true" />{tr('Every language')}</span> : heardAt(whereIs(place).lat, whereIs(place).lon).map(tongue => {
        const { name, own, supported } = called(tongue.code, tongue.own)
        return <button key={tongue.code} type="button" className="overland-chip" aria-pressed={lit.has(tongue.code)} style={{ '--tongue': lit.get(tongue.code) } as React.CSSProperties} data-supported={supported || undefined}
          title={tr('Light up everywhere people speak {language}', { language: name })} onClick={() => onLanguage(tongue)}><i aria-hidden="true" />{name}{own !== name && <small lang={tongue.code} dir="auto">{own}</small>}</button>
      })}
      </span>
    </div>
  </div>
}
