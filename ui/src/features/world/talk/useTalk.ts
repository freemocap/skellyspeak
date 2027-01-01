import { createContext, useContext, useMemo, useRef } from 'react'
import { asking, offering, phrasesFor, type LocalPhrases } from '../../../domain/world/phrasebook'
import { talkIn } from '../../../domain/world/talk'
import type { DeedKind, DeedView, PhrasebookLine, SceneProp, ShopItemArchetype, VillageNpcView, VillageView, WorldCatalog } from '../../../generated/contracts'
import { languageFor } from '../../../platform/ipc/tauri'
import { deedsIn, useWorldStore, type Errand } from '../../../state/world/world'

/** What came of something the learner said: something new in the village, or something that changed
 * hands. `goodbye` is the end of the talk, in their own words. */
export type News = { kind: 'wish'; id: string; option: string } | { kind: 'deed'; deed: DeedView }

const goodbyeOf = (news: News): DeedView | null => news.kind === 'deed' && news.deed.kind === 'goodbye' ? news.deed : null

/** How a talk stood when it began. The village goes on while two people talk, and whoever is set free
 * in the middle has something else in mind the moment they are, but the talk is still the same one. */
interface Begun {
  conversation: string
  about: string
  shows: readonly SceneProp[]
  rescue: boolean
  /** Which place this conversation was clearing when it began, and every place's starting state. */
  clearingSlot: string | null
  startPlaces: ReadonlyMap<string, { cleared: number; tier: number }>
  /** Most recent place that gained a patch during this conversation, so spillover stays visible. */
  lastGainedSlot: string | null
  lastCounts: Map<string, number>
  /** How many patches have gone, and after which message the last of them went. */
  gained: { patches: number; said: number | null }
  /** What had come true by then, and what has since. */
  known: Set<string>
  news: { what: readonly News[]; said: number | null } | null
}

const clearedOf = (building: { tier: number; thorns: number; cleared: number }) =>
  building.tier > 0 ? building.thorns : building.cleared

const begunWith = (conversation: string, village: VillageView, host: VillageNpcView, inside: boolean, deeds: readonly DeedView[]): Begun => {
  const { scene, shows } = talkIn(host, inside)
  const clearingSlot = host.clears ?? (!host.free ? host.slotId : null)
  const startPlaces = new Map(village.buildings.map(entry => [entry.slotId, { cleared: clearedOf(entry), tier: entry.tier }]))
  const lastCounts = new Map(village.buildings.map(entry => [entry.slotId, clearedOf(entry)]))
  return { conversation, about: scene, shows, rescue: !host.free, clearingSlot, startPlaces, lastGainedSlot: null, lastCounts, gained: { patches: 0, said: null }, known: new Set(cameTrue(village, deeds).map(({ key }) => key)), news: null }
}

/** What is news: something has changed hands, or the talk is over. Asking for something changes
 * nothing yet, and what could not be done is for them to say. */
const NEWS: readonly DeedKind[] = ['gift', 'purchase', 'order', 'goodbye']
/** Everything that has come true with somebody, the latest deed first. */
const cameTrue = (village: VillageView, deeds: readonly DeedView[]): { key: string; what: News }[] => [
  ...deeds.filter(({ kind }) => NEWS.includes(kind)).map(deed => ({ key: `deed ${deed.sequence}`, what: { kind: 'deed' as const, deed } })),
  ...village.wishes.map(wish => ({ key: `wish ${wish.id}`, what: { kind: 'wish' as const, ...wish } })),
]

/** What somebody came to say, as people here say it, until it has been done. */
function errandOf({ kind, item: id }: Errand, catalog: WorldCatalog, languageId: string, varietyId: string, deeds: readonly DeedView[]): { kind: Errand['kind']; item: ShopItemArchetype; sentence: PhrasebookLine | null } | null {
  const item = catalog.templates.shop_items.find(entry => entry.id === id)
  if (!item || deeds.some(deed => deed.itemId === id && deed.kind === (kind === 'give' ? 'gift' : 'purchase'))) return null
  // Asked for already, it is a yes that is wanted.
  if (kind === 'ask' && deeds.at(0)?.kind === 'request' && deeds[0].itemId === id) return null
  const say = kind === 'give' ? offering : asking
  return { kind, item, sentence: say(catalog.phrasebook, languageId, varietyId, id) }
}

/** Something the learner can ask for or hand over here, with the sentence that does it. */
export interface Sayable { item: ShopItemArchetype; sentence: PhrasebookLine; price: number | null }

/** The conversation that is being held, for everything in its window. */
export const HeldTalk = createContext<Talk | null>(null)
export const useHeldTalk = (): Talk | null => useContext(HeldTalk)

/** The conversation being held in the village: who it is with, how far it has got, and
 * what the learner came for. Once it is over this stays as it was, so that its window can
 * fold away whole. Null as long as nobody has been visited. `said` tells the learner's messages
 * apart: which of them was the last. */
export function useTalk(replies: number, said: number | null = null) {
  const catalog = useWorldStore(state => state.catalog)
  const snapshot = useWorldStore(state => state.snapshot)
  const visit = useWorldStore(state => state.visit)
  const begun = useRef<Begun | null>(null)
  const talk = useMemo(() => {
    const village = snapshot?.villages.find(entry => entry.id === visit?.villageId)
    const host = village?.npcs.find(entry => entry.id === visit?.npcId)
    if (!catalog || !snapshot || !visit || !village || !host) return null
    const deeds = deedsIn(snapshot, visit.conversationId)
    if (begun.current?.conversation !== visit.conversationId) begun.current = begunWith(visit.conversationId, village, host, visit.inside, deeds)
    const start = begun.current
    const languageId = visit.languageId
    const varietyId = visit.varietyId
    const spoken = host.spokenLanguages?.find(entry => entry.languageId === languageId)
    const baseGoing = talkIn(host, visit.inside)
    const going = spoken
      ? {
          ...baseGoing,
          open: visit.inside && host.room ? spoken.roomOpen : spoken.open,
          level: (visit.inside && spoken.roomLevel) ? spoken.roomLevel : spoken.level,
          asks: (visit.inside && spoken.roomAsks) ? spoken.roomAsks : spoken.asks,
          firstLine: visit.inside && host.room ? spoken.roomFirstLine : spoken.firstLine,
        }
      : baseGoing
    const pace = spoken?.pace ?? village.pace
    const difficulty = going.level
    const added = cameTrue(village, deeds).filter(({ key }) => !start.known.has(key))
    for (const { key } of added) start.known.add(key)
    // One message can bring about several things.
    if (added.length > 0) start.news = { what: [...(start.news?.said === said ? start.news.what : []), ...added.map(({ what }) => what).reverse()], said }
    const phrases: LocalPhrases | null = phrasesFor(catalog.phrasebook, languageId, varietyId)
    const news = start.news?.said === said ? start.news.what : []
    const goodbye = news.map(goodbyeOf).find(deed => deed !== null)
    const leave = deeds.filter(({ kind }) => kind === 'goodbye').length
    const { economy_rewards: pays, visits } = catalog.behavioralShaping
    const goods = (ids: readonly { id: string; price: number | null }[], say: typeof asking) => ids.flatMap(({ id, price }): Sayable[] => {
      const item = catalog.templates.shop_items.find(entry => entry.id === id)
      const sentence = item && say(catalog.phrasebook, languageId, varietyId, id)
      return item && sentence ? [{ item, sentence, price }] : []
    })
    // Track total patches loosened across the whole village during this talk, including spillover
    // from one building to the next when `left_for_their_own_talk` caps the first place.
    let totalGained = 0
    let openedBuilding = null as VillageView['buildings'][number] | null
    for (const building of village.buildings) {
      const nowCleared = clearedOf(building)
      const prevCleared = start.lastCounts.get(building.slotId) ?? nowCleared
      if (nowCleared > prevCleared) start.lastGainedSlot = building.slotId
      start.lastCounts.set(building.slotId, nowCleared)
      const initial = start.startPlaces.get(building.slotId)
      if (!initial) continue
      const delta = Math.max(0, nowCleared - initial.cleared)
      totalGained += delta
      if (building.tier > 0 && initial.tier === 0 && !openedBuilding) openedBuilding = building
    }
    if (totalGained > start.gained.patches) start.gained = { patches: totalGained, said }
    const activeSlot = openedBuilding?.slotId ?? start.lastGainedSlot ?? host.clears ?? start.clearingSlot
    const clearingPlace = activeSlot ? village.buildings.find(entry => entry.slotId === activeSlot) : undefined
    const initialTarget = clearingPlace ? start.startPlaces.get(clearingPlace.slotId) : undefined
    const charge = clearingPlace && ((initialTarget?.tier ?? clearingPlace.tier) === 0 || clearingPlace.tier === 0)
      ? {
        building: clearingPlace,
        gone: clearedOf(clearingPlace),
        all: clearingPlace.thorns,
        gained: totalGained,
        /** The last message did it. */
        now: totalGained > 0 && start.gained.said === said,
        ready: openedBuilding !== null,
      }
      : null
    return {
      catalog, snapshot, visit, village, host, going, deeds, replies, about: start.about,
      /** What lies on their counter while they talk about it. */
      shows: start.shows,
      /** They were stuck when it began. */
      rescue: start.rescue,
      /** They were stuck then, and are not any more. */
      freed: start.rescue && host.free,
      /** Bramble-clearing progress accrued during this conversation, for stuck villagers and guides alike. */
      charge,
      /** What has just come of what the learner said, until they say something else. */
      news: news.filter(one => !goodbyeOf(one)),
      /** The learner has taken leave, and that was the last thing they said. It is worth something
       * once, after a talk that was one. */
      left: goodbye ? { ...goodbye, coins: leave === 1 && replies > visits.goodbye_after ? pays.coins_per_goodbye : 0 } : null,
      /** What saying goodbye would bring. */
      parting: leave === 0 ? pays.coins_per_goodbye : null,
      languageId,
      varietyId,
      pace,
      difficulty,
      language: languageFor(languageId, varietyId),
      phrases,
      /** Their story has been told, and the visit is a whole one. It goes on until the learner takes leave. */
      over: leave > 0 || (going.replies !== null && replies >= going.replies),
      errand: visit.errand && errandOf(visit.errand, catalog, languageId, varietyId, deeds),
      /** What can be asked for here at this moment, one sentence for each. */
      shelf: going.asksForWares ? goods(going.wares.filter(ware => !ware.served), asking) : [],
      /** What each thing costs that they serve. */
      prices: new Map(going.wares.filter(ware => ware.served).map(({ id, price }) => [id, price])),
      /** What is in the bag, and how to hand it over. Nothing fits through the thorns. */
      bag: host.free ? goods([...new Set(snapshot.inventory.map(({ itemId }) => itemId))].map(id => ({ id, price: null })), offering) : [],
    }
  }, [catalog, snapshot, visit, replies, said])
  const last = useRef(talk)
  if (talk) last.current = talk
  return last.current
}
export type Talk = NonNullable<ReturnType<typeof useTalk>>
