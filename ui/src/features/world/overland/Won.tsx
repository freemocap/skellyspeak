import { useEffect } from 'react'
import { useI18n } from '../../../components/localization/i18n'
import type { OverlandSnapshot } from '../../../generated/contracts'
import { townNames } from '../board/net'
import { Glyph } from '../PixelArt'

/** How long it stands there, in milliseconds. */
const READ_MS = 7000

/** So much farther a town reaches than when somebody looked at the map last, and so many places have come to light. */
export interface Land { town: string; km: number; places: number }

/** Of several towns it is the one that has won most. One that has only just joined has a moment of its own. */
export function wonSince(before: OverlandSnapshot, now: OverlandSnapshot): Land | null {
  const then = new Map(before.places.map(place => [place.id, place]))
  const [most] = now.places.flatMap(({ id, name, kind, free, reachKm }) => {
    const had = then.get(id), km = Math.round(reachKm - (had?.reachKm ?? 0))
    return kind === 'village' && free && had?.free && km > 0 ? [{ town: name, km }] : []
  }).sort((one, other) => other.km - one.km)
  const known = (status: string | undefined) => status === 'free' || status === 'caught'
  return most ? { ...most, places: now.places.filter(({ id, status, reachKm }) => reachKm === 0 && known(status) && !known(then.get(id)?.status)).length } : null
}

/** Says what the ring that is growing on the map has brought. Nothing has to be done about it, so it goes by itself. */
export function Won({ land: { town, km, places }, onDone }: { land: Land; onDone: () => void }) {
  const tr = useI18n()
  useEffect(() => {
    const timer = setTimeout(onDone, READ_MS)
    return () => clearTimeout(timer)
  }, [onDone])
  return <div className="overland-panel world-frame net-joined is-won" role="status">
    <Glyph name="bloom" scale={3} />
    <strong>{townNames(tr, [town])}</strong>
    <span>{places > 0 ? tr('Frees {km} km more land, {count} new places', { km, count: places }) : tr('Frees {km} km more land', { km })}</span>
  </div>
}
