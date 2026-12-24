import { useCallback, useState } from 'react'
import { nextUpgrade } from '../../../domain/world/economy'
import { useI18n } from '../../../components/localization/i18n'
import type { LocalPhrases } from '../../../domain/world/phrasebook'
import type { VillageBuildingView, VillageView, WorldCatalog } from '../../../generated/contracts'
import type { LanguageInfo } from '../../../platform/ipc/tauri'
import { Coins } from '../Counters'
import { Glyph } from '../PixelArt'
import { BuildPlan } from './BuildPlan'
import { archetypeOf, tierOf } from '../residents'
import { ResidentRow } from './ResidentRow'
import { Room } from '../Room'
import { ScenePanel } from '../ScenePanel'
import { pitchOf } from '../sound/voices'
import { SpokenLine } from '../SpokenLine'
import { Shelves } from './Shelves'
import type { Covered } from '../covered'

/** One part of the village: who is there, what it sells, and what it could become.
 * The square's notice board lists the plans for everywhere else as well. */
export function PlacePanel({ building, village, catalog, language, phrases, now, coins, discount, busy, onTalk, onAsk, onPoint, onBuild, onVisit, onRules, onClose, onCover }: {
  building: VillageBuildingView
  village: VillageView
  catalog: WorldCatalog
  language: LanguageInfo
  /** Null where the language still lacks them. */
  phrases: LocalPhrases | null
  now: Date
  coins: number
  discount: number
  busy: boolean
  onTalk: (npcId: string) => void
  onAsk: (itemId: string) => void
  onPoint: (itemId: string) => void
  onBuild: () => void
  onVisit: (slotId: string) => void
  onRules: () => void
  onClose: () => void
  onCover: (covered: Covered) => void
}) {
  const tr = useI18n()
  const archetype = archetypeOf(catalog, building.archetypeId)
  const built = building.tier > 0
  const title = built ? tr(tierOf(archetype, building.tier).name) : tr('Empty plot')
  const here = village.npcs.filter(npc => npc.slotId === building.slotId)
  const keeper = here.find(npc => npc.role === 'shopkeeper')
  const [host] = here
  const [speaking, setSpeaking] = useState(true)
  const spoken = useCallback(() => setSpeaking(false), [])
  const elsewhere = archetype.role === 'plaza' ? village.buildings.filter(entry => entry.slotId !== building.slotId) : []
  return <ScenePanel label={title} onClose={onClose} onCover={onCover} heading={<h2 className="world-heading">{title}</h2>} picture={host &&
    <Room catalog={catalog} village={village} npc={host} now={now} speaking={speaking}>
      <SpokenLine text={language.greeting.text} language={language.languageTag} direction={language.direction} voice={pitchOf(catalog, village, host)} onSpoken={spoken} />
      {language.greeting.romanized && <small>{language.greeting.romanized}</small>}
    </Room>}>
    {here.map(npc => <ResidentRow key={npc.id} npc={npc} catalog={catalog} language={language} busy={busy} onTalk={() => onTalk(npc.id)} />)}
    {keeper && <Shelves catalog={catalog} tier={building.tier} keeper={keeper} language={language} goods={phrases?.goods ?? {}} coins={coins} busy={busy} onAsk={onAsk} onPoint={onPoint} />}
    <section className="scene-panel-part" aria-label={tr('Next improvement')}>
      <h3 className="part-title">{built ? tr('Next improvement') : tr('Could be built here')}</h3>
      <BuildPlan key={`${building.slotId}:${building.tier}`} building={building} village={village} catalog={catalog} now={now} coins={coins} discount={discount} busy={busy} onBuild={onBuild} />
    </section>
    {elsewhere.length > 0 && <section className="scene-panel-part" aria-label={tr('Plans for the village')}>
      <h3 className="part-title">{tr('Plans for the village')}</h3>
      <ul className="plans">{elsewhere.map(entry => <PlanRow key={entry.slotId} building={entry} village={village} catalog={catalog} coins={coins} discount={discount} onVisit={() => onVisit(entry.slotId)} />)}</ul>
      <button type="button" className="world-link" onClick={onRules}>{tr('How the village works')}</button>
    </section>}
  </ScenePanel>
}

function PlanRow({ building, village, catalog, coins, discount, onVisit }: { building: VillageBuildingView; village: VillageView; catalog: WorldCatalog; coins: number; discount: number; onVisit: () => void }) {
  const tr = useI18n()
  const archetype = archetypeOf(catalog, building.archetypeId)
  const upgrade = nextUpgrade(building, archetype, village.townLevel, discount)
  if (!upgrade) return <li className="plan-done"><span>{tr(tierOf(archetype, building.tier).name)}</span><span className="world-note">{tr('Finished')}</span></li>
  return <li><button type="button" className="world-button plan-row" data-ready={upgrade.needsLevel === null && coins >= upgrade.cost ? '' : undefined} onClick={onVisit}>
    <span>{tr(upgrade.tier.name)}</span>
    {upgrade.needsLevel !== null ? <span className="world-note plan-locked"><Glyph name="lock" />{tr('Village level {level}', { level: upgrade.needsLevel })}</span> : <Coins amount={upgrade.cost} was={upgrade.cost + upgrade.saved} />}
  </button></li>
}
