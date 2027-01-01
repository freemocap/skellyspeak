import { useCallback, useState } from 'react'
import { useI18n } from '../../../components/localization/i18n'
import { OwnName } from '../../../components/localization/OwnName'
import { languageLabel } from '../../../domain/language/language-label'
import { phrasesFor, type Phrase } from '../../../domain/world/phrasebook'
import { talkIn } from '../../../domain/world/talk'
import { translatedName } from '../../../domain/localization'
import type { InventoryItemView, VillageNpcView, VillageView, WorldCatalog } from '../../../generated/contracts'
import { languageFor, type LanguageInfo } from '../../../platform/ipc/tauri'
import { Goods } from './Goods'
import { calledIn, goingOn, homeOfGuest, occupationOf } from '../residents'
import { Room } from '../Room'
import { ScenePanel } from '../ScenePanel'
import { PaceGauge } from '../pace/PaceGauge'
import { Friendship, ThornsLeft } from '../Signs'
import { pitchOf } from '../sound/voices'
import type { Covered } from '../covered'
import { Says } from './Says'

/** Standing in front of somebody: who they are, what is going on with them, and what to do next.
 * The conversation itself opens from here, and so does giving them something, which is said to them
 * rather than done with a button; nothing on this card is made up by AI. */
export function Dialogue({ npc, inside, village, now, language, welcome, catalog, bag, busy, onTalk, onOffer, onShelves, onWords, onClose, onCover }: {
  npc: VillageNpcView
  /** The learner is in their place. */
  inside: boolean
  village: VillageView
  now: Date
  language: LanguageInfo
  /** How they receive somebody who has only just arrived, in place of their hello. */
  welcome?: Phrase
  catalog: WorldCatalog
  bag: readonly InventoryItemView[]
  busy: boolean
  onTalk: (languageId?: string) => void
  /** Goes and tells them that this is for them. */
  onOffer: (itemId: string, languageId?: string) => void
  /** Set for whoever keeps the shop. */
  onShelves?: () => void
  /** Set for whoever runs the welcome center. */
  onWords?: () => void
  onClose: () => void
  onCover: (covered: Covered) => void
}) {
  const tr = useI18n()
  const spokenChoices = npc.spokenLanguages ?? []
  const initialLangId = (npc.lastLanguageId && spokenChoices.some(c => c.languageId === npc.lastLanguageId))
    ? npc.lastLanguageId
    : (spokenChoices[0]?.languageId ?? village.languageId)
  const [selectedLangId, setSelectedLangId] = useState(initialLangId)
  const [speaking, setSpeaking] = useState(true)
  const [giving, setGiving] = useState(false)
  const finished = useCallback(() => setSpeaking(false), [])
  const talk = talkIn(npc, inside)
  const activeChoice = spokenChoices.find(choice => choice.languageId === selectedLangId) ?? spokenChoices[0]
  const activeLangId = activeChoice?.languageId ?? village.languageId
  const activeVarietyId = activeChoice?.varietyId ?? village.varietyId
  const activeLanguage = languageFor(activeLangId, activeVarietyId) ?? language
  const activePace = activeChoice?.pace ?? village.pace
  const activeOpen = activeChoice ? (inside && npc.room ? activeChoice.roomOpen : activeChoice.open) : talk.open
  const activeTalk = activeChoice
    ? {
        ...talk,
        open: activeOpen,
        level: (inside && activeChoice.roomLevel) ? activeChoice.roomLevel : activeChoice.level,
        asks: (inside && activeChoice.roomAsks) ? activeChoice.roomAsks : activeChoice.asks,
      }
    : talk
  const activeWelcome = !activeOpen && (welcome || (npc.role === 'guide' && npc.visits === 0))
    ? (activeLangId === village.languageId && welcome ? welcome : phrasesFor(catalog.phrasebook, activeLangId, activeVarietyId)?.welcome)
    : undefined
  const chosenLanguage = activeLangId !== village.languageId ? activeLangId : undefined
  const occupation = village.kind === 'village' ? occupationOf(catalog, npc) : ''
  const home = homeOfGuest(catalog, npc)
  return <ScenePanel label={calledIn(activeLanguage.code, npc, tr.locale)} shape="talk" onClose={onClose} onCover={onCover} picture={
    <Room catalog={catalog} village={village} npc={npc} now={now} speaking={speaking && !giving}>{!giving &&
      <Says key={`${activeLangId}:${activeVarietyId}`} line={activeWelcome ?? activeLanguage.greeting} meaning={activeWelcome && tr(activeWelcome.meaning)} language={activeLanguage} varietyId={activeVarietyId} voice={pitchOf(catalog, village, npc)} onSpoken={finished} />}</Room>}>
    <div className="dialogue">
      <header className="dialogue-who one-row">
        <h2 className="world-heading" title={occupation ? tr(occupation) : undefined}><OwnName lang={home ? undefined : activeLanguage.languageTag} dir={home ? 'auto' : activeLanguage.direction}>{npc.displayName}</OwnName>{npc.romanizedName && <small>{npc.romanizedName}</small>}</h2>
        <Friendship npc={npc} name={calledIn(activeLanguage.code, npc, tr.locale)} policy={catalog.behavioralShaping} />
        {!giving && <PaceGauge pace={activePace} talk={activeTalk} />}
      </header>
      {!giving && <div className="dialogue-scene">
        <p>{goingOn(village, npc, tr, inside)}{home && <small>{tr('A guest from {place}', { place: translatedName(tr.locale, home.label) })}</small>}</p>
        {!npc.free && <ThornsLeft village={village} npc={npc} name={calledIn(activeLanguage.code, npc, tr.locale)} catalog={catalog} />}
      </div>}
      {!giving && spokenChoices.length > 1 && <div className="dialogue-language one-row">
        <select
          className="world-button dialogue-language-select"
          aria-label={tr('Language')}
          disabled={busy}
          value={activeLangId}
          onChange={event => {
            setSelectedLangId(event.target.value)
            setSpeaking(true)
          }}
        >
          {spokenChoices.map(choice => {
            const info = languageFor(choice.languageId, choice.varietyId)
            return <option key={choice.languageId} value={choice.languageId}>{info ? languageLabel(info, tr.locale) : choice.languageId}</option>
          })}
        </select>
      </div>}
      {giving && <Goods items={bag} catalog={catalog} busy={busy} label={tr('Give something')} empty={tr('Your bag is empty.')} onPick={item => onOffer(item.itemId, chosenLanguage)} />}
      <div className="dialogue-choices">
        {giving
          ? <button type="button" className="world-button" onClick={() => setGiving(false)}>{tr('Back')}</button>
          : <>
              <button type="button" className="world-button primary" disabled={busy} onClick={() => onTalk(chosenLanguage)}>{activeOpen ? tr('Keep talking') : tr('Talk')}</button>
              {onWords && <button type="button" className="world-button" onClick={onWords}>{tr('First words')}</button>}
              {/* As long as the brambles have the shop, nothing is sold there, and nobody's hands are free. */}
              {npc.free && onShelves && <button type="button" className="world-button" onClick={onShelves}>{tr('Shop')}</button>}
              {npc.free && !activeWelcome && <button type="button" className="world-button" onClick={() => setGiving(true)}>{tr('Give')}</button>}
            </>}
      </div>
    </div>
  </ScenePanel>
}
