import { useCallback, useEffect, useRef, useState } from 'react'
import { difficultyLabel } from '../../../components/controls/DifficultySelect'
import { useI18n } from '../../../components/localization/i18n'
import type { Phrase } from '../../../domain/world/phrasebook'
import type { Difficulty, InventoryItemView, VillageNpcView, VillageView, WorldCatalog } from '../../../generated/contracts'
import type { LanguageInfo } from '../../../platform/ipc/tauri'
import { Glyph } from '../PixelArt'
import { Goods } from './Goods'
import { calledIn, occupationOf } from '../residents'
import { Room } from '../Room'
import { ScenePanel } from '../ScenePanel'
import { Friendship } from '../Signs'
import { pitchOf } from '../sound/voices'
import { SpokenLine } from '../SpokenLine'
import type { Covered } from '../covered'

/** Standing in front of somebody: who they are, their hello, and what to do next.
 * The conversation itself opens from here; nothing on this card is made up by AI. */
export function Dialogue({ npc, village, now, language, welcome, thanks, harder, catalog, bag, busy, onTalk, onShelves, onWords, onGive, onClose, onCover }: {
  npc: VillageNpcView
  village: VillageView
  now: Date
  language: LanguageInfo
  /** How they receive somebody who has only just arrived, in place of their hello. */
  welcome?: Phrase
  /** Their answer to a present, in a language whose first words are written down. */
  thanks?: Phrase
  /** The level people offer to talk at next, once visits have gone well enough. */
  harder: Difficulty | null
  catalog: WorldCatalog
  bag: readonly InventoryItemView[]
  busy: boolean
  /** With the level the learner asks for, or null for the one they are at. */
  onTalk: (difficulty: Difficulty | null) => void
  /** Set for whoever keeps the shop. */
  onShelves?: () => void
  /** Set for whoever runs the welcome center. */
  onWords?: () => void
  /** Whether they have it now. */
  onGive: (inventoryId: string) => Promise<boolean>
  onClose: () => void
  onCover: (covered: Covered) => void
}) {
  const tr = useI18n()
  const [speaking, setSpeaking] = useState(true)
  const [giving, setGiving] = useState(false)
  const [thankful, setThankful] = useState(false)
  const card = useRef<HTMLDivElement>(null)
  const finished = useCallback(() => setSpeaking(false), [])
  const { greeting, languageTag, direction } = language
  const answer = thankful ? thanks : welcome
  const line = answer ?? greeting
  const sense = [line.romanized, answer && tr(answer.meaning)].filter(Boolean).join(' · ')
  // Whatever was pressed goes away with its half of the card; the keyboard goes on in the other.
  useEffect(() => { if (document.activeElement === document.body) card.current?.querySelector('button')?.focus({ preventScroll: true }) }, [giving])
  const hand = async (inventoryId: string) => {
    if (!await onGive(inventoryId) || !thanks) return
    setThankful(true)
    setSpeaking(true)
    setGiving(false)
  }
  return <ScenePanel label={calledIn(language.code, npc, tr.locale)} shape="talk" onClose={onClose} onCover={onCover} picture={
    <Room catalog={catalog} village={village} npc={npc} now={now} speaking={speaking && !giving}>{!giving && <>
      <SpokenLine text={line.text} language={languageTag} direction={direction} voice={pitchOf(catalog, village, npc)} onSpoken={finished} />
      {sense && <small>{sense}</small>}
    </>}</Room>}>
    <div ref={card} className="dialogue">
      <header className="dialogue-who">
        <h2 className="world-heading"><span lang={languageTag} dir={direction}>{npc.displayName}</span>{npc.romanizedName && <small>{npc.romanizedName}</small>}</h2>
        <p className="world-note">{tr(occupationOf(catalog, npc))}</p>
        <Friendship npc={npc} name={calledIn(language.code, npc, tr.locale)} policy={catalog.behavioralShaping} />
      </header>
      {giving && <Goods items={bag} catalog={catalog} busy={busy} label={tr('Give something')} empty={tr('Your bag is empty. The shop sells things to give.')} onPick={item => void hand(item.id)} />}
      {welcome && !giving && !thankful && <>
        <p>{tr('You are new in {village}, and I am here to help. Shall we start with your first words?', { village: village.name })}</p>
        {/* What there is to do here, for somebody who has never been in a village. */}
        <ol className="how-here">
          <li><Glyph name="said" /><span>{tr('Talk with people. Every reply they understand earns {coins} coins.', { coins: catalog.behavioralShaping.economy_rewards.coins_per_understood_turn })}</span></li>
          <li><Glyph name="hammer" /><span>{tr('Spend coins in the shop, or build and improve places.')}</span></li>
          <li><Glyph name="home" /><span>{tr('All of it raises the village level. Each level opens new places, and new people move in.')}</span></li>
        </ol>
      </>}
      <div className="dialogue-choices">
        {giving
          ? <button type="button" className="world-button" onClick={() => setGiving(false)}>{tr('Back')}</button>
          : <>
              {welcome && onWords && <button type="button" className="world-button primary" onClick={onWords}>{tr('First words')}</button>}
              <button type="button" className={welcome ? 'world-button' : 'world-button primary'} disabled={busy} onClick={() => onTalk(null)}>{npc.visitOpen ? tr('Keep talking') : tr('Talk')}</button>
              {harder && !npc.visitOpen && <button type="button" className="world-button" disabled={busy} onClick={() => onTalk(harder)}>{tr('Next level: {level}', { level: tr(difficultyLabel(harder)) })}</button>}
              {onWords && !welcome && <button type="button" className="world-button" onClick={onWords}>{tr('First words')}</button>}
              {onShelves && <button type="button" className="world-button" onClick={onShelves}>{tr('See the shelves')}</button>}
              <button type="button" className="world-button" onClick={() => setGiving(true)}>{tr('Give something')}</button>
            </>}
      </div>
    </div>
  </ScenePanel>
}
