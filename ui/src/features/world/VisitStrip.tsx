import { useEffect, useState } from 'react'
import { useI18n } from '../../components/localization/i18n'
import { askingPrice } from '../../domain/world/economy'
import type { ShopItemArchetype, VillageNpcView, VillageView, WorldCatalog, WorldSnapshot } from '../../generated/contracts'
import { languageFor } from '../../platform/ipc/tauri'
import { useVisibleEffort } from '../../state/learning/EffortProgressContext'
import { useNavigationStore } from '../../state/navigation/navigation'
import { earnedAfter, lastEntry, useWorldStore, villagerBehind } from '../../state/world/world'
import { Coins, Hearts } from './Counters'
import { Glyph } from './PixelArt'
import { Portrait } from './Portrait'
import { ItemPicture } from './town/Goods'

/** The row over a conversation with somebody from a village: the way back there, who
 * this is, what the learner came for, and the coins this visit has earned. It shows
 * whenever the partner is a villager, however the chat was opened. */
export function VisitStrip({ contactId, active }: { contactId: string | null; active: boolean }) {
  const catalog = useWorldStore(state => state.catalog)
  const snapshot = useWorldStore(state => state.snapshot)
  const met = villagerBehind(contactId, snapshot)
  if (!active || !catalog || !snapshot || !met) return null
  return <Visit key={met.host.id} catalog={catalog} snapshot={snapshot} village={met.village} host={met.host} />
}

function Visit({ catalog, snapshot, village, host }: { catalog: WorldCatalog; snapshot: WorldSnapshot; village: VillageView; host: VillageNpcView }) {
  const tr = useI18n()
  const { visit, refresh, headTo } = useWorldStore()
  const effort = useVisibleEffort().value
  // A reply that was understood is paid the next time the village is read.
  useEffect(() => { void refresh() }, [refresh, effort?.partnerUnderstood, effort?.revisionsSent])
  const [opened] = useState(() => lastEntry(snapshot))
  const here = visit?.npcId === host.id ? visit : null
  const earned = earnedAfter(snapshot, here?.since ?? opened)
  const [taken, setTaken] = useState<ShopItemArchetype | null>(null)
  const errand = catalog.templates.shop_items.find(item => item.id === here?.errand)
  const language = languageFor(village.languageId, village.varietyId)
  const back = tr('Back to {village}', { village: village.name })
  return <aside className="visit-strip" aria-label={village.name}>
    <button type="button" className="world-button visit-back" aria-label={back} onClick={() => { headTo(village.id); useNavigationStore.getState().openWorld() }}>
      <Glyph name="home" /><span>{back}</span>
    </button>
    <Portrait look={host.look} id={host.id} close scale={1} />
    <strong className="visit-name" lang={language?.languageTag} dir={language?.direction ?? 'auto'}>{host.displayName}</strong>
    <span className="visit-hearts"><Hearts level={host.hearts} /></span>
    {errand ? <Errand item={errand} catalog={catalog} snapshot={snapshot} village={village} host={host} onTaken={() => setTaken(errand)} />
      : taken ? <span className="visit-errand" role="status"><ItemPicture item={taken} scale={1} /><span>{tr('In your bag: {item}', { item: tr(taken.label) })}</span></span>
        : earned === 0 && <span className="visit-hint">{tr('Every reply {name} understands earns coins.', { name: host.displayName })}</span>}
    {earned > 0 && <span key={earned} className="visit-earned" role="img" aria-label={tr('Earned on this visit: {count} coins', { count: earned })}><Coins amount={earned} gained /></span>}
  </aside>
}

/** Something the learner came to ask for. Being understood is what makes it cheaper,
 * so the price appears once that has happened. */
function Errand({ item, catalog, snapshot, village, host, onTaken }: {
  item: ShopItemArchetype; catalog: WorldCatalog; snapshot: WorldSnapshot; village: VillageView; host: VillageNpcView; onTaken: () => void
}) {
  const tr = useI18n()
  const { busy, buyItem } = useWorldStore()
  const label = tr(item.label)
  const price = askingPrice(catalog.behavioralShaping, item.base_cost)
  const short = price - snapshot.coinBalance
  const take = async () => { if (await buyItem(village.id, item.id, 'target_language')) onTaken() }
  return <span className="visit-errand">
    <ItemPicture item={item} scale={1} />
    {host.languageCredits === 0
      ? <span>{tr('Ask for it: {item}', { item: label })}</span>
      : short > 0
        ? <span>{tr('{count} more coins for: {place}', { count: short, place: label })}</span>
        : <button type="button" className="world-button primary" disabled={busy} aria-label={tr('Buy it: {item}, {count} coins', { item: label, count: price })} onClick={() => void take()}>{tr('Buy')}<Coins amount={price} /></button>}
  </span>
}
