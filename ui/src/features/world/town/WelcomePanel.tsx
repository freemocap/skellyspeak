import { useCallback, useState } from 'react'
import { useI18n } from '../../../components/localization/i18n'
import { translatedName } from '../../../domain/localization'
import type { LocalPhrases } from '../../../domain/world/phrasebook'
import type { VillageBuildingView, VillageView, WorldCatalog } from '../../../generated/contracts'
import type { LanguageInfo } from '../../../platform/ipc/tauri'
import type { Covered } from '../covered'
import { FirstWords } from '../FirstWords'
import { Glyph } from '../PixelArt'
import { Portrait } from '../Portrait'
import { archetypeOf, calledIn, goingOn, tierOf, villagersOf } from '../residents'
import { Room } from '../Room'
import { ScenePanel } from '../ScenePanel'
import { pitchOf } from '../sound/voices'
import { SpokenLine } from '../SpokenLine'
import { BuildPlan } from './BuildPlan'
import type { Target } from './engine'

/** The welcome center, for somebody who arrives knowing nothing: the first words, what
 * the language is like, and who lives where. Whoever runs it is one press away. */
export function WelcomePanel({ building, village, catalog, language, phrases, now, coins, busy, onTalk, onBuild, onVisit, onClose, onCover }: {
  building: VillageBuildingView
  village: VillageView
  catalog: WorldCatalog
  language: LanguageInfo
  /** Null where the language still lacks them. */
  phrases: LocalPhrases | null
  now: Date
  coins: number
  busy: boolean
  onTalk: (npcId: string) => void
  onBuild: () => void
  onVisit: (target: Target) => void
  onClose: () => void
  onCover: (covered: Covered) => void
}) {
  const tr = useI18n()
  const title = tr(tierOf(archetypeOf(catalog, building.archetypeId), building.tier).name)
  const spoken = translatedName(tr.locale, language.name)
  const guide = village.npcs.find(npc => npc.role === 'guide')
  // Until they have met, there is one thing to do here. Building comes after.
  const met = guide === undefined || guide.visits > 0
  const others = villagersOf(village).filter(npc => npc !== guide)
  const [speaking, setSpeaking] = useState(true)
  const spokenOut = useCallback(() => setSpeaking(false), [])
  return <ScenePanel label={title} onClose={onClose} onCover={onCover} heading={<h2 className="world-heading">{title}</h2>}
    picture={guide && <Room catalog={catalog} village={village} npc={guide} now={now} speaking={speaking}>
      <SpokenLine text={(phrases?.welcome ?? language.greeting).text} language={language.languageTag} direction={language.direction} voice={pitchOf(catalog, village, guide)} onSpoken={spokenOut} />
      {phrases && <small>{[phrases.welcome.romanized, tr(phrases.welcome.meaning)].filter(Boolean).join(' · ')}</small>}
    </Room>}
    footer={guide && <button type="button" className={met ? 'world-button' : 'world-button primary'} disabled={busy} onClick={() => onTalk(guide.id)}>{(guide.room ?? guide.talk).open
      ? tr('Keep talking with {name}', { name: calledIn(village.languageId, guide, tr.locale) }) : tr('Talk to {name}', { name: calledIn(village.languageId, guide, tr.locale) })}</button>}>
    {phrases ? <>
      <section className="scene-panel-part" aria-label={tr('First words')}>
        <h3 className="part-title">{tr('First words')}</h3>
        <FirstWords phrases={phrases} language={language} varietyId={village.varietyId} />
      </section>
      <section className="scene-panel-part" aria-label={tr('About {language}', { language: spoken })}>
        <h3 className="part-title">{tr('About {language}', { language: spoken })}</h3>
        <ul className="language-notes">{phrases.notes.map(note => <li key={note}>{tr(note)}</li>)}</ul>
      </section>
    </> : <p className="world-note">{tr('First words')}: {tr('Coming soon')}</p>}
    {others.length > 0 && <section className="scene-panel-part" aria-label={tr('What is going on')}>
      <h3 className="part-title">{tr('What is going on')}</h3>
      <ul className="plans">{others.map(npc => <li key={npc.id}>
        <button type="button" className="world-button neighbor-row" onClick={() => onVisit({ kind: 'villager', id: npc.id })}>
          <Portrait look={npc.look} id={npc.id} close scale={1} />
          <span><strong><span lang={language.languageTag} dir={language.direction}>{npc.displayName}</span>{npc.romanizedName && <small>{npc.romanizedName}</small>}</strong>
            <span className="world-note">{goingOn(village, npc, tr)}</span></span>
          <Glyph name="onward" />
        </button>
      </li>)}</ul>
    </section>}
    {met && village.awake && <section className="scene-panel-part" aria-label={tr('Next improvement')}>
      <h3 className="part-title">{tr('Next improvement')}</h3>
      <BuildPlan key={building.tier} building={building} village={village} catalog={catalog} now={now} coins={coins} busy={busy} onBuild={onBuild} />
    </section>}
  </ScenePanel>
}
