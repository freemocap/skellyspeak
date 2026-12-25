import { useEffect, useRef } from 'react'
import { KM, kmTo, type At } from '../../../domain/world/land'
import { heardAt, type Tongue } from '../../../domain/world/tongues'
import { namelessLabel, wayTo, type OverlandSpot, type SpotVisibility } from './state'

export interface OverlandLabels {
  closer: string
  farther: string
  wholeGlobe: string
  backToHero: string
  close: string
  spokenHere: string
  lightUpTongue: (name: string) => string
  litUpTongue: (name: string) => string
  pushToward: string
  whoToldMe: string
  comeDownThere: string
  comeDownHere: string
  goIn: string
  goInAndPush: string
  askAround: string
  shortcutClear: string
  walkThere: string
  flyThere: string
  somethingOutThere: string
  fallenFlag: string
  lostOnDay: (day: number) => string
  toldYou: (by: string, where: string, day: number, km: number, way: string) => string
  lightShort: (km: number) => string
  otherSideOfWorld: string
  flagStatus: (done: number, total: number) => string
  metHereFirst: (known: string) => string
  holdsLandKm: (km: number) => string
  knownForVillage: (known: string) => string
  knownForSight: (known: string) => string
  herePerson: (who: string) => string
  yoursNow: (gives: string) => string
  caughtInBrambles: (who: string) => string
  bramblesHaveIt: string
  namelessVillage?: string
  namelessSight?: string
}

export interface PlaceCardProps {
  spot: OverlandSpot
  visibility: SpotVisibility
  hero: At
  shortKm: number | null
  reachable: boolean
  activeTongue: string | null
  labels: OverlandLabels
  onClose: () => void
  onEnter: (spot: OverlandSpot) => void
  onClear?: (spot: OverlandSpot) => void
  onAskAround?: (spot: OverlandSpot) => string
  onPushToward?: (spot: OverlandSpot) => void
  onWhoTold?: (at: At) => void
  onMoveHere: (spot: OverlandSpot) => void
  onLandHere?: (spot: OverlandSpot) => void
  onToggleTongue: (tongue: Tongue) => void
  onLayout?: (spot: OverlandSpot, rect: DOMRect) => void
  lastSaid?: string
}

const quote = (text: string) => `“${text}”`

export default function PlaceCard({
  spot,
  visibility,
  hero,
  shortKm,
  reachable,
  activeTongue,
  labels,
  onClose,
  onEnter,
  onClear,
  onAskAround,
  onPushToward,
  onWhoTold,
  onMoveHere,
  onLandHere,
  onToggleTongue,
  onLayout,
  lastSaid,
}: PlaceCardProps) {
  const cardRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      if (cardRef.current) onLayout?.(spot, cardRef.current.getBoundingClientRect())
    })
    return () => cancelAnimationFrame(frame)
  }, [spot, onLayout])

  const { place } = spot
  const label = place.name
    || (spot.camp !== null ? '' : place.village ? (labels.namelessVillage ?? namelessLabel(spot)) : (labels.namelessSight ?? namelessLabel(spot)))
  const title = visibility === 'told'
    ? (spot.lost ? label || labels.fallenFlag : labels.somethingOutThere)
    : label
  const tongues = visibility === 'told' && !spot.lost ? [] : heardAt(place.lat, place.lon)
  const lines: string[] = []
  let said = lastSaid ?? ''

  if (visibility === 'told') {
    if (spot.lost) lines.push(labels.lostOnDay(spot.lost))
    if (spot.told) {
      said = spot.told.said
      const kmRounded = Math.round(kmTo(spot.told, place) / 10) * 10
      lines.push(labels.toldYou(spot.told.by, spot.told.where, spot.told.day, kmRounded, wayTo(place, spot.told)))
    }
    if (shortKm !== null && shortKm > 0) {
      lines.push(
        shortKm < 2500
          ? labels.lightShort(Math.max(10, Math.round(shortKm / 10) * 10))
          : labels.otherSideOfWorld,
      )
    }
  } else if (spot.camp !== null) {
    lines.push(labels.flagStatus(spot.done, spot.cast.length))
    if (place.known) lines.push(labels.metHereFirst(place.known))
    lines.push(labels.holdsLandKm(Math.round(spot.goal * KM)))
  } else if (visibility === 'free') {
    if (place.known) lines.push(place.village ? labels.knownForVillage(place.known) : labels.knownForSight(place.known))
    if (place.who) lines.push(labels.herePerson(place.who))
    if (place.gives) lines.push(labels.yoursNow(place.gives))
  } else {
    if (place.known) lines.push(place.village ? labels.knownForVillage(place.known) : labels.knownForSight(place.known))
    lines.push(place.who ? labels.caughtInBrambles(place.who) : labels.bramblesHaveIt)
  }

  const distTiles = kmTo(hero, place) / KM

  return (
    <div ref={cardRef} className="overland-panel overland-card" role="region" aria-label={title}>
      <button type="button" className="overland-btn overland-close" aria-label={labels.close} onClick={onClose}>
        ×
      </button>
      <h2>{title}</h2>
      <div className="overland-about">
        {lines.map((line, idx) => <p key={idx}>{line}</p>)}
      </div>
      {said ? <p className="overland-said">{quote(said)}</p> : null}
      {tongues.length > 0 ? (
        <div className="overland-chips">
          <span className="overland-chips-label">{labels.spokenHere}</span>
          {tongues.map(t => (
            <button
              key={t.code}
              type="button"
              className={`overland-btn overland-chip${activeTongue === t.code ? ' is-lit' : ''}`}
              title={labels.lightUpTongue(t.name)}
              onClick={() => onToggleTongue(t)}
            >
              {t.own}
            </button>
          ))}
        </div>
      ) : null}
      <div className="overland-row">
        {visibility === 'told' ? (
          <>
            {shortKm !== null && shortKm > 0 && shortKm < 2500 && onPushToward ? (
              <button type="button" className="overland-btn" onClick={() => onPushToward(spot)}>
                {labels.pushToward}
              </button>
            ) : null}
            {spot.told && onWhoTold ? (
              <button type="button" className="overland-btn overland-quiet" onClick={() => onWhoTold(spot.told!)}>
                {labels.whoToldMe}
              </button>
            ) : null}
            <button type="button" className="overland-btn overland-quiet" onClick={() => onEnter(spot)}>
              {labels.comeDownThere}
            </button>
          </>
        ) : spot.camp !== null ? (
          <button type="button" className="overland-btn" onClick={() => onEnter(spot)}>
            {spot.done < spot.cast.length ? labels.goInAndPush : labels.goIn}
          </button>
        ) : visibility === 'free' ? (
          <>
            <button type="button" className="overland-btn" onClick={() => onEnter(spot)}>
              {labels.goIn}
            </button>
            {onAskAround ? (
              <button type="button" className="overland-btn overland-quiet" onClick={() => onAskAround(spot)}>
                {labels.askAround}
              </button>
            ) : null}
          </>
        ) : (
          <>
            <button
              type="button"
              className="overland-btn"
              onClick={() => (visibility === 'landing' && onLandHere ? onLandHere(spot) : onEnter(spot))}
            >
              {visibility === 'landing' ? labels.comeDownHere : labels.goIn}
            </button>
            {onClear ? (
              <button type="button" className="overland-btn overland-quiet" onClick={() => onClear(spot)}>
                {labels.shortcutClear}
              </button>
            ) : null}
          </>
        )}
        {visibility !== 'told' && visibility !== 'landing' && distTiles > 3.2 ? (
          <button type="button" className="overland-btn overland-quiet" onClick={() => onMoveHere(spot)}>
            {reachable ? labels.walkThere : labels.flyThere}
          </button>
        ) : null}
      </div>
    </div>
  )
}
