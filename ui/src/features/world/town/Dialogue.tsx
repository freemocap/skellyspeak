import { useCallback, useState } from 'react'
import { useI18n } from '../../../components/localization/i18n'
import type { InventoryItemView, VillageNpcView, WorldCatalog } from '../../../generated/contracts'
import type { LanguageInfo } from '../../../platform/ipc/tauri'
import { Hearts } from '../Counters'
import { Goods } from './Goods'
import { Portrait } from '../Portrait'
import { occupationOf } from '../residents'
import { ScenePanel } from '../ScenePanel'
import { SpokenLine } from '../SpokenLine'
import type { Covered } from '../covered'

/** Standing in front of somebody: who they are, their hello, and what to do next.
 * The conversation itself opens from here; nothing on this card is made up by AI. */
export function Dialogue({ npc, language, catalog, bag, busy, onTalk, onShelves, onGive, onClose, onCover }: {
  npc: VillageNpcView
  language: LanguageInfo
  catalog: WorldCatalog
  bag: readonly InventoryItemView[]
  busy: boolean
  onTalk: () => void
  /** Set for whoever keeps the shop. */
  onShelves?: () => void
  onGive: (inventoryId: string) => void
  onClose: () => void
  onCover: (covered: Covered) => void
}) {
  const tr = useI18n()
  const [speaking, setSpeaking] = useState(true)
  const [giving, setGiving] = useState(false)
  const finished = useCallback(() => setSpeaking(false), [])
  const { greeting, languageTag, direction } = language
  return <ScenePanel label={npc.displayName} shape="talk" onClose={onClose} onCover={onCover}>
    <Portrait look={npc.look} id={npc.id} speaking={speaking} />
    <div className="dialogue">
      <header className="dialogue-who">
        <h2 className="world-heading"><span lang={languageTag} dir={direction}>{npc.displayName}</span>{npc.romanizedName && <small>{npc.romanizedName}</small>}</h2>
        <p className="world-note">{tr(occupationOf(catalog, npc))}</p>
        <Hearts level={npc.hearts} />
      </header>
      {giving
        ? <Goods items={bag} catalog={catalog} busy={busy} label={tr('Give something')} empty={tr('Your bag is empty. The shop sells things to give.')} onPick={item => onGive(item.id)} />
        : <SpokenLine text={greeting.text} language={languageTag} direction={direction} onSpoken={finished} />}
      {!giving && greeting.romanized && <p className="world-note">{greeting.romanized}</p>}
      <div className="dialogue-choices">
        {giving
          ? <button type="button" className="world-button" onClick={() => setGiving(false)}>{tr('Back')}</button>
          : <>
              <button type="button" className="world-button primary" disabled={busy} onClick={onTalk}>{tr('Talk')}</button>
              {onShelves && <button type="button" className="world-button" onClick={onShelves}>{tr('See the shelves')}</button>}
              <button type="button" className="world-button" onClick={() => setGiving(true)}>{tr('Give something')}</button>
            </>}
      </div>
    </div>
  </ScenePanel>
}
