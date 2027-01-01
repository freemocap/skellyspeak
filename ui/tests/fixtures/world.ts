import { parse } from 'yaml'
import regionsSource from '../../../content/world/world-regions.yaml?raw'
import templatesSource from '../../../content/world/village-templates.yaml?raw'
import phrasebookSource from '../../../content/world/phrasebook.yaml?raw'
import storiesSource from '../../../content/world/stories.yaml?raw'
import localSource from '../../../content/world/local-stories.yaml?raw'
import guestsSource from '../../../content/world/guests.yaml?raw'
import policySource from '../../../content/policies/behavioral-shaping.yaml?raw'
import placesSource from '../../../content/world/places.yaml?raw'
import citiesSource from '../../../content/world/cities.yaml?raw'
import type {
  AnswerWay, BehavioralShapingPolicy, BuildOnLotInput, BuildOnLotResult, CurrencyLedgerEntry, DeedKind, DeedView, EnterPlaceInput, EnterPlaceResult, HeldLand, NpcLanguageView, OpenNpcConversationResult, OverlandPlaceView, OverlandSnapshot, OverlandTold, PersonLook,
  Difficulty, Phrasebook, PhrasebookLanguage, PhrasebookLine, PhrasebookVariety, PurchaseShopItemInput, PurchaseShopItemResult, Resident, SceneProp, TalkView, SteerPaceInput, UpgradeBuildingInput, UpgradeBuildingResult, VillageNpcView, VillageTemplates, VillageView, Ware,
  WorldCatalog, WorldPlace, WorldRegion, WorldRegions, WorldSnapshot,
} from '../../src/generated/contracts'
import { DIFFICULTY_LEVELS } from '../../src/generated/contracts'
import { askingPrice } from '../../src/domain/world/economy'
import { kmTo } from '../../src/domain/world/land'
import { phrasesFor } from '../../src/domain/world/phrasebook'
import { heardAt } from '../../src/domain/world/tongues'
import { createPaceStandIn, type PaceStandIn, type Showed } from './pacing'
import { createNetStandIn, heldKm } from './skellynet'
import { rangeOf } from './town-range'

/// Test and preview fixtures only. The catalog is the bundled content itself. The
/// stand-in under it keeps one learner's villages in memory and follows the prices
/// and unlocks of native/src/world, so screens can be walked through without the app.

const PLAIN: Omit<PersonLook, 'skin' | 'hair' | 'cut' | 'top' | 'bottom'> = { headwear: 'none', skirt: false, apron: null, beard: false, glasses: false }

function readRegions(): WorldRegions {
  const raw = parse(regionsSource) as WorldRegions
  return { ...raw, regions: raw.regions.map(region => ({ ...region, residents: region.residents.map(person => ({ ...person, romanized_name: person.romanized_name ?? null, voice: person.voice ?? null, look: { ...PLAIN, ...person.look } })) })) }
}

/** The phrasebook as Rust hands it over, with everything that was left out filled in. */
function readPhrasebook(): Phrasebook {
  type Lines = Record<string, Pick<PhrasebookLine, 'text'> & Partial<PhrasebookLine>>
  type Said = { notes?: string[]; lines?: Lines; goods?: Lines; asked?: Lines; things?: Lines; openers?: Lines }
  const raw = parse(phrasebookSource) as Omit<Phrasebook, 'languages'> & { languages: Record<string, Said & Pick<PhrasebookLanguage, 'review'> & Partial<Pick<PhrasebookLanguage, 'address'>> & { varieties?: Record<string, Said> }> }
  const each = <T, U>(record: Record<string, T> = {}, turn: (value: T) => U) => Object.fromEntries(Object.entries(record).map(([id, value]) => [id, turn(value)]))
  const line = (said: Lines[string]): PhrasebookLine => ({ romanized: null, ...said })
  const whole = ({ notes = [], lines, goods, asked, things, openers }: Said): PhrasebookVariety => ({ notes, lines: each(lines, line), goods: each(goods, line), asked: each(asked, line), things: each(things, line), openers: each(openers, line) })
  return { ...raw, languages: each(raw.languages, ({ review, address = null, varieties, ...said }) => ({ review, address, ...whole(said), varieties: each(varieties, whole) })) }
}

interface Story { villager: string; first?: Scene; thorns: Scene[]; freed?: Scene; later: Scene[] }
interface Beat { answers?: string[]; wares?: boolean }
interface Scene { id: string; title: string; inside?: boolean; shows?: SceneProp[]; beats: Beat[] }
interface Wish { id: string; villager: string; options: string[] }
/** What goes on in a village, which only Rust hands on, a title and a few answers at a time. */
export const stories = parse(storiesSource) as { villagers: Story[]; wishes: Wish[]; back: Beat; then: Beat[]; more: Beat[] }
/** What somebody asks after so many answers: once their story has been told, one thing after the other that they would like to know. */
const asked = ({ beats }: Scene, nth: number): Beat => beats[nth]?.answers?.length ? beats[nth] : beats[nth] ? stories.then[0] : stories.more[(nth - beats.length) % stories.more.length]
/** How somebody is met at a place of the map, and who stands at something to see. */
export const localStories = parse(localSource) as { arrivals: (Scene & { at: string[] })[]; sights: { id: string; at: string[]; title: string; beats: Beat[]; later: Beat[] }[] }
/** Who sits at the tables of a café, and what they talk about there. */
export const guestBook = parse(guestsSource) as { at_first: number; chairs: number; neighbors: number; scenes: (Scene & { again?: boolean; needs?: ('shop' | 'learned')[] })[] }
/** A number that belongs to a story at one place, so that neighbors do not begin with the same one. */
const lot = (place: string, id: string) => [...place + id].reduce((sum, letter) => Math.imul(sum ^ letter.charCodeAt(0), 16_777_619) >>> 0, 2_166_136_261)

interface WrittenPlaceDoc {
  id: string
  name: string
  kind: 'village' | 'sight'
  lat: number
  lon: number
  known_for: string
  icon: string | null
  landing?: boolean
  who?: string
  gives?: string
  tale?: string
}
const writtenPlaces = (parse(placesSource) as { places: WrittenPlaceDoc[] }).places

/** Everywhere there is somebody, as Rust hands it over, but for the small places that were settled by
 * chance: there are thousands of them, and no screen depends on them. */
function readPlaces({ regions, open_languages: ready }: WorldRegions): WorldPlace[] {
  const { cities } = parse(citiesSource) as { cities: { id: string; name: string; own?: string; lat: number; lon: number; people: number; capital?: boolean; icon?: string; known_for: string; who: string }[] }
  return [
    ...cities.map(({ id, name, own = '', lat, lon, people, capital = false, icon = null, known_for: knownFor, who }): WorldPlace => ({ id, name, own, lat, lon, kind: icon ? 'sight' : 'city', icon, knownFor, who, landing: false, people: people || null, capital })),
    ...regions.filter(region => ready.includes(region.default_language)).map(({ id, label, coordinates, architecture_seed: known, residents }): WorldPlace => {
      const guide = residents.find(({ villager }) => villager === 'guide')
      return { id, name: label, own: '', lat: coordinates.lat, lon: coordinates.lon, kind: 'village', icon: null, knownFor: known.toLowerCase(), who: guide?.romanized_name ?? guide?.name ?? '', landing: true, people: null, capital: false }
    }),
    ...writtenPlaces.map(({ id, name, lat, lon, kind, icon, known_for: knownFor, who = '', landing = false }): WorldPlace => ({ id, name, own: '', lat, lon, kind, icon, knownFor, who, landing, people: null, capital: false })),
  ]
}

const worldRegions = readRegions()
export const worldCatalog: WorldCatalog = {
  regions: worldRegions,
  places: readPlaces(worldRegions),
  templates: parse(templatesSource) as VillageTemplates,
  phrasebook: readPhrasebook(),
  behavioralShaping: parse(policySource) as BehavioralShapingPolicy,
  policyHash: 'fixture',
}

const NOW = '2026-12-23T18:00:00.000Z'
/** What there is to talk about with somebody before anybody has looked. */
const SILENCE: TalkView = { scene: '', inside: false, shows: [], firstLine: null, answers: [], onward: [], wares: [], asksForWares: false, open: false, level: DIFFICULTY_LEVELS[0], asks: 'word', replies: null, understood: 0 }
const { behavioralShaping: policy, templates: content } = worldCatalog
const refuse = (message: string): never => { throw { code: 'validation', message, retryable: false } }

export interface WorldStandIn {
  readonly snapshot: WorldSnapshot
  /** What the native side would answer, or undefined for commands that are not its own. */
  answer: (command: string, args: unknown) => unknown
  /** One message to a villager that they answered and understood: coins and a patch of thorns. As
   * many as a visit has finish it. */
  understand: (npcId: string, way?: AnswerWay, showed?: Partial<Showed>) => void
  /** The rule by which talks follow the learner. */
  pace: PaceStandIn
  /** One that says something they wanted decided. */
  decide: (npcId: string, option: string) => void
  /** One that does something by being said, in these words: it gives, buys or orders `item`, or takes
   * leave. `turnId` is the message it was. */
  does: (npcId: string, kind: DeedKind, item: string, words: string, turnId?: string) => void
  /** Something is in the bag. */
  carry: (item: string) => void
  /** Something that has a screen of its own has paid. */
  earn: (villageId: string, coins: number, kind: string) => void
  /** Something else hangs in its gym. */
  equip: (villageId: string) => void
  /** What a conversation is about, by the id of the scene, and where it is held; null for one that is
   * no visit. */
  about: (conversationId: string) => { scene: string; inside: boolean } | null
}

/** One visit with somebody, as far as it has got. */
interface Held { conversationId: string; scene: Scene; inside: boolean; replies: number; /** How far they have got with what they have to say. */ beat: number; /** After how many of them they were free. */ rescued: number | null; left: boolean; /** They have asked whether the learner takes something, or gives it. */ waits: 'request' | 'offer' | null }

/** What stands open in the villages a learner already has, unless they are to be `asleep`. In one that
 * is founded only the welcome center does. */
const OPEN = ['welcome', 'plaza', 'shop', 'home']
export interface StandInOptions { regionId?: string; coins?: number; tiers?: Record<string, number>; cleared?: Record<string, number>; wishes?: Record<string, string>; /** Regions, or any place of the map. One with its language, `city-belmopan:english`, has a translator to the others, and `city-madrid+cafe+gym` has these open. */ villages?: string[]; asleep?: boolean; /** Where they stand in everything already: how much they follow, and how much they can say. */ stands?: readonly [number, number]; /** What stands where the garden is in these villages, as empty lots only come with small places. */ instead?: 'gym' | 'lot'; /** The place, any of the map, that somebody in the first of these villages has told about. */ told?: string }

/** How somebody there tells about a place elsewhere, once there is somebody. */
function toldIn(village: VillageView | undefined): OverlandTold | null {
  const by = village?.npcs[0]?.displayName
  if (!village || by === undefined) return null
  const { name, languageId, varietyId, globeLat: fromLat, globeLon: fromLon } = village
  return { by, whereName: name, turnId: null, said: SISTER[languageId] ?? SISTER.spanish, createdAt: NOW, fromLat, fromLon, languageId, varietyId }
}
/** My sister lives there. Say hello to her, please! */
const SISTER: Readonly<Record<string, string>> = { spanish: 'Mi hermana vive allí. ¡Saluda a mi hermana, por favor!', arabic: 'أُخْتِي سَاكْنِة هُنَاك. سَلِّم عَلَى أُخْتِي، لَوْ سَمَحْت!' }

export function createWorldStandIn(options: StandInOptions = {}): WorldStandIn {
  const placed = (archetypeId: string) => archetypeId === 'garden' && options.instead ? options.instead : archetypeId
  const standsOpen = (archetypeId: string) => ['welcome', 'lot', 'gym'].includes(archetypeId)
  /** What was put into the gym of a village besides the bar. */
  const bags = new Map<string, number>()
  const buildOverland = (villages: VillageView[]): OverlandSnapshot => {
    const places: OverlandPlaceView[] = []
    const seen = new Set<string>()
    const toTongues = (lat: number, lon: number) =>
      heardAt(lat, lon).map(t => ({ code: t.code, name: t.name, own: t.own }))
    for (const [idx, v] of villages.entries()) {
      seen.add(v.regionId)
      const wp = writtenPlaces.find(p => p.id === v.regionId)
      const free = v.awake
      const heart = idx === 0
      const range = v.kind === 'village' ? rangeOf(v, worldCatalog, bags.get(v.id)) : null
      const reachKm = free ? heldKm(v.kind === 'sight', net.rankOf(v.id), range) : heart ? 75 : 0
      places.push({
        id: v.regionId,
        name: v.name,
        kind: v.kind,
        lat: v.globeLat,
        lon: v.globeLon,
        knownFor: wp?.known_for ?? '',
        icon: wp?.icon ?? null,
        who: wp?.who ?? '',
        gives: wp?.gives ?? '',
        tale: wp?.tale ?? null,
        landing: wp?.landing ?? false,
        status: free ? 'free' : 'caught',
        free,
        heart,
        order: idx + 1,
        reachKm,
        done: 0,
        castTotal: 0,
        villageId: v.id,
        range,
        lostAt: null,
        told: null,
        languages: toTongues(v.globeLat, v.globeLon),
      })
    }
    for (const wp of writtenPlaces) {
      if (!wp.landing || seen.has(wp.id)) continue
      places.push({
        id: wp.id,
        name: wp.name,
        kind: wp.kind,
        lat: wp.lat,
        lon: wp.lon,
        knownFor: wp.known_for,
        icon: wp.icon,
        who: wp.who ?? '',
        gives: wp.gives ?? '',
        tale: wp.tale ?? null,
        landing: true,
        status: 'landing',
        free: false,
        heart: false,
        order: 0,
        reachKm: 0,
        done: 0,
        castTotal: 0,
        villageId: null,
        range: null,
        lostAt: null,
        told: null,
        languages: toTongues(wp.lat, wp.lon),
      })
    }
    const elsewhere = worldCatalog.places.find(({ id }) => id === options.told), told = toldIn(villages[0])
    if (elsewhere && told) {
      const { id, name, kind, lat, lon, knownFor, who } = elsewhere, known = places.find(place => place.id === id)
      if (known) known.told = told
      else places.push({
        id, name, kind: kind === 'sight' ? 'sight' : 'village', lat, lon, knownFor, icon: null, who, gives: '', tale: null, landing: false, status: 'told', free: false, heart: false, order: 0,
        reachKm: 0, done: 0, castTotal: 0, villageId: null, range: null, lostAt: null, told, languages: toTongues(lat, lon),
      })
    }
    const members = places.filter(p => p.reachKm > 0).map(p => p.id)
    return {
      places,
      rings: members.length > 0 ? [{ heartId: members[0], members, lastTalkedAt: NOW }] : [],
      paceDays: 0,
    }
  }

  /** How many thousand people live there or right beside it; see `match_city_people_k`. */
  const peopleAt = (id: string, at: { lat: number; lon: number }): number | null => {
    const near = (km: number, places: WorldPlace[]) => places.filter(place => place.people && kmTo(place, at) <= km).sort((one, other) => kmTo(one, at) - kmTo(other, at)).at(0)?.people ?? null
    return worldCatalog.places.find(place => place.id === id)?.people || near(45, worldCatalog.places.filter(({ kind }) => kind === 'city')) || near(25, worldCatalog.places)
  }
  const brought = (options.villages ?? []).flatMap(town => town.split('+')[0].split(':')[1] ?? [])
  const net = createNetStandIn({
    towns: () => state.villages.map(village => {
      const { id: villageId, regionId: placeId, name, globeLat: lat, globeLon: lon, languageId, varietyId, kind, awake } = village
      return { villageId, placeId, name, lat, lon, languageId, varietyId, peopleK: peopleAt(placeId, { lat, lon }), sight: kind === 'sight', online: awake, range: kind === 'village' ? rangeOf(village, worldCatalog, bags.get(villageId)) : null }
    }),
    places: () => worldCatalog.places,
    bridged: () => new Set(state.villages.flatMap(({ languageId }) => brought.filter(language => language !== languageId).map(language => [language, languageId].sort().join('|')))),
  })
  let state: WorldSnapshot = {
    sessionId: 'fixture-session', coinBalance: options.coins ?? policy.onboarding.starting_coins,
    activeVillageId: null, villages: [], inventory: [], recentLedger: [], recentDeeds: [],
    behavioralState: {
      policyId: policy.policy_id, activeVillageId: null, quietModeEnabled: false, onboardingStep: policy.onboarding.arrival_steps[0], onboardingCompleted: false,
      consecutiveStruggleTurns: 0, consecutiveIndependentTurns: 0, recentFrictionSessions: 0, lastActiveAt: null, lastRepairedConstructId: null,
      repairPayoffTurnsRemaining: 0, ringPaceDays: 0, updatedAt: NOW,
    },
    overland: buildOverland([]),
  }
  const pace = createPaceStandIn(policy, () => NOW)
  /** Finished visits at a level that was chosen, for each language. */
  const finished = new Map<string, number>()
  const stand = (spoken: { languageId: string; varietyId: string }, [understanding, speaking]: readonly [number, number]) => {
    pace.steer({ ...spoken, steer: { kind: 'place', side: 'understanding', step: understanding } }); pace.steer({ ...spoken, steer: { kind: 'place', side: 'speaking', step: speaking } })
  }
  let count = 0
  const fresh = (kind: string) => `${kind}-${++count}`

  const record = (villageId: string, delta: number, reason: string, sourceKind: string, sourceId: string, metadata: Record<string, unknown> = {}) => {
    const entry: CurrencyLedgerEntry = { sequence: ++count, id: `entry-${count}`, villageId, currencyKind: 'coins', delta, reason, sourceKind, sourceId, policyId: policy.policy_id, metadata, createdAt: NOW }
    state = { ...state, coinBalance: state.coinBalance + delta, recentLedger: [entry, ...state.recentLedger] }
  }
  const placeOf = (village: VillageView, slotId: string) => village.buildings.find(entry => entry.slotId === slotId)!
  /** Every visit with each villager, the last one last. */
  const visits = new Map<string, Held[]>()
  const usual = (npc: Pick<VillageNpcView, 'role'>, scene?: Scene) => npc.role === 'guest' && scene ? scene.beats.length - 1 : npc.role === 'guide' ? policy.visits.guide_replies : policy.visits.replies
  const regionOf = (npc: VillageNpcView): WorldRegion => worldCatalog.regions.regions.find(({ id }) => id === npc.guest!.regionId)!
  /** Whoever sits at the tables of the café, and one more after each improvement. The app has other people come every
   * day; here it is always the same ones. */
  const atTables = (village: VillageView): VillageNpcView[] => {
    const cafe = village.buildings.find(({ archetypeId }) => archetypeId === 'cafe')
    const chairs = cafe && cafe.tier > 0 ? Math.min(guestBook.chairs, guestBook.at_first + cafe.tier - 1) : 0
    const known = village.npcs.filter(npc => npc.guest)
    if (known.length >= chairs) return known.slice(0, chairs)
    const taken = new Set(village.npcs.map(npc => npc.displayName))
    const from = (speak: boolean) => worldCatalog.regions.regions.filter(region => region.id !== village.regionId && (region.default_language === village.languageId) === speak)
      .flatMap(region => region.residents.filter(person => !taken.has(person.name)).map((person, nth) => ({ region, person, order: nth * 1000 + lot(village.regionId, region.id) % 1000 }))).sort((one, other) => one.order - other.order)
    return [...from(true).slice(0, guestBook.neighbors), ...from(false)].slice(0, chairs).map(({ region, person }, seat) => known[seat] ?? {
      id: `${village.id}:guest:${region.id}:${person.villager}`, slotId: cafe!.slotId, templateNpcId: `guest:${region.id}:${person.villager}`, role: 'guest', guest: { seat, regionId: region.id },
      displayName: person.name, romanizedName: person.romanized_name, look: person.look, personalitySeed: '', contactId: null, friendshipXp: 0, hearts: 0, storyHooks: [], lastVisitedAt: null,
      free: true, asks: false, clears: null, visits: 0, spokenLanguages: [], lastLanguageId: null, room: null, talk: SILENCE,
    })
  }
  const wares = (village: VillageView, npc: Pick<VillageNpcView, 'role' | 'slotId'>): Ware[] => {
    const { tier } = placeOf(village, npc.slotId)
    if (npc.role === 'barista' && tier > 0) return content.menu.map(({ phrase, price }) => ({ id: phrase, price, served: true }))
    return npc.role === 'shopkeeper' ? content.shop_items.filter(item => item.required_shop_tier <= tier).map(item => ({ id: item.id, price: askingPrice(policy, item.base_cost), served: false })) : []
  }
  /** The scenes that take turns inside somebody's place or in front of it; see `VillagerStory::turns`. */
  const turns = (story: Story, inside: boolean, isNew: boolean, thorns: boolean, undecided: boolean): Scene[] => {
    if (story.first && isNew) return [story.first]
    if (thorns && !story.first) return inside ? [] : story.thorns
    if (story.freed && undecided && !inside) return [story.freed]
    return (thorns ? story.thorns : story.later).filter(scene => (scene.inside ?? false) === inside)
  }
  /** What there is to talk about there, and the visit it belongs to if one is going on. */
  const next = (village: VillageView, npc: VillageNpcView, inside: boolean): { scene: Scene; going: Held | null } | null => {
    const had = (visits.get(npc.id) ?? []).filter(visit => visit.replies > 0)
    if (npc.guest) {
      const going = had.filter(visit => !visit.left && !over(visit, npc, true)).at(-1) ?? null
      const open = { shop: village.buildings.some(({ archetypeId, tier }) => archetypeId === 'shop' && tier > 0), learned: regionOf(npc).default_language !== village.languageId }
      const scenes = guestBook.scenes.filter(scene => (scene.again ?? false) === had.length > 0 && (scene.needs ?? []).every(need => open[need]))
      return inside ? { scene: going?.scene ?? { ...scenes[npc.guest.seat % scenes.length], inside }, going } : null
    }
    const story = stories.villagers.find(entry => entry.villager === npc.templateNpcId)!
    const free = placeOf(village, npc.slotId).tier > 0
    const going = had.filter(visit => visit.inside === inside && !visit.left && !over(visit, npc, free)).at(-1) ?? null
    if (going) return { scene: going.scene, going }
    const thorns = story.first ? village.buildings.some(place => place.tier === 0) : !free
    const mapped = !worldCatalog.regions.regions.some(({ id }) => id === village.regionId)
    if (village.kind === 'sight') {
      const kind = worldCatalog.places.find(({ id }) => id === village.regionId)?.icon ?? 'mountain'
      const told = localStories.sights.filter(({ at }) => at.includes(kind)).sort((a, b) => lot(village.regionId, a.id) - lot(village.regionId, b.id))
      const { id, title, beats, later } = told[village.npcs.findIndex(one => one.id === npc.id) % told.length]
      return inside ? null : { scene: free ? { id: `${id}-later`, title: '{name} is glad to see you again.', beats: later } : { id: `${id}-stuck`, title, beats }, going: null }
    }
    if (mapped && story.first && inside && had.length === 0) {
      const arrivals = localStories.arrivals.filter(({ at }) => at.includes('any')).sort((a, b) => lot(village.regionId, a.id) - lot(village.regionId, b.id))
      return { scene: { ...arrivals[0], inside: true }, going: null }
    }
    const wish = stories.wishes.find(entry => entry.villager === npc.templateNpcId)
    const scenes = turns(story, inside, had.length === 0 && !mapped, thorns, wish !== undefined && !village.wishes.some(({ id }) => id === wish.id))
    return scenes.length > 0 ? { scene: scenes[had.filter(visit => scenes.includes(visit.scene)).length % scenes.length], going: null } : null
  }
  const lengthOf = (visit: Held, npc: Pick<VillageNpcView, 'role'>, free: boolean): number | null => visit.rescued ?? (free ? usual(npc, visit.scene) : null)
  const over = (visit: Held, npc: Pick<VillageNpcView, 'role'>, free: boolean) => { const length = lengthOf(visit, npc, free); return length !== null && visit.replies >= length }
  /** Everything about a village that follows from what has happened in it. */
  const follow = (village: VillageView): VillageView => {
    const order = content.templates.find(entry => entry.id === village.templateId)!.layout_slots.map(slot => slot.slot_id)
    const closed = order.map(slotId => placeOf(village, slotId)).filter(place => place.tier === 0)
    const awake = village.buildings.some(place => place.archetypeId === 'plaza' && place.tier > 0)
    const openers = phrasesFor(worldCatalog.phrasebook, village.languageId, village.varietyId)?.openers
    const { level } = pace.now(village), view = pace.view(village)
    const well = (finished.get(village.languageId) ?? 0) >= policy.visits.next_level_after
    const nextDifficulty = !view.follows && well ? DIFFICULTY_LEVELS[DIFFICULTY_LEVELS.indexOf(level) + 1] ?? null : null
    return { ...village, awake, difficulty: level, nextDifficulty, pace: view, npcs: [...village.npcs.filter(npc => !npc.guest), ...atTables(village)].map(npc => {
      const place = placeOf(village, npc.slotId)
      const free = place.tier > 0
      const all = visits.get(npc.id) ?? []
      const met = all.some(visit => visit.replies > 0)
      const wish = stories.wishes.find(entry => entry.villager === npc.templateNpcId)
      const undecided = wish !== undefined && !village.wishes.some(({ id }) => id === wish.id)
      const view = (inside: boolean): TalkView | null => {
        const there = next(village, npc, inside)
        if (!there) return null
        const { scene, going } = there
        const last = going ?? all.filter(visit => visit.inside === inside && visit.replies > 0).at(-1)
        // Whatever answers the last thing they said, or else the first thing they will say.
        const beat = asked(scene, going?.beat ?? 0)
        const onward = !going && last && !last.left ? asked(last.scene, last.beat).answers ?? [] : []
        const { giving, buying } = worldCatalog.phrasebook.suggestions
        // A talk that is going on stays where it began.
        const { level, asks } = pace.now(village, going?.conversationId)
        const answers = going?.waits ? going.waits === 'offer' ? giving : buying : beat.answers ?? []
        const zero = level === 'absolute_zero' || (level === 'beginner' && !met)
        return {
          level, asks, scene: scene.title, inside, shows: scene.shows ?? [], answers, onward, wares: wares(village, npc), asksForWares: !going?.waits && (beat.wares ?? false), open: going !== null,
          firstLine: going || !zero ? null : openers?.find(({ id }) => id === scene.id)?.text ?? null, replies: last ? lengthOf(last, npc, free) : free ? usual(npc, scene) : null, understood: last?.replies ?? 0,
        }
      }
      const room = view(true)
      const talk = view(false) ?? room!
      const visitCount = all.filter(visit => visit.replies > 0).length
      const spokenLanguages: NpcLanguageView[] = [{
        languageId: village.languageId,
        varietyId: village.varietyId,
        contactId: npc.contactId,
        open: talk.open,
        roomOpen: room?.open ?? false,
        level: talk.level,
        asks: talk.asks,
        roomLevel: room?.level ?? null,
        roomAsks: room?.asks ?? null,
        firstLine: talk.firstLine,
        roomFirstLine: room?.firstLine ?? null,
        pace: village.pace,
        visits: visitCount,
      }]
      if (npc.guest) {
        const home = worldCatalog.regions.regions.find(r => r.id === npc.guest!.regionId)
        if (home && home.default_language !== village.languageId && worldCatalog.regions.open_languages.includes(home.default_language)) {
          const homePace = pace.view({ languageId: home.default_language, varietyId: home.default_variety })
          const homeNow = pace.now({ languageId: home.default_language, varietyId: home.default_variety })
          spokenLanguages.push({
            languageId: home.default_language,
            varietyId: home.default_variety,
            contactId: null,
            open: false,
            roomOpen: false,
            level: homeNow.level,
            asks: homeNow.asks,
            roomLevel: homeNow.level,
            roomAsks: homeNow.asks,
            firstLine: null,
            roomFirstLine: null,
            pace: homePace,
            visits: 0,
          })
        }
      }
      return {
        ...npc, free, talk, room, visits: visitCount, spokenLanguages,
        asks: free && undecided, clears: npc.guest ? null : (free ? closed.find(({ thorns, cleared }) => thorns - cleared > policy.thorns.left_for_their_own_talk) : place)?.slotId ?? null,
      }
    }) }
  }
  const change = (villageId: string, edit: (village: VillageView) => VillageView) => {
    const villages = state.villages.map(village => village.id === villageId ? follow(edit(village)) : village)
    state = { ...state, villages, overland: buildOverland(villages) }
  }
  const befriend = (villageId: string, npcId: string, xp: number) => {
    let heart = 0
    change(villageId, village => ({ ...village, npcs: village.npcs.map(npc => {
      if (npc.id !== npcId) return npc
      const friendshipXp = npc.friendshipXp + xp
      const hearts = Math.floor(friendshipXp / policy.growth.friendship_xp_per_heart)
      if (hearts > npc.hearts) heart = hearts
      return { ...npc, friendshipXp, hearts }
    }) }))
    if (heart > 0) record(villageId, policy.economy_rewards.coins_per_new_heart, 'favor_completed', 'bonus_drop', `heart:${npcId}:${heart}`, { kind: 'newHeart', npcId, heart })
  }
  /** Everywhere the same is spoken, the learner stands at the same place. */
  const practise = (languageId: string, visits: number) => {
    finished.set(languageId, visits)
    state = { ...state, villages: state.villages.map(village => village.languageId === languageId ? follow(village) : village) }
  }
  const villageOf = (id: string) => state.villages.find(village => village.id === id) ?? refuse('That village could not be found.')
  /** A first step taken moves the learner on to the next one, but never back. */
  const arrive = (step: string, next: string) => {
    const steps = [...policy.onboarding.arrival_steps, 'completed']
    const at = steps.indexOf(state.behavioralState.onboardingStep)
    if (at <= steps.indexOf(step)) state = { ...state, behavioralState: { ...state.behavioralState, onboardingStep: next, onboardingCompleted: next === 'completed' } }
  }

  const residentOf = (region: WorldRegion, languageId: string, varietyId: string, villager: string): Resident => {
    const speaking = worldCatalog.regions.regions.filter(entry => entry.default_language === languageId)
    const home = speaking.find(entry => entry.id === region.id) ?? speaking.find(entry => entry.default_variety === varietyId) ?? speaking[0]
    return home?.residents.find(person => person.villager === villager) ?? refuse(`Nobody fills the role ${villager}.`)
  }
  /** Whoever belongs to a village by what stands in it. Nobody lives on an empty lot. */
  const residentsOf = (village: VillageView): VillageNpcView[] => {
    const region = worldCatalog.regions.regions.find(entry => entry.id === village.regionId) ?? worldCatalog.regions.regions[0]
    const template = content.templates.find(entry => entry.id === village.templateId)!
    const homes = template.starter_npcs.filter(({ slot_id: home }) => !standsOpen(placeOf(village, home).archetypeId) || placeOf(village, home).archetypeId === 'welcome')
    return homes.map(entry => {
      const person = residentOf(region, village.languageId, village.varietyId, entry.id)
      const { role } = content.villagers.find(villager => villager.id === entry.id)!
      return {
        id: `${village.id}:${entry.id}`, slotId: entry.slot_id, templateNpcId: entry.id, role, guest: null,
        displayName: person.name, romanizedName: person.romanized_name, look: person.look, personalitySeed: entry.personality_seed,
        contactId: null, friendshipXp: 0, hearts: 0, storyHooks: [], lastVisitedAt: null,
        free: false, asks: false, clears: null, visits: 0, spokenLanguages: [], lastLanguageId: null, room: null, talk: SILENCE,
      }
    })
  }
  const moveIn = (villageId: string) => change(villageId, village => ({ ...village, npcs: residentsOf(village) }))

  function found(town: string, asleep = options.asleep ?? false): WorldSnapshot {
    const [regionId, languageId = null] = town.split(':')
    if (worldCatalog.places.some(place => place.id === regionId) && !worldCatalog.regions.regions.some(entry => entry.id === regionId)) {
      return enterPlace({ placeId: regionId, languageId, varietyId: null, templateId: null, name: null, land: null, coastal: null, high: null, seaDx: null, seaDy: null, seaNear: null, river: null }, asleep).snapshot
    }
    const region = worldCatalog.regions.regions.find(entry => entry.id === regionId) ?? refuse('Unknown region.')
    const template = content.templates.find(entry => entry.id === region.default_template) ?? refuse('Unknown layout.')
    const speaks = { languageId: region.default_language, varietyId: region.default_variety }
    const id = fresh('village')
    const first = state.villages.length === 0
    if (options.stands) stand(speaks, options.stands)
    const village: VillageView = {
      id, regionId: region.id, templateId: template.id, name: region.label,
      // As every village has it that was there before places had a seed: it is laid out by its id.
      kind: 'village', seed: 0,
      ...speaks,
      globeLat: region.coordinates.lat, globeLon: region.coordinates.lon,
      look: region.look, timeZone: region.time_zone,
      difficulty: DIFFICULTY_LEVELS[0], nextDifficulty: null, flavor: {}, pace: pace.view(speaks),
      createdAt: NOW, lastVisitedAt: NOW, revision: 1, awake: !asleep, loosened: 0, npcs: [],
      wishes: Object.entries(options.wishes ?? {}).map(([id, option]) => ({ id, option })),
      buildings: template.layout_slots.map(slot => ({
        slotId: slot.slot_id, archetypeId: placed(slot.archetype_id), tier: options.tiers?.[slot.archetype_id] ?? Number(standsOpen(placed(slot.archetype_id)) || (!asleep && OPEN.includes(slot.archetype_id))),
        cleared: options.cleared?.[slot.archetype_id] ?? 0, thorns: content.location_archetypes.find(entry => entry.id === placed(slot.archetype_id))!.thorns, customName: null, updatedAt: NOW,
      })),
    }
    const villages = [...state.villages, village]
    state = { ...state, villages, activeVillageId: id, overland: buildOverland(villages) }
    moveIn(id)
    if (first && policy.onboarding.starting_coins > 0) state = { ...state, recentLedger: [{ sequence: ++count, id: 'stipend', villageId: id, currencyKind: 'coins', delta: policy.onboarding.starting_coins, reason: 'onboarding_stipend', sourceKind: 'village_arrival', sourceId: 'initial_arrival', policyId: policy.policy_id, metadata: {}, createdAt: NOW }] }
    return state
  }

  function enterPlace(input: EnterPlaceInput, asleep = true): EnterPlaceResult {
    const existing = state.villages.find(v => v.regionId === input.placeId)
    if (existing) {
      state = { ...state, activeVillageId: existing.id }
      return { snapshot: state, villageId: existing.id }
    }
    const wp = worldCatalog.places.find(p => p.id === input.placeId)
    const legacy = worldCatalog.regions.regions.find(r => r.id === input.placeId)
    if (!wp && !legacy) refuse(`Unknown place '${input.placeId}'.`)
    const lat = wp?.lat ?? legacy!.coordinates.lat
    const lon = wp?.lon ?? legacy!.coordinates.lon
    const fallbackRegion = legacy ?? worldCatalog.regions.regions[0]
    const tones = heardAt(lat, lon)
    const langCode = tones.find(t => t.code === 'es' || t.code === 'ar')?.code
    const languageId = input.languageId ?? (langCode === 'ar' ? 'arabic' : 'spanish')
    const home = worldCatalog.regions.regions.find(r => r.default_language === languageId) ?? fallbackRegion
    const templateId = input.templateId ?? (wp?.kind === 'sight' ? 'sight-clearing' : input.coastal ? 'harbor-market' : input.land === 'rock' || input.land === 'snowcap' ? 'hillside-hamlet' : 'cozy-crossroads')
    const template = content.templates.find(entry => entry.id === templateId) ?? content.templates[0]
    const id = fresh('village')
    const first = state.villages.length === 0
    const village: VillageView = {
      id,
      regionId: input.placeId,
      templateId: template.id,
      name: input.name || wp?.name || legacy?.label || 'Village',
      kind: wp?.kind === 'sight' ? 'sight' : 'village',
      seed: 1,
      languageId,
      varietyId: input.varietyId ?? home.default_variety,
      globeLat: lat,
      globeLon: lon,
      look: home.look,
      timeZone: legacy?.time_zone ?? 'Etc/GMT+6',
      difficulty: DIFFICULTY_LEVELS[0],
      nextDifficulty: null,
      pace: pace.view({ languageId, varietyId: input.varietyId ?? home.default_variety }),
      flavor: { land: input.land ?? 'temperate', high: input.high ?? 0.15, sea: input.seaDx === null || input.seaDy === null ? null : { dx: input.seaDx, dy: input.seaDy, near: input.seaNear ?? 0.5 }, river: input.river ?? 0, icon: wp?.icon ?? null, knownFor: wp?.knownFor ?? '' },
      createdAt: NOW,
      lastVisitedAt: NOW,
      revision: 1,
      awake: false,
      loosened: 0,
      npcs: [],
      wishes: [],
      buildings: template.layout_slots.map(slot => ({
        slotId: slot.slot_id,
        archetypeId: slot.archetype_id,
        tier: options.tiers?.[slot.archetype_id] ?? Number(slot.archetype_id === 'welcome' || (!asleep && OPEN.includes(slot.archetype_id))),
        cleared: 0,
        thorns: content.location_archetypes.find(entry => entry.id === slot.archetype_id)!.thorns,
        customName: null,
        updatedAt: NOW,
      })),
    }
    const villages = [...state.villages, village]
    state = { ...state, villages, activeVillageId: id, overland: buildOverland(villages) }
    moveIn(id)
    if (first && policy.onboarding.starting_coins > 0) state = { ...state, recentLedger: [{ sequence: ++count, id: 'stipend', villageId: id, currencyKind: 'coins', delta: policy.onboarding.starting_coins, reason: 'onboarding_stipend', sourceKind: 'village_arrival', sourceId: 'initial_arrival', policyId: policy.policy_id, metadata: {}, createdAt: NOW }] }
    return { snapshot: state, villageId: id }
  }

  const carry = (villageId: string, itemId: string, purchaseMode: PurchaseShopItemInput['purchaseMode']) => { state = { ...state, inventory: [...state.inventory, { id: fresh('item'), villageId, itemId, quantity: 1, purchaseMode, ledgerEntryId: null, acquiredAt: NOW }] } }

  function buy(input: PurchaseShopItemInput): PurchaseShopItemResult {
    const village = villageOf(input.villageId)
    const item = content.shop_items.find(entry => entry.id === input.itemId) ?? refuse('Unknown shop item.')
    const keeper = village.npcs.find(npc => npc.role === 'shopkeeper') ?? refuse('This village has no shopkeeper.')
    if (input.purchaseMode === 'target_language') refuse('Ask the shopkeeper for it.')
    const cost = item.base_cost
    if (state.coinBalance < cost) refuse(`Not enough coins: need ${cost}, currently have ${state.coinBalance}.`)
    record(village.id, -cost, 'shop_purchase', 'transaction', input.actionId, { kind: 'goods' })
    carry(village.id, item.id, input.purchaseMode)
    const friendshipGained = policy.shop_pricing.gesture_friendship_bonus
    befriend(village.id, keeper.id, friendshipGained)
    arrive('visit_shop_and_buy', 'completed')
    return { snapshot: state, itemId: item.id, coinsSpent: cost, friendshipGained, purchaseMode: input.purchaseMode }
  }

  function build(input: UpgradeBuildingInput): UpgradeBuildingResult {
    const village = villageOf(input.villageId)
    const building = village.buildings.find(entry => entry.slotId === input.slotId) ?? refuse('That building could not be found.')
    const archetype = content.location_archetypes.find(entry => entry.id === building.archetypeId)!
    const next = archetype.tiers.find(entry => entry.tier === building.tier + 1) ?? refuse(`${archetype.label} is already at its highest tier.`)
    const cost = next.upgrade_cost
    if (building.tier === 0) refuse('Thorns still have that place.')
    if (state.coinBalance < cost) refuse(`Not enough coins: need ${cost}, currently have ${state.coinBalance}.`)
    record(village.id, -cost, 'building_upgrade', 'upgrade', input.actionId)
    change(village.id, current => ({ ...current, buildings: current.buildings.map(entry => entry.slotId === input.slotId ? { ...entry, tier: next.tier } : entry) }))
    return { snapshot: state, slotId: input.slotId, newTier: next.tier, coinsSpent: cost }
  }

  function buildLot(input: BuildOnLotInput): BuildOnLotResult {
    const village = villageOf(input.villageId)
    if (placeOf(village, input.slotId).archetypeId !== 'lot') refuse('Something already stands on that lot.')
    const cost = input.archetypeId === 'gym' ? policy.gym.price : 70
    if (state.coinBalance < cost) refuse(`Not enough coins: need ${cost}, currently have ${state.coinBalance}.`)
    record(village.id, -cost, 'building_upgrade', 'upgrade', input.actionId)
    change(village.id, current => {
      const built = { ...current, buildings: current.buildings.map(entry => entry.slotId === input.slotId ? { ...entry, archetypeId: input.archetypeId, tier: 1 } : entry) }
      return { ...built, npcs: [...built.npcs, ...residentsOf(built).filter(({ id }) => !built.npcs.some(npc => npc.id === id))] }
    })
    return { snapshot: state, slotId: input.slotId, archetypeId: input.archetypeId, coinsSpent: cost }
  }

  function talk(villageId: string, npcId: string, wanted: boolean, difficulty: Difficulty | null, restart = false, languageId: string | null = null): OpenNpcConversationResult {
    const village = villageOf(villageId)
    const npc = village.npcs.find(entry => entry.id === npcId) ?? refuse('That villager could not be found.')
    const chosen = languageId ? npc.spokenLanguages.find(s => s.languageId === languageId) : null
    const langId = chosen?.languageId ?? village.languageId
    const varId = chosen?.varietyId ?? village.varietyId
    if (difficulty) { pace.steer({ languageId: langId, varietyId: varId, steer: { kind: 'stay', level: difficulty } }); practise(langId, 0) }
    if (restart) {
      const prior = visits.get(npcId) ?? []
      for (const entry of prior) entry.left = true
    }
    const inside = next(village, npc, wanted) ? wanted : !wanted
    const { scene, going } = next(village, npc, inside)!
    // One that nobody has said anything in yet is not going on, only ready.
    const had = (visits.get(npcId) ?? []).filter(visit => visit.replies > 0 || (restart && visit.left))
    const nth = had.length + 1
    const suffix = langId !== village.languageId ? `-${langId}` : ''
    const visit: Held = !restart && going && langId === village.languageId ? going : { conversationId: `conversation-${npcId}${suffix}${nth > 1 ? `-${nth}` : ''}`, scene, inside, replies: 0, beat: 0, rescued: null, left: false, waits: null }
    visits.set(npcId, [...had.filter(entry => entry !== visit), visit])
    if (visit !== going) pace.begin({ languageId: langId, varietyId: varId }, visit.conversationId)
    const contactId = `contact-${npcId}${suffix}`
    change(villageId, current => ({ ...current, npcs: current.npcs.map(entry => entry.id === npcId ? { ...entry, contactId: langId === village.languageId ? contactId : (entry.contactId ?? contactId), lastLanguageId: langId } : entry) }))
    return { snapshot: state, conversationId: visit.conversationId, contactId, npcId, languageId: langId, varietyId: varId, inside, started: !restart && going !== null && langId === village.languageId }
  }
  const board = () => ({
    sessionId: 'fixture-session',
    unlocked: state.villages.some(v => v.buildings.some(b => b.archetypeId === 'plaza' && b.tier >= 1)),
    tier: 1,
    coins: state.coinBalance,
    paidRefreshesRemaining: 3,
    paidRefreshCost: 15,
    learnerPostsRemaining: 3,
    wavePending: false,
    threads: [],
    translators: brought.slice(0, 1).map(langA => {
      const { id: villageId, name: villageName, languageId: langB, npcs } = state.villages.find(village => village.languageId !== langA) ?? state.villages[0]
      return { id: 'translator-1', npcId: npcs[0].id, npcName: npcs[0].displayName, villageId, villageName, langA, langB, tier: 1, upgradeCost: 90, feePerTranslation: 3, translationsDone: 4, pausedReason: null }
    }),
    hireable: [],
    clues: [],
    bridges: [],
    languages: state.villages.map(v => ({ languageId: v.languageId, varietyId: v.varietyId, recordingConversationId: null })),
    network: net.snapshot(state.activeVillageId),
  })
  /** Something for the network that costs coins, and the board after it. */
  const improve = (what: string, make: (pay: (price: number) => void) => void) => {
    make(price => {
      if (state.coinBalance < price) refuse(`Not enough coins: need ${price}, currently have ${state.coinBalance}.`)
      record(state.villages[0].id, -price, 'building_upgrade', 'upgrade', fresh(what), { kind: what })
    })
    state = { ...state, overland: buildOverland(state.villages) }
    return board()
  }
  /** The visit somebody is on, which begins in front of their place if nobody has said where. */
  /** Every place has been clear for some days, the first one longest, and grew once. The last one falls first. */
  const heldLand = (): HeldLand[] => {
    const { places, paceDays } = state.overland, clear = places.filter(({ reachKm }) => reachKm > 0), day = (off: number) => new Date(Date.now() + off * 86_400_000).toISOString()
    return clear.flatMap(({ id, lat, lon, reachKm, heart }, nth) => {
      const since = 3 + (clear.length - nth) * 5, until = heart || paceDays === 0 ? null : day(1 + (clear.length - nth) * paceDays)
      return [{ placeId: id, lat, lon, reachKm: 75, from: day(-since), until: day(2 - since) }, { placeId: id, lat, lon, reachKm, from: day(2 - since), until }]
    })
  }
  const visitWith = (npcId: string): { village: VillageView; npc: VillageNpcView; visit: Held } => {
    const village = state.villages.find(entry => entry.npcs.some(npc => npc.id === npcId)) ?? refuse('That villager could not be found.')
    const npc = village.npcs.find(entry => entry.id === npcId)!
    // Whatever is said after the end belongs to no other visit.
    if (!visits.has(npcId)) talk(village.id, npcId, false, null)
    return { village, npc, visit: visits.get(npcId)!.at(-1)! }
  }

  // Villages a learner already has stay theirs, in whatever language.
  for (const town of options.villages ?? (options.regionId ? [options.regionId] : [])) {
    const [regionId, ...built] = town.split('+')
    found(regionId)
    // Where there is no empty lot it takes the place of something that nobody has asked for.
    for (const archetypeId of built) change(state.activeVillageId!, village => {
      const spare = village.buildings.find(place => place.archetypeId === archetypeId) ?? village.buildings.find(place => place.archetypeId === 'lot') ?? village.buildings.find(place => ['garden', 'workshop', 'cafe'].includes(place.archetypeId) && !built.includes(place.archetypeId))
      return { ...village, buildings: village.buildings.map(place => place === spare ? { ...place, archetypeId, tier: 1, thorns: 0 } : place) }
    })
  }

  return {
    pace,
    get snapshot() { return state },
    understand(npcId, way = 'typed', showed = {}) {
      const { village, npc, visit } = visitWith(npcId)
      pace.shows(village, { turnId: fresh('said'), conversationId: visit.conversationId, said: 'Sí', to: npc.displayName, given: way === 'built' || way === 'picked', ...showed })
      visit.replies += 1
      visit.beat += 1
      visit.waits = null
      record(village.id, policy.economy_rewards.coins_per_message[way], 'favor_completed', 'turn', fresh('turn'), { kind: 'message', npcId, way })
      arrive(npc.role === 'guide' ? 'visit_welcome_center' : 'greet_neighbor', npc.role === 'guide' ? 'greet_neighbor' : 'visit_shop_and_buy')
      befriend(village.id, npcId, policy.growth.friendship_xp_per_understood_turn)
      const place = placeOf(village, npc.slotId)
      const frees = !npc.free && place.cleared + 1 >= place.thorns
      if (frees) visit.rescued = visit.replies
      if (frees || visit.replies === lengthOf(visit, npc, npc.free)) {
        const { coins_per_finished_visit: pay, coins_per_level_step: step } = policy.economy_rewards
        record(village.id, pay + step * DIFFICULTY_LEVELS.indexOf(village.difficulty), 'favor_completed', 'bonus_drop', `visit:${fresh(npcId)}`, { kind: 'visitFinished', npcId, difficulty: village.difficulty })
        practise(village.languageId, (finished.get(village.languageId) ?? 0) + 1)
        befriend(village.id, npcId, policy.growth.friendship_xp_per_finished_visit)
      }
      const { clears } = npc
      change(village.id, current => ({ ...current,
        buildings: current.buildings.map(place => {
          if (place.slotId !== clears) return place
          const cleared = place.cleared + 1
          return { ...place, cleared, tier: cleared >= place.thorns ? 1 : 0 }
        }) }))
    },
    does(npcId, kind, item, words, turnId = fresh('turn')) {
      const { village, npc, visit } = visitWith(npcId)
      const ware = npc.talk.wares.find(({ id }) => id === item)
      const price = ware && !(kind === 'order' && state.coinBalance < ware.price) ? ware.price : 0
      const pays = ['purchase', 'order'].includes(kind) ? price : 0
      visit.waits = kind === 'request' || kind === 'offer' ? kind : null
      // Whatever comes first is said instead of what they were about to say.
      if (kind !== 'purchase' && kind !== 'order') visit.beat -= 1
      if (kind === 'goodbye') { visit.left = true; record(village.id, policy.economy_rewards.coins_per_goodbye, 'favor_completed', 'bonus_drop', `goodbye:${visit.conversationId}`, { kind, npcId }) }
      if (kind === 'gift') {
        const held = state.inventory.find(entry => entry.itemId === item) ?? refuse('That is not in the bag.')
        state = { ...state, inventory: state.inventory.filter(entry => entry !== held) }
        befriend(village.id, npcId, content.shop_items.find(entry => entry.id === item)!.npc_gift_bonus)
        record(village.id, policy.economy_rewards.coins_per_gift, 'favor_completed', 'bonus_drop', `gift:${fresh('turn')}:${item}`, { kind, npcId, itemId: item })
      }
      if (pays > 0) record(village.id, -pays, 'shop_purchase', 'transaction', fresh('turn'), { kind: kind === 'order' ? 'served' : 'goods', npcId })
      if (kind === 'purchase') { carry(village.id, item, 'target_language'); arrive('visit_shop_and_buy', 'completed') }
      const deed: DeedView = { sequence: ++count, villageId: village.id, npcId, conversationId: visit.conversationId, turnId, kind, itemId: item, price, words }
      state = { ...state, recentDeeds: [deed, ...state.recentDeeds] }
      change(village.id, current => current)
    },
    carry(item) { carry(state.villages[0].id, item, 'gift') },
    earn(villageId, coins, kind) { record(villageId, coins, 'favor_completed', 'bonus_drop', fresh(kind), { kind }) },
    equip(villageId) { bags.set(villageId, (bags.get(villageId) ?? 0) + 1); change(villageId, village => village) },
    about(conversationId) {
      const visit = [...visits.values()].flat().find(entry => entry.conversationId === conversationId)
      return visit ? { scene: visit.scene.id, inside: visit.inside } : null
    },
    decide(npcId, option) {
      const village = state.villages.find(entry => entry.npcs.some(npc => npc.id === npcId)) ?? refuse('That villager could not be found.')
      const wish = stories.wishes.find(entry => entry.villager === village.npcs.find(npc => npc.id === npcId)!.templateNpcId)!
      record(village.id, policy.economy_rewards.coins_per_wish, 'favor_completed', 'bonus_drop', `wish:${village.id}:${wish.id}`, { kind: 'wish', npcId })
      change(village.id, current => ({ ...current, wishes: [...current.wishes, { id: wish.id, option }] }))
    },
    answer(command, args) {
      const { input, villageId, npcId, inside = false, difficulty = null, restart = false, languageId = null } = (args ?? {}) as { input: never; villageId: string; npcId: string; inside?: boolean; difficulty?: Difficulty | null; restart?: boolean; languageId?: string | null }
      switch (command) {
        case 'get_world_catalog': return worldCatalog
        case 'get_world_snapshot': return state
        case 'enter_place': return enterPlace(input)
        case 'set_active_village': state = { ...state, activeVillageId: villageId }; return state
        case 'purchase_shop_item': return buy(input)
        case 'upgrade_building': return build(input)
        case 'build_on_lot': return buildLot(input)
        case 'open_npc_conversation': return talk(villageId, npcId, inside, difficulty, restart, languageId)
        case 'get_held_land': return heldLand()
        case 'get_pace': return pace.report(args as { languageId: string; varietyId: string })
        case 'get_atlas_snapshot': return { sessionId: 'fixture-session', discoveries: [], leads: [] }
        case 'get_skellynet_snapshot': return net.snapshot(state.activeVillageId)
        case 'get_board_snapshot': return board()
        case 'upgrade_skellynet_node': return improve('hubRank', pay => net.raise((input as { villageId: string }).villageId, pay))
        case 'lay_skellynet_cable': return improve('cable', pay => net.lay((input as { villageA: string }).villageA, (input as { villageB: string }).villageB, pay))
        case 'upgrade_skellynet_heartbeat': return improve('heartbeat', pay => net.beat(pay))
        case 'steer_pace': {
          const spoken = input as SteerPaceInput
          pace.steer(spoken); practise(spoken.languageId, 0)
          return pace.report(spoken)
        }
        default: return undefined
      }
    },
  }
}
