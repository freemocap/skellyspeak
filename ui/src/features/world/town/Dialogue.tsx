import { useCallback, useState } from 'react'
import { useI18n } from '../../../components/localization/i18n'
import type { Phrase } from '../../../domain/world/phrasebook'
import { talkIn } from '../../../domain/world/talk'
import { translatedName } from '../../../domain/localization'
import type { InventoryItemView, VillageNpcView, VillageView, WorldCatalog } from '../../../generated/contracts'
import type { LanguageInfo } from '../../../platform/ipc/tauri'
import { Goods } from './Goods'
import { calledIn, goingOn, homeOfGuest, occupationOf } from '../residents'
import { Room } from '../Room'
import { ScenePanel } from '../ScenePanel'
import { PaceGauge } from '../pace/PaceGauge'
import { Friendship, ThornsLeft } from '../Signs'
import { pitchOf } from '../sound/voices'
import { SpokenLine } from '../SpokenLine'
import type { Covered } from '../covered'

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
  onTalk: () => void
  /** Goes and tells them that this is for them. */
  onOffer: (itemId: string) => void
  /** Set for whoever keeps the shop. */
  onShelves?: () => void
  /** Set for whoever runs the welcome center. */
  onWords?: () => void
  onClose: () => void
  onCover: (covered: Covered) => void
}) {
  const tr = useI18n()
  const [speaking, setSpeaking] = useState(true)
  const [giving, setGiving] = useState(false)
  const finished = useCallback(() => setSpeaking(false), [])
  const { greeting, languageTag, direction } = language
  const line = welcome ?? greeting
  const sense = [line.romanized, welcome && tr(welcome.meaning)].filter(Boolean).join(' · ')
  const talk = talkIn(npc, inside)
  const occupation = village.kind === 'village' ? occupationOf(catalog, npc) : ''
  const home = homeOfGuest(catalog, npc)
  return <ScenePanel label={calledIn(language.code, npc, tr.locale)} shape="talk" onClose={onClose} onCover={onCover} picture={
    <Room catalog={catalog} village={village} npc={npc} now={now} speaking={speaking && !giving}>{!giving && <>
      <SpokenLine text={line.text} language={languageTag} direction={direction} voice={pitchOf(catalog, village, npc)} onSpoken={finished} />
      {sense && <small>{sense}</small>}
    </>}</Room>}>
    <div className="dialogue">
      <header className="dialogue-who one-row">
        <h2 className="world-heading" title={occupation ? tr(occupation) : undefined}><span {...home ? { dir: 'auto' } : { lang: languageTag, dir: direction }}>{npc.displayName}</span>{npc.romanizedName && <small>{npc.romanizedName}</small>}</h2>
        <Friendship npc={npc} name={calledIn(language.code, npc, tr.locale)} policy={catalog.behavioralShaping} />
        {!giving && <PaceGauge pace={village.pace} talk={talk} />}
      </header>
      {!giving && <div className="dialogue-scene">
        <p>{goingOn(village, npc, tr, inside)}{home && <small>{tr('A guest from {place}', { place: translatedName(tr.locale, home.label) })}</small>}</p>
        {!npc.free && <ThornsLeft village={village} npc={npc} name={calledIn(language.code, npc, tr.locale)} catalog={catalog} />}
      </div>}
      {giving && <Goods items={bag} catalog={catalog} busy={busy} label={tr('Give something')} empty={tr('Your bag is empty.')} onPick={item => onOffer(item.itemId)} />}
      <div className="dialogue-choices">
        {giving
          ? <button type="button" className="world-button" onClick={() => setGiving(false)}>{tr('Back')}</button>
          : <>
              <button type="button" className="world-button primary" disabled={busy} onClick={onTalk}>{talk.open ? tr('Keep talking') : tr('Talk')}</button>
              {onWords && <button type="button" className="world-button" onClick={onWords}>{tr('First words')}</button>}
              {/* As long as the brambles have the shop, nothing is sold there, and nobody's hands are free. */}
              {npc.free && onShelves && <button type="button" className="world-button" onClick={onShelves}>{tr('Shop')}</button>}
              {npc.free && !welcome && <button type="button" className="world-button" onClick={() => setGiving(true)}>{tr('Give')}</button>}
            </>}
      </div>
    </div>
  </ScenePanel>
}
