import { useMemo } from 'react'
import { DetailDialog } from '../../../components/dialogs/DetailDialog'
import { useI18n } from '../../../components/localization/i18n'
import { openExternalLink } from '../../../platform/ipc/external-link'
import { Glyph } from '../PixelArt'

/** A stamped real-world discovery persisted in the `atlas_discoveries` table. */
export interface AtlasDiscoveryView {
  id: string
  placeId: string
  dossierId: string
  factId: string
  atlasLabel: string
  summary: string
  sourceUrl: string
  conversationId?: string | null
  turnId?: string | null
  unlockedAt: string
  /** Optional resolved display name; falls back to `placeNames[placeId]` or `placeId`. */
  placeName?: string
}

export type CrossTownLeadStatus = 'pinned' | 'visited' | 'resolved'

/** A cross-town geographic lead persisted in the `cross_town_leads` table. */
export interface CrossTownLeadView {
  id: string
  fromPlaceId: string
  toPlaceId: string
  sharedThread: string
  hook: string
  distanceKm: number | null
  status: CrossTownLeadStatus | string
  pinnedAt: string
  resolvedAt: string | null
  /** Optional resolved display names; fall back to `placeNames` or place IDs. */
  fromPlaceName?: string
  toPlaceName?: string
}

/** Discovered real-world facts grouped under a single visited place. */
export interface AtlasPlaceSummary {
  placeId: string
  placeName: string
  countryLabel?: string | null
  discoveries: readonly AtlasDiscoveryView[]
}

export interface AtlasScreenProps {
  open: boolean
  discoveries: readonly AtlasDiscoveryView[]
  leads: readonly CrossTownLeadView[]
  places?: readonly AtlasPlaceSummary[]
  /** Optional map of `placeId` to human-readable place name when views come straight from SQLite. */
  placeNames?: Readonly<Record<string, string>>
  onSelectPlace: (placeId: string) => void
  onClose: () => void
}

/** Groups flat discovery rows by `placeId` in first-seen order. */
export function groupDiscoveriesByPlace(
  discoveries: readonly AtlasDiscoveryView[],
  placeNames?: Readonly<Record<string, string>>,
): AtlasPlaceSummary[] {
  const byPlace = new Map<string, { placeId: string; placeName: string; discoveries: AtlasDiscoveryView[] }>()
  for (const discovery of discoveries) {
    let group = byPlace.get(discovery.placeId)
    if (!group) {
      const placeName = discovery.placeName ?? placeNames?.[discovery.placeId] ?? discovery.placeId
      group = { placeId: discovery.placeId, placeName, discoveries: [] }
      byPlace.set(discovery.placeId, group)
    }
    group.discoveries.push(discovery)
  }
  return [...byPlace.values()]
}

/** Traveler's Atlas: real-world facts stamped during visits and active leads to neighboring towns. */
export function AtlasScreen({ open, discoveries, leads, places, placeNames, onSelectPlace, onClose }: AtlasScreenProps) {
  const tr = useI18n()
  const groupedPlaces = useMemo(
    () => (places ? [...places] : groupDiscoveriesByPlace(discoveries, placeNames)),
    [places, discoveries, placeNames],
  )
  const activeLeads = useMemo(
    () => leads.filter(lead => lead.status !== 'resolved'),
    [leads],
  )

  if (!open) return null

  const title = tr('Atlas')
  const empty = groupedPlaces.length === 0 && activeLeads.length === 0

  return (
    <DetailDialog title={title} size="wide" className="travel-atlas-dialog world-frame" closeControl="content" onClose={onClose}>
      <header className="travel-atlas-head one-row">
        <h2 className="world-heading">{title}</h2>
        <button type="button" className="world-button icon" aria-label={tr('Close')} title={tr('Close')} onClick={onClose}>
          <Glyph name="cross" />
        </button>
      </header>

      {empty ? (
        <div className="travel-atlas-empty">
          <p className="world-note">{tr('Talk with neighbors to stamp places here.')}</p>
        </div>
      ) : (
        <div className="travel-atlas-body">
          <section className="travel-atlas-section" aria-label={tr('Places')}>
            <h3 className="part-title">{tr('Places')}</h3>
            {groupedPlaces.length === 0 ? (
              <p className="world-note">{tr('Talk with neighbors to stamp places here.')}</p>
            ) : (
              <ul className="travel-atlas-places">
                {groupedPlaces.map(place => (
                  <li key={place.placeId} className="travel-atlas-place">
                    <div className="travel-atlas-place-title">
                      <h4>{place.placeName}</h4>
                      {place.countryLabel && <small>{place.countryLabel}</small>}
                    </div>
                    <ul className="travel-atlas-facts">
                      {place.discoveries.map(fact => (
                        <li key={fact.id} className="travel-atlas-fact">
                          <div className="travel-atlas-fact-top">
                            <strong>{fact.atlasLabel}</strong>
                            {fact.sourceUrl && (
                              <button
                                type="button"
                                className="world-link travel-atlas-source"
                                onClick={() => void openExternalLink(fact.sourceUrl)}
                              >
                                {tr('Wikipedia')}
                              </button>
                            )}
                          </div>
                          <p className="travel-atlas-summary">{fact.summary}</p>
                        </li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {activeLeads.length > 0 && (
            <section className="travel-atlas-section" aria-label={tr('Leads')}>
              <h3 className="part-title">{tr('Leads')}</h3>
              <ul className="travel-atlas-leads">
                {activeLeads.map(lead => (
                  <li key={lead.id} className="travel-atlas-lead">
                    <div className="travel-atlas-lead-route">
                      <strong>
                        {tr('{from} → {to}', {
                          from: lead.fromPlaceName ?? placeNames?.[lead.fromPlaceId] ?? lead.fromPlaceId,
                          to: lead.toPlaceName ?? placeNames?.[lead.toPlaceId] ?? lead.toPlaceId,
                        })}
                      </strong>
                      {lead.distanceKm !== null && (
                        <span className="travel-atlas-distance">
                          {tr('{distance} km', { distance: tr.number(Math.round(lead.distanceKm)) })}
                        </span>
                      )}
                    </div>
                    <span className="travel-atlas-thread">{lead.sharedThread}</span>
                    <p className="travel-atlas-hook">{lead.hook}</p>
                    <button
                      type="button"
                      className="world-button primary travel-atlas-plot"
                      onClick={() => onSelectPlace(lead.toPlaceId)}
                    >
                      {tr('Plot on globe')}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
    </DetailDialog>
  )
}
