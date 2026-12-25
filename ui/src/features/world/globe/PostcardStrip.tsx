import { useEffect, useRef, useState } from 'react'
import { useI18n } from '../../../components/localization/i18n'
import { translatedName } from '../../../domain/localization'
import { openPlaces } from '../../../domain/world/economy'
import type { VillageView, WorldCatalog, WorldRegion } from '../../../generated/contracts'
import type { LanguageInfo } from '../../../platform/ipc/tauri'
import { useReducedMotion } from '../../../platform/appearance/motion'
import { Glyph } from '../PixelArt'
import { Postcard } from './Postcard'

/** A region on the map. The learner can go to their village there, or found one if it
 * is `open`; the villages of every other region are still being made. */
export interface Destination { region: WorldRegion; language: LanguageInfo; village: VillageView | null; open: boolean }

/** Every destination as a row of postcards. The globe is the pretty way to choose;
 * this is the sure one, and the one that works from a keyboard. */
export function PostcardStrip({ destinations, catalog, now, chosen, onPoint, onPick }: {
  destinations: readonly Destination[]
  catalog: WorldCatalog
  now: Date
  chosen: string | null
  onPoint: (regionId: string | null) => void
  onPick: (destination: Destination) => void
}) {
  const tr = useI18n()
  const still = useReducedMotion()
  const list = useRef<HTMLUListElement>(null)
  const [ends, setEnds] = useState({ start: true, end: false })
  const look = () => {
    const row = list.current
    if (!row) return
    const gone = Math.abs(row.scrollLeft)
    setEnds({ start: gone < 4, end: gone + row.clientWidth > row.scrollWidth - 4 })
  }
  /** Move along the row by this many pixels, whichever way the interface reads. */
  const along = (distance: number, behavior: ScrollBehavior) => {
    const row = list.current
    row?.scrollBy({ left: getComputedStyle(row).direction === 'rtl' ? -distance : distance, behavior })
  }
  const slide = (step: 1 | -1) => along(step * (list.current?.clientWidth ?? 0) * 0.8, still ? 'auto' : 'smooth')
  useEffect(look, [destinations])
  useEffect(() => {
    if (chosen) list.current?.querySelector(`[data-region="${CSS.escape(chosen)}"]`)?.scrollIntoView?.({ inline: 'center', block: 'nearest', behavior: still ? 'auto' : 'smooth' })
  }, [chosen, still])

  return <nav className="postcard-strip" aria-label={tr('Places')}>
    <button type="button" className="world-button icon strip-step" disabled={ends.start} aria-label={tr('Earlier places')} onClick={() => slide(-1)}><span className="mirrored"><Glyph name="onward" /></span></button>
    <ul ref={list} className="postcards" onScroll={look} onWheel={event => { if (Math.abs(event.deltaY) > Math.abs(event.deltaX)) along(event.deltaY, 'auto') }}>
      {destinations.map(destination => {
        const { region, language, village, open } = destination
        const spoken = translatedName(tr.locale, language.name)
        return <li key={region.id}>
          <button type="button" className="postcard" data-region={region.id} data-settled={village ? '' : undefined} data-closed={open ? undefined : ''} aria-current={chosen === region.id || undefined}
            onClick={() => onPick(destination)} onPointerEnter={() => onPoint(region.id)} onPointerLeave={() => onPoint(null)}
            onFocus={event => { if (event.currentTarget.matches(':focus-visible')) onPoint(region.id) }} onBlur={() => onPoint(null)}>
            <Postcard region={region} catalog={catalog} now={now} framing="close" />
            {!open && <span className="postcard-soon">{tr('Coming soon')}</span>}
            <strong dir="auto">{village?.name ?? translatedName(tr.locale, region.label)}</strong>
            <span className="postcard-note">{village ? `${spoken} · ${village.awake ? tr('{open} of {all} places open', openPlaces(village)) : tr('Asleep')}` : spoken}</span>
          </button>
        </li>
      })}
    </ul>
    <button type="button" className="world-button icon strip-step" disabled={ends.end} aria-label={tr('More places')} onClick={() => slide(1)}><Glyph name="onward" /></button>
  </nav>
}
