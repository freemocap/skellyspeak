import { useEffect, useState } from 'react'
import { useI18n } from '../../components/localization/i18n'
import { askingPrice } from '../../domain/world/economy'
import { asking, hasGap, phrasesFor, toWrite } from '../../domain/world/phrasebook'
import type { ShopItemArchetype, VillageNpcView, VillageView, WorldCatalog, WorldSnapshot } from '../../generated/contracts'
import { languageFor } from '../../platform/ipc/tauri'
import { useVisibleEffort } from '../../state/learning/EffortProgressContext'
import { useNavigationStore } from '../../state/navigation/navigation'
import { earnedAfter, lastEntry, useWorldStore, villagerBehind } from '../../state/world/world'
import { Coins, Hearts } from './Counters'
import { FirstWords } from './FirstWords'
import { Glyph } from './PixelArt'
import { Portrait } from './Portrait'
import { calledIn } from './residents'
import { ScenePanel } from './ScenePanel'
import { Replies } from './talk/Replies'
import { ItemPicture } from './town/Goods'

/** Puts a line into the message being written: all of what the learner will say, or
 * only the start of it. */
type Write = (text: string, whole: boolean) => void

/** The row over a conversation with somebody from a village, where it fills the page: the
 * way back there, who this is, how far the visit has got, what the learner came for, and
 * the coins it has earned. It shows whenever the partner is a villager, however the chat
 * was opened. In the village itself the same conversation is a window; see `talk/`. */
export function VisitStrip({ contactId, replies, active, onWrite }: {
  contactId: string | null
  /** How often they have answered in the open conversation. */
  replies: number
  active: boolean
  onWrite: Write
}) {
  const catalog = useWorldStore(state => state.catalog)
  const snapshot = useWorldStore(state => state.snapshot)
  const met = villagerBehind(contactId, snapshot)
  if (!active || !catalog || !snapshot || !met) return null
  return <Visit key={met.host.id} catalog={catalog} snapshot={snapshot} village={met.village} host={met.host} replies={replies} onWrite={onWrite} />
}

function Visit({ catalog, snapshot, village, host, replies, onWrite }: { catalog: WorldCatalog; snapshot: WorldSnapshot; village: VillageView; host: VillageNpcView; replies: number; onWrite: Write }) {
  const tr = useI18n()
  const { visit, refresh, headTo, heard, endVisit } = useWorldStore()
  const effort = useVisibleEffort().value
  // A reply that was understood is paid the next time the village is read, and so is a whole visit.
  useEffect(() => { void refresh() }, [refresh, replies, effort?.partnerUnderstood, effort?.revisionsSent])
  const [opened] = useState(() => lastEntry(snapshot))
  const here = visit?.npcId === host.id ? visit : null
  useEffect(() => { if (here) heard(replies) }, [here, heard, replies])
  const earned = earnedAfter(snapshot, here?.since ?? opened)
  const [taken, setTaken] = useState<ShopItemArchetype | null>(null)
  const [helping, setHelping] = useState(false)
  const errand = catalog.templates.shop_items.find(item => item.id === here?.errand)
  const language = languageFor(village.languageId, village.varietyId)
  const phrases = phrasesFor(catalog.phrasebook, village.languageId, village.varietyId)
  const back = tr('Back to {village}', { village: village.name })
  const over = replies >= host.visitReplies
  return <>
    <aside className="visit-strip" aria-label={village.name}>
      <button type="button" className={over ? 'world-button primary visit-back' : 'world-button visit-back'} aria-label={over ? tr('Say goodbye') : back} title={over ? back : undefined}
        onClick={() => { if (over) endVisit(); headTo(village.id); useNavigationStore.getState().openWorld() }}>
        <Glyph name="home" /><span>{over ? tr('Say goodbye') : back}</span>
      </button>
      <Portrait look={host.look} id={host.id} close scale={1} />
      <strong className="visit-name" lang={language?.languageTag} dir={language?.direction ?? 'auto'}>{host.displayName}</strong>
      <span className="visit-hearts"><Hearts level={host.hearts} /></span>
      <Replies said={replies} whole={host.visitReplies} />
      {errand ? <Errand item={errand} catalog={catalog} snapshot={snapshot} village={village} host={host} onWrite={onWrite} onTaken={() => setTaken(errand)} />
        : taken ? <span className="visit-errand" role="status"><ItemPicture item={taken} scale={1} /><span>{tr('In your bag: {item}', { item: tr(taken.label) })}</span></span>
          : over ? <span className="visit-hint">{tr('Or stay and talk as long as you like.')}</span>
            : earned === 0 && <span className="visit-hint">{tr('Every reply {name} understands earns coins.', { name: calledIn(village.languageId, host, tr.locale) })}</span>}
      {earned > 0 && <span key={earned} className="visit-earned" role="img" aria-label={tr('Earned on this visit: {count} coins', { count: earned })}><Coins amount={earned} gained /></span>}
      {phrases && language && <button type="button" className="world-button visit-words" aria-label={tr('First words')} aria-expanded={helping} onClick={() => setHelping(!helping)}><Glyph name="book" /><span>{tr('First words')}</span></button>}
    </aside>
    {helping && phrases && language && <div className="visit-drop">
      <ScenePanel label={tr('First words')} stays onClose={() => setHelping(false)} heading={<>
        <h2 className="world-heading">{tr('First words')}</h2>
        <p className="world-note">{tr('Press a line to write it in your message.')}</p>
      </>}>
        <FirstWords phrases={phrases} language={language} varietyId={village.varietyId} onWrite={({ text }) => onWrite(toWrite(text), !hasGap(text))} />
      </ScenePanel>
    </div>}
  </>
}

/** Something the learner came to ask for, with the sentence that does it. Being
 * understood is what makes it cheaper, so the price appears once that has happened. */
function Errand({ item, catalog, snapshot, village, host, onWrite, onTaken }: {
  item: ShopItemArchetype; catalog: WorldCatalog; snapshot: WorldSnapshot; village: VillageView; host: VillageNpcView; onWrite: Write; onTaken: () => void
}) {
  const tr = useI18n()
  const { busy, buyItem } = useWorldStore()
  const label = tr(item.label)
  const price = askingPrice(catalog.behavioralShaping, item.base_cost)
  const short = price - snapshot.coinBalance
  const sentence = asking(catalog.phrasebook, village.languageId, village.varietyId, item.id)
  const language = languageFor(village.languageId, village.varietyId)
  const take = async () => { if (await buyItem(village.id, item.id, 'target_language')) onTaken() }
  const wish = tr('Ask for it: {item}', { item: label })
  return <span className="visit-errand">
    <ItemPicture item={item} scale={1} />
    {host.languageCredits === 0
      ? sentence
        ? <button type="button" className="world-button visit-line" aria-label={`${wish}: ${sentence.text}`} title={sentence.romanized ?? wish} onClick={() => onWrite(sentence.text, true)}><span lang={language?.languageTag} dir={language?.direction}>{sentence.text}</span></button>
        : <span>{wish}</span>
      : short > 0
        ? <span>{tr('{count} more coins for: {place}', { count: short, place: label })}</span>
        : <button type="button" className="world-button primary" disabled={busy} aria-label={tr('Buy it: {item}, {count} coins', { item: label, count: price })} onClick={() => void take()}>{tr('Buy')}<Coins amount={price} /></button>}
  </span>
}
