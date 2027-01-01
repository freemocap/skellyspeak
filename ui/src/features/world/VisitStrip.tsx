import { useEffect, useState } from 'react'
import { useI18n } from '../../components/localization/i18n'
import { OwnName } from '../../components/localization/OwnName'
import type { TakeLine } from '../../domain/conversation/answer-ways'
import { hasGap, phrasesFor } from '../../domain/world/phrasebook'
import { talkIn } from '../../domain/world/talk'
import type { VillageNpcView, VillageView, WorldCatalog } from '../../generated/contracts'
import { languageFor } from '../../platform/ipc/tauri'
import { useVisibleEffort } from '../../state/learning/EffortProgressContext'
import { useNavigationStore } from '../../state/navigation/navigation'
import { useWorldStore, villagerBehind } from '../../state/world/world'
import { FirstWords } from './FirstWords'
import { Glyph } from './PixelArt'
import { Portrait } from './Portrait'
import { calledIn, goingOn } from './residents'
import { ScenePanel } from './ScenePanel'
import { Friendship, ThornsLeft } from './Signs'

/** The row over a conversation with somebody from a village, where it fills the page: the
 * way back there, who this is and what is going on with them. It shows whenever the partner is a
 * villager, however the chat was opened. In the village itself the same conversation is a window,
 * and what it is about can be seen around it; see `talk/`. */
export function VisitStrip({ contactId, replies, active, onWrite }: {
  contactId: string | null
  /** How often they have answered in the open conversation. */
  replies: number
  active: boolean
  onWrite: TakeLine
}) {
  const catalog = useWorldStore(state => state.catalog)
  const snapshot = useWorldStore(state => state.snapshot)
  const met = villagerBehind(contactId, snapshot)
  if (!active || !catalog || !snapshot || !met) return null
  return <Visit key={met.host.id} catalog={catalog} village={met.village} host={met.host} languageId={met.languageId} varietyId={met.varietyId} replies={replies} onWrite={onWrite} />
}

function Visit({ catalog, village, host, languageId, varietyId, replies, onWrite }: { catalog: WorldCatalog; village: VillageView; host: VillageNpcView; languageId: string; varietyId: string; replies: number; onWrite: TakeLine }) {
  const tr = useI18n()
  const { visit, refresh, headTo, heard, endVisit } = useWorldStore()
  const effort = useVisibleEffort().value
  // What a reply brings is counted the next time the village is read, and so is a whole visit.
  useEffect(() => { void refresh() }, [refresh, replies, effort?.partnerUnderstood, effort?.revisionsSent])
  const here = visit?.npcId === host.id ? visit : null
  useEffect(() => { if (here) heard(replies) }, [here, heard, replies])
  const name = calledIn(languageId, host, tr.locale)
  const [helping, setHelping] = useState(false)
  const language = languageFor(languageId, varietyId)
  const phrases = phrasesFor(catalog.phrasebook, languageId, varietyId)
  const back = tr('Back to {village}', { village: village.name })
  const inside = here?.inside ?? false
  const going = talkIn(host, inside)
  const over = going.replies !== null && replies >= going.replies
  return <>
    <aside className="visit-strip" aria-label={village.name}>
      <button type="button" className={over ? 'world-button primary visit-back' : 'world-button visit-back'} aria-label={back}
        onClick={() => { if (over) endVisit(); headTo(village.id); useNavigationStore.getState().openWorld() }}>
        <Glyph name="home" /><span>{back}</span>
      </button>
      <Portrait look={host.look} id={host.id} close scale={1} />
      <strong className="visit-name"><OwnName lang={language?.languageTag} dir={language?.direction ?? 'auto'}>{host.displayName}</OwnName></strong>
      <span className="visit-hearts"><Friendship npc={host} name={name} policy={catalog.behavioralShaping} /></span>
      {!host.free && <ThornsLeft village={village} npc={host} name={name} catalog={catalog} />}
      <span className="visit-hint">{over ? tr('Say goodbye when you go.') : goingOn(village, host, tr, inside)}</span>
      {phrases && language && <button type="button" className="world-button visit-words" aria-label={tr('First words')} aria-expanded={helping} onClick={() => setHelping(!helping)}><Glyph name="book" /><span>{tr('First words')}</span></button>}
    </aside>
    {helping && phrases && language && <div className="visit-drop">
      <ScenePanel label={tr('First words')} stays onClose={() => setHelping(false)} heading={<h2 className="world-heading">{tr('First words')}</h2>}>
        <FirstWords phrases={phrases} language={language} varietyId={varietyId} onWrite={({ text, romanized, meaning }) => onWrite(text, !hasGap(text), { romanized, meaning: tr(meaning) })} />
      </ScenePanel>
    </div>}
  </>
}
