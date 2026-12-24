import { useState, type Ref } from 'react'
import { levelProgress, type Goal } from '../../../domain/world/economy'
import { useI18n } from '../../../components/localization/i18n'
import type { BehavioralShapingPolicy, VillageView } from '../../../generated/contracts'
import { Coins, Meter } from '../Counters'
import { Glyph } from '../PixelArt'

/** The row over a village: the way back to the map, where this is and what time it
 * is there, and what the learner is carrying. One row at every width; the time and
 * then the level give way first. */
export function TownHud({ village, policy, now, timeZone, night, coins, bagCount, purseOpen, goal, counterRef, onMap, onPurse, onGoal }: {
  village: VillageView
  policy: BehavioralShapingPolicy
  now: Date
  timeZone: string
  night: boolean
  coins: number
  bagCount: number
  purseOpen: boolean
  goal: Goal | null
  counterRef: Ref<HTMLButtonElement>
  onMap: () => void
  onPurse: () => void
  onGoal: () => void
}) {
  const tr = useI18n()
  const [arrivedAt] = useState(village.townLevel)
  const time = tr.date(now, { hour: 'numeric', minute: '2-digit', timeZone })
  return <>
    <header className="town-hud">
      <button type="button" className="world-button icon" aria-label={tr('World map')} onClick={onMap}><Glyph name="map" /></button>
      <div className="world-chip town-plate">
        <strong dir="auto">{village.name}</strong>
        <span key={village.townLevel} className="town-level" data-raised={village.townLevel > arrivedAt ? '' : undefined}>{tr('Level {level}', { level: village.townLevel })}<Meter share={levelProgress(village, policy)} /></span>
        <span className="town-time"><Glyph name={night ? 'moon' : 'sun'} />{time}</span>
      </div>
      {/* It closes what it opened: marked as a trigger, pressing it is not a press outside the panel. */}
      <button type="button" ref={counterRef} className="world-button town-purse" data-gloss-trigger="" aria-expanded={purseOpen} aria-label={tr('Bag and coins: {count} coins', { count: coins })} onClick={onPurse}>
        <span className="town-bag"><Glyph name="bag" />{bagCount > 0 && tr.number(bagCount)}</span>
        <Coins amount={coins} />
      </button>
    </header>
    {goal && <button type="button" className="world-button town-goal" data-ready={goal.short === 0 ? '' : undefined} onClick={onGoal}>
      <Glyph name="hammer" />
      <span>{goal.short === 0 ? tr('You can build: {place}', { place: tr(goal.tierName) }) : tr('{count} more coins for: {place}', { count: goal.short, place: tr(goal.tierName) })}</span>
    </button>}
  </>
}
