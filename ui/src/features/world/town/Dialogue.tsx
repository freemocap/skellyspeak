import { useCallback, useEffect, useState } from 'react'
import { DifficultySelect } from '../../../components/controls/DifficultySelect'
import { useI18n } from '../../../components/localization/i18n'
import type { Phrase } from '../../../domain/world/phrasebook'
import { talkIn } from '../../../domain/world/talk'
import type { Difficulty, InventoryItemView, VillageNpcView, VillageView, WorldCatalog } from '../../../generated/contracts'
import type { LanguageInfo } from '../../../platform/ipc/tauri'
import { Glyph } from '../PixelArt'
import { Goods } from './Goods'
import { calledIn, goingOn, occupationOf } from '../residents'
import { Room } from '../Room'
import { ScenePanel } from '../ScenePanel'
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
  /** Kept for compatibility with callers; difficulty is chosen directly from the selector. */
  harder?: Difficulty | null
  catalog: WorldCatalog
  bag: readonly InventoryItemView[]
  busy: boolean
  /** With the level the learner asks for, or null for the one they are at. */
  onTalk: (difficulty: Difficulty | null) => void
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
  const [difficulty, setDifficulty] = useState<Difficulty>(village.difficulty)
  useEffect(() => { setDifficulty(village.difficulty) }, [village.difficulty])
  const finished = useCallback(() => setSpeaking(false), [])
  const { greeting, languageTag, direction } = language
  const line = welcome ?? greeting
  const sense = [line.romanized, welcome && tr(welcome.meaning)].filter(Boolean).join(' · ')
  const { open } = talkIn(npc, inside)
  const occupation = village.kind === 'village' ? occupationOf(catalog, npc) : ''
  return <ScenePanel label={calledIn(language.code, npc, tr.locale)} shape="talk" onClose={onClose} onCover={onCover} picture={
    <Room catalog={catalog} village={village} npc={npc} now={now} speaking={speaking && !giving}>{!giving && <>
      <SpokenLine text={line.text} language={languageTag} direction={direction} voice={pitchOf(catalog, village, npc)} onSpoken={finished} />
      {sense && <small>{sense}</small>}
    </>}</Room>}>
    <div className="dialogue">
      <header className="dialogue-who">
        <h2 className="world-heading"><span lang={languageTag} dir={direction}>{npc.displayName}</span>{npc.romanizedName && <small>{npc.romanizedName}</small>}</h2>
        {occupation && <p className="world-note">{tr(occupation)}</p>}
        <Friendship npc={npc} name={calledIn(language.code, npc, tr.locale)} policy={catalog.behavioralShaping} />
      </header>
      {!giving && <div className="dialogue-scene">
        <p>{goingOn(village, npc, tr, inside)}</p>
        {!npc.free && <>
          <ThornsLeft village={village} npc={npc} name={calledIn(language.code, npc, tr.locale)} catalog={catalog} />
          {!welcome && <p className="world-note">{tr('Have a conversation to push back the Babel brambles. Every reply they understand clears one patch.')}</p>}
        </>}
      </div>}
      {giving && bag.length > 0 && <p className="world-note">{tr('What would you like to offer? You tell them in the conversation.')}</p>}
      {giving && <Goods items={bag} catalog={catalog} busy={busy} label={tr('Give something')} empty={tr('Your bag is empty. The shop sells things to give.')} onPick={item => onOffer(item.itemId)} />}
      {/* What there is to do here, for somebody who has never been in a village. */}
      {welcome && !giving && <ol className="how-here">
        <li><Glyph name="drop" /><span>{tr('Talk with people. Every reply they understand pushes back a patch of Babel brambles.')}</span></li>
        <li><Glyph name="call" /><span>{tr('Behind the brambles, everybody is in the middle of something. What you say decides how it goes on.')}</span></li>
        <li><Glyph name="coin" /><span>{tr('Messages, looking things up and practice pay coins, for presents and better buildings.')}</span></li>
      </ol>}
      {!giving && <div className="dialogue-level">
        <span>{tr('Difficulty')}</span>
        <DifficultySelect value={difficulty} saving={busy} onChange={async chosen => { setDifficulty(chosen) }} />
      </div>}
      <div className="dialogue-choices">
        {giving
          ? <button type="button" className="world-button" onClick={() => setGiving(false)}>{tr('Back')}</button>
          : <>
              <button type="button" className="world-button primary" disabled={busy} onClick={() => onTalk(difficulty === village.difficulty ? null : difficulty)}>{open ? tr('Keep talking') : tr('Talk')}</button>
              {onWords && <button type="button" className="world-button" onClick={onWords}>{tr('First words')}</button>}
              {onShelves && <button type="button" className="world-button" onClick={onShelves}>{tr('See the shelves')}</button>}
              {/* Nothing can be handed over thorns. */}
              {npc.free && !welcome && <button type="button" className="world-button" onClick={() => setGiving(true)}>{tr('Give something')}</button>}
            </>}
      </div>
    </div>
  </ScenePanel>
}
