import { useMemo, useRef } from 'react'
import { askingPrice } from '../../../domain/world/economy'
import { asking, phrasesFor } from '../../../domain/world/phrasebook'
import { languageFor } from '../../../platform/ipc/tauri'
import { useWorldStore } from '../../../state/world/world'

/** The conversation being held in the village: who it is with, how far it has got, and
 * what the learner came for. Once it is over this stays as it was, so that its window can
 * fold away whole. Null as long as nobody has been visited. */
export function useTalk(replies: number) {
  const catalog = useWorldStore(state => state.catalog)
  const snapshot = useWorldStore(state => state.snapshot)
  const visit = useWorldStore(state => state.visit)
  const talk = useMemo(() => {
    const village = snapshot?.villages.find(entry => entry.id === visit?.villageId)
    const host = village?.npcs.find(entry => entry.id === visit?.npcId)
    if (!catalog || !snapshot || !visit || !village || !host) return null
    const errand = catalog.templates.shop_items.find(item => item.id === visit.errand)
    return {
      catalog, snapshot, visit, village, host,
      language: languageFor(village.languageId, village.varietyId),
      phrases: phrasesFor(catalog.phrasebook, village.languageId, village.varietyId),
      over: replies >= host.visitReplies,
      errand: errand && {
        item: errand,
        price: askingPrice(catalog.behavioralShaping, errand.base_cost),
        /** The sentence that asks for it, where the language has been written down. */
        sentence: asking(catalog.phrasebook, village.languageId, village.varietyId, errand.id),
        /** They have been understood, so it can be bought for less. */
        understood: host.languageCredits > 0,
      },
    }
  }, [catalog, snapshot, visit, replies])
  const last = useRef(talk)
  if (talk) last.current = talk
  return last.current
}
