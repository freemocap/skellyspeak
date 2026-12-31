import { useState, type Ref } from 'react'
import { openPlaces } from '../../../domain/world/economy'
import { useI18n } from '../../../components/localization/i18n'
import type { VillageView, WorldCatalog } from '../../../generated/contracts'
import { Coins } from '../Counters'
import { Glyph } from '../PixelArt'
import { VillageOpen } from '../Signs'
import { SoundButton } from '../SoundButton'

/** The row over a village: the way back to the map, where this is and what time it
 * is there, how much of it is open, and what the learner is carrying. One row at every
 * width; the time and then the open places give way first. */
export function TownHud({ village, catalog, now, timeZone, night, coins, bagCount, purseOpen, busy, counterRef, onMap, onPurse }: {
  village: VillageView
  catalog: WorldCatalog
  now: Date
  timeZone: string
  night: boolean
  coins: number
  bagCount: number
  purseOpen: boolean
  /** Somebody is being talked with: this is not the moment to look at the map or in the bag. */
  busy: boolean
  counterRef: Ref<HTMLButtonElement>
  onMap: () => void
  onPurse: () => void
}) {
  const tr = useI18n()
  const { open, all } = openPlaces(village)
  const [arrivedAt] = useState(open)
  const time = tr.date(now, { hour: 'numeric', minute: '2-digit', timeZone })
  return <header className="town-hud one-row">
    <button type="button" className="world-button icon town-map" disabled={busy} aria-label={tr('World map')} title={tr('World map')} onClick={onMap}><Glyph name="map" /></button>
    <div className="world-chip town-plate">
      <strong dir="auto">{village.name}</strong>
      <VillageOpen village={village} catalog={catalog} sign={<span key={open} className="town-open" data-raised={open > arrivedAt ? '' : undefined}>
        <span className="open-long">{village.kind === 'village' ? tr('{open} of {all} places open', { open, all }) : tr('{open} of {all} freed', { open, all })}</span><span className="open-short" aria-hidden="true">{tr.number(open)}/{tr.number(all)}</span></span>} />
      <span className="town-time"><Glyph name={night ? 'moon' : 'sun'} />{time}</span>
    </div>
    <SoundButton />
    {/* It closes what it opened: marked as a trigger, pressing it is not a press outside the panel. */}
    <button type="button" ref={counterRef} className="world-button town-purse" data-gloss-trigger="" aria-disabled={busy || undefined} aria-expanded={purseOpen} aria-label={tr('Bag and coins: {count} coins', { count: coins })} title={tr('Bag and coins')} onClick={() => { if (!busy) onPurse() }}>
      <span className="town-bag"><Glyph name="bag" />{bagCount > 0 && tr.number(bagCount)}</span>
      <Coins amount={coins} />
    </button>
  </header>
}
