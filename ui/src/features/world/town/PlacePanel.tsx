import { useCallback, useState } from 'react'
import { gymPrice, nextUpgrade } from '../../../domain/world/economy'
import { useI18n } from '../../../components/localization/i18n'
import type { LocalPhrases } from '../../../domain/world/phrasebook'
import type { VillageBuildingView, VillageView, WorldCatalog } from '../../../generated/contracts'
import type { LanguageInfo } from '../../../platform/ipc/tauri'
import { Coins, Patches } from '../Counters'
import { Glyph } from '../PixelArt'
import { BuildPlan } from './BuildPlan'
import { archetypeOf, calledIn, tierOf, villagersOf } from '../residents'
import { ResidentRow } from './ResidentRow'
import { Room } from '../Room'
import { ScenePanel } from '../ScenePanel'
import { pitchOf } from '../sound/voices'
import { Says } from './Says'
import { Shelves } from './Shelves'
import { more } from '../town-range'
import type { Target } from './engine'
import type { Covered } from '../covered'

/** What can be built on an empty lot, besides the gym. */
const LOT_OPTIONS = [
  { archetypeId: 'home', cost: 60 },
  { archetypeId: 'cafe', cost: 70 },
  { archetypeId: 'garden', cost: 75 },
  { archetypeId: 'workshop', cost: 80 },
] as const

/** One part of the village that is open: who is there, what it sells, and what it could become. The
 * square's notice board lists the plans for everywhere else as well, and whoever is still stuck. */
export function PlacePanel({ building, inside, village, catalog, language, phrases, now, coins, busy, onTalk, onAsk, onPoint, onBuild, onBuildLot, onVisit, onRules, onFind, onBoard, onClose, onCover }: {
  building: VillageBuildingView
  /** The learner has walked in. */
  inside: boolean
  village: VillageView
  catalog: WorldCatalog
  language: LanguageInfo
  /** Null where the language still lacks them. */
  phrases: LocalPhrases | null
  now: Date
  coins: number
  busy: boolean
  onTalk: (npcId: string) => void
  onAsk: (itemId: string) => void
  onPoint: (itemId: string) => void
  onBuild: () => void
  onBuildLot?: (archetypeId: string) => void
  onVisit: (target: Target) => void
  onRules: () => void
  /** Among the people on the square, one of whom is looked for. */
  onFind?: () => void
  onBoard?: () => void
  onClose: () => void
  onCover: (covered: Covered) => void
}) {
  const tr = useI18n()
  const archetype = archetypeOf(catalog, building.archetypeId)
  const title = tr(tierOf(archetype, building.tier).name)
  const here = villagersOf(village).filter(npc => npc.slotId === building.slotId)
  const keeper = here.find(npc => npc.role === 'shopkeeper')
  const [host] = here
  const [speaking, setSpeaking] = useState(true)
  const spoken = useCallback(() => setSpeaking(false), [])
  const elsewhere = archetype.role === 'plaza' ? village.buildings.filter(entry => entry.slotId !== building.slotId) : []
  const notes: Partial<Record<string, string>> = {
    gym: tr('Say lines again, for coins'),
    cafe: tr('Bring guests what they order'),
    garden: tr('Words grow here, beetles come'),
    home: tr('A neighbor moves in'),
    workshop: tr('An artisan moves in'),
  }
  const lots = [{ archetypeId: 'gym', cost: gymPrice(catalog.behavioralShaping) }, ...LOT_OPTIONS].map(option => ({ ...option, note: notes[option.archetypeId] ?? null }))
  const farther = (archetypeId: string) => {
    const place = catalog.behavioralShaping.town_range.places.find(({ role }) => role === archetypeOf(catalog, archetypeId).role)
    return place ? tr('Range {share}', { share: more(tr, place.percent) }) : null
  }
  const availableLots = archetype.role === 'lot'
    ? lots.filter(opt => !village.buildings.some(entry => entry.archetypeId === opt.archetypeId))
    : []
  return <ScenePanel label={title} onClose={onClose} onCover={onCover} heading={<h2 className="world-heading">{title}</h2>} picture={host &&
    <Room catalog={catalog} village={village} npc={host} now={now} speaking={speaking}>
      <Says line={language.greeting} language={language} varietyId={village.varietyId} voice={pitchOf(catalog, village, host)} onSpoken={spoken} />
    </Room>}>
    {here.map(npc => <ResidentRow key={npc.id} npc={npc} inside={inside} village={village} catalog={catalog} language={language} busy={busy} onTalk={() => onTalk(npc.id)} />)}
    {archetype.role === 'plaza' && building.tier > 0 && (onFind || onBoard) && (
      <section className="scene-panel-part" aria-label={tr('On the square')}>
        {onFind && <button type="button" className="world-button primary" onClick={onFind}><Glyph name="voice" scale={1.5} /><span>{tr('Who are they looking for?')}</span></button>}
        {onBoard && <button type="button" className="world-button" onClick={onBoard}><Glyph name="strand" scale={1.5} /><span>{tr('SkellyNet Message Board')}</span></button>}
      </section>
    )}
    {keeper && <Shelves catalog={catalog} tier={building.tier} keeper={keeper} language={language} varietyId={village.varietyId} goods={phrases?.goods ?? {}} coins={coins} busy={busy} onAsk={onAsk} onPoint={onPoint} />}
    {archetype.role === 'lot' ? (
      <section className="scene-panel-part" aria-label={tr('Build on this lot')}>
        <h3 className="part-title">{tr('Build on this lot')}</h3>
        {availableLots.length > 0 ? (
          <ul className="plans">
            {availableLots.map(opt => {
              const targetArch = archetypeOf(catalog, opt.archetypeId)
              const targetName = tr(tierOf(targetArch, 1).name)
              const canAfford = coins >= opt.cost
              return (
                <li key={opt.archetypeId}>
                  <button
                    type="button"
                    className="world-button plan-row"
                    data-ready={canAfford ? '' : undefined}
                    disabled={busy || !canAfford || !onBuildLot}
                    onClick={() => onBuildLot?.(opt.archetypeId)}
                  >
                    <span>{targetName}<small>{[opt.note, farther(opt.archetypeId)].filter(Boolean).join(' · ')}</small></span>
                    <Coins amount={opt.cost} />
                  </button>
                </li>
              )
            })}
          </ul>
        ) : (
          <p className="world-note">{tr('Finished')}</p>
        )}
      </section>
    ) : (
      <section className="scene-panel-part" aria-label={tr('Next improvement')}>
        <h3 className="part-title">{tr('Next improvement')}</h3>
        <BuildPlan key={`${building.slotId}:${building.tier}`} building={building} village={village} catalog={catalog} now={now} coins={coins} busy={busy} onBuild={onBuild} />
      </section>
    )}
    {elsewhere.length > 0 && <section className="scene-panel-part" aria-label={tr('Plans for the village')}>
      <h3 className="part-title">{tr('Plans for the village')}</h3>
      <ul className="plans">{elsewhere.map(entry => <PlanRow key={entry.slotId} building={entry} village={village} catalog={catalog} coins={coins} onVisit={onVisit} />)}</ul>
      <button type="button" className="world-link" onClick={onRules}>{tr('How the village works')}</button>
    </section>}
  </ScenePanel>
}

function PlanRow({ building, village, catalog, coins, onVisit }: { building: VillageBuildingView; village: VillageView; catalog: WorldCatalog; coins: number; onVisit: (target: Target) => void }) {
  const tr = useI18n()
  const archetype = archetypeOf(catalog, building.archetypeId)
  const name = tr(tierOf(archetype, building.tier).name)
  const stuck = village.npcs.find(npc => !npc.free && npc.slotId === building.slotId)
  if (stuck) {
    const { cleared: gone, thorns: all } = building
    return <li><button type="button" className="world-button plan-row" onClick={() => onVisit({ kind: 'villager', id: stuck.id })}>
      <span>{tr('{place}, with {name} behind brambles', { place: name, name: calledIn(village.languageId, stuck, tr.locale) })}</span>
      <span className="sr-only">{tr('Brambles: {gone} of {all} patches gone', { gone, all })}</span><Patches gone={gone} all={all} />
    </button></li>
  }
  const upgrade = nextUpgrade(building, archetype)
  if (!upgrade) return <li className="plan-done"><span>{name}</span><span className="world-note">{tr('Finished')}</span></li>
  return <li><button type="button" className="world-button plan-row" data-ready={coins >= upgrade.cost ? '' : undefined} onClick={() => onVisit({ kind: 'building', id: building.slotId })}>
    <span>{tr(upgrade.tier.name)}</span>
    <Coins amount={upgrade.cost} />
  </button></li>
}
