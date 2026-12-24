import { useState, type Ref } from 'react'
import { levelProgress } from '../../../domain/world/economy'
import { useI18n } from '../../../components/localization/i18n'
import type { VillageView, WorldCatalog } from '../../../generated/contracts'
import { Coins, Meter } from '../Counters'
import { Glyph } from '../PixelArt'
import { VillageLevel } from '../Signs'
import { SoundButton } from '../SoundButton'

/** The row over a village: the way back to the map, where this is and what time it
 * is there, and what the learner is carrying. One row at every width; the time and
 * then the level give way first. */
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
  const [arrivedAt] = useState(village.townLevel)
  const time = tr.date(now, { hour: 'numeric', minute: '2-digit', timeZone })
  return <header className="town-hud">
    <button type="button" className="world-button icon town-map" disabled={busy} aria-label={tr('World map')} onClick={onMap}><Glyph name="map" /></button>
    <div className="world-chip town-plate">
      <strong dir="auto">{village.name}</strong>
      <VillageLevel village={village} catalog={catalog} sign={<span key={village.townLevel} className="town-level" data-raised={village.townLevel > arrivedAt ? '' : undefined}>
        <span className="level-long">{tr('Village level {level}', { level: village.townLevel })}</span><span className="level-short">{tr('Level {level}', { level: village.townLevel })}</span>
        <Meter share={levelProgress(village, catalog.behavioralShaping)} /></span>} />
      <span className="town-time"><Glyph name={night ? 'moon' : 'sun'} />{time}</span>
    </div>
    <SoundButton />
    {/* It closes what it opened: marked as a trigger, pressing it is not a press outside the panel. */}
    <button type="button" ref={counterRef} className="world-button town-purse" data-gloss-trigger="" aria-disabled={busy || undefined} aria-expanded={purseOpen} aria-label={tr('Bag and coins: {count} coins', { count: coins })} onClick={() => { if (!busy) onPurse() }}>
      <span className="town-bag"><Glyph name="bag" />{bagCount > 0 && tr.number(bagCount)}</span>
      <Coins amount={coins} />
    </button>
  </header>
}
