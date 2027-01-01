import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from 'react'
import { useI18n } from '../../components/localization/i18n'
import { languageLabel } from '../../domain/language/language-label'
import { translatedName } from '../../domain/localization'
import type { At } from '../../domain/world/land'
import { codeOf, taughtBy } from '../../domain/world/languages'
import { talkedWith } from '../../domain/world/spoken-there'
import { homeOf } from '../../domain/world/tongues'
import type { VillageView } from '../../generated/contracts'
import { useReducedMotion } from '../../platform/appearance/motion'
import { playEffect } from '../../platform/audio/world/world-sound'
import { reportFault } from '../../platform/diagnostics/faults'
import { languageFor, invoke } from '../../platform/ipc/tauri'
import { useVisibleEffort } from '../../state/learning/EffortProgressContext'
import { useNavigationStore } from '../../state/navigation/navigation'
import { useOnboardingStore } from '../../state/settings/onboarding'
import { practise } from '../../state/settings/practised-language'
import { useSettingsStore } from '../../state/settings/settings'
import { useBoardStore, type SkellyNetNodeView } from '../../state/world/board'
import { useSkyStore } from '../../state/world/sky'
import { useWorldStore, type Coming } from '../../state/world/world'
import type { AtlasSnapshot, OverlandSnapshot } from '../../generated/contracts'
import { AtlasScreen } from './atlas/AtlasScreen'
import { BoardScreen } from './board/BoardScreen'
import { Coins } from './Counters'
import { Curtain, type CurtainHandle } from './Curtain'
import type { BeginningPlace } from './overland/Beginnings'
import type { OverlandEngine, Rise } from './overland/engine'
import { inksFor } from './overland/inks'
import { forgetLand } from './overland/kept-land'
import NetJoined, { newHubs } from './board/NetJoined'
import OverlandScene, { type Tongues } from './overland/OverlandScene'
import {
  loadOverlandGlobe,
  overlandLandHint,
  projectOverlandWorld,
  type LoadedOverlandGlobe,
} from './overland/project'
import { whereIs, type OverlandSpot, type OverlandWorld } from './overland/state'
import { Won, wonSince, type Land } from './overland/Won'
import { Passage, type Heading, type PassageHandle } from './Passage'
import { Glyph } from './PixelArt'
import { SavesPanel } from './SavesPanel'
import { SoundButton } from './SoundButton'
import { CafeScreen } from './cafe/CafeScreen'
import { GardenScreen } from './garden/GardenScreen'
import { GymScreen } from './gym/GymScreen'
import { useWorldSound } from './sound/useWorldSound'
import { SquareScreen } from './square/SquareScreen'
import { drawVillage, sceneryPlan } from './town/studio'
import { TownScene, type HeldTalk, type Outlook } from './town/TownScene'
import { Trouble } from './Trouble'
import { useLanguageChoice } from './useLanguageChoice'
import { useSights } from './useSights'
import { WorldRules } from './WorldRules'

/** Somewhere to be: a village, or the overland map risen from `from`, which may be a place with an id of its own,
 * optionally selecting `showing`. `rise` is what they saw last of a village that they come up from. */
type Destination =
  | { kind: 'overland'; from: (At & { id?: string }) | null; showing?: string; rise?: Rise }
  | { kind: 'town'; villageId: string }

/** What is on screen. `turn` counts arrivals, so going back to the map opens fresh. */
type Scene = { turn: number } & Destination

const MINUTE = 60_000
/** Where nobody sees anything, no picture is drawn either: so long somebody waits for one, in milliseconds. */
const UNSEEN_MS = 400
const DEFAULT_HERO: At = { lat: 14.84, lon: -89.14 }

/** The home screen: the overland map of the world, and the villages on it. Only one of them is ever drawn. The way from
 * one to the other is a single movement: the map comes closer until it is the village, which is drawn meanwhile. Where the
 * way cannot be shown, it gets dark in between. */
export default function WorldPage({ active, talk: held = null, onTalk, clock }: {
  active: boolean
  /** The conversation being held in the village, for as long as its window is open. */
  talk?: HeldTalk | null
  /** Opens the window for a villager's conversation. */
  onTalk: (conversationId: string) => Promise<void>
  /** The time everywhere in the village; reviews and tests set their own. */
  clock?: () => Date
}) {
  const tr = useI18n()
  const still = useReducedMotion()
  const {
    catalog,
    snapshot,
    error,
    bound,
    load,
    refresh,
    settleIn,
    enterPlace,
    plantFlag,
    setRingPace,
    talkTo,
    endVisit,
    headTo,
    report,
    dismissError,
  } = useWorldStore()

  const passage = useRef<PassageHandle>(null)
  const curtain = useRef<CurtainHandle>(null)
  /** What somebody sees who leaves the village at this moment. */
  const outlook = useRef<(() => Outlook | null) | null>(null)
  const overlandEngine = useRef<OverlandEngine | null>(null)
  const arrived = useRef<(() => void) | null>(null)
  const travelling = useRef(false)
  const read = useRef(clock ?? (() => new Date()))
  read.current = clock ?? read.current

  /** The learner's own choice of languages, the one they practice first. */
  const mine = useSettingsStore(state => state.settings?.my_languages)
  const practiced = useSettingsStore(state => state.settings?.target_language)
  const favorites = useMemo(() => [...new Set([...(practiced ? [practiced] : []), ...(mine ?? [])])], [mine, practiced])

  const skellyNet = useBoardStore(state => state.network)
  const loadNetwork = useBoardStore(state => state.loadNetwork)
  /** The hubs that somebody has seen join, or that were there from the start. */
  const hubsSeen = useRef<ReadonlySet<string> | null>(null)
  const [joined, setJoined] = useState<SkellyNetNodeView | null>(null)
  const [scene, setScene] = useState<Scene | null>(null)
  // What is there at first is no news. After that a town that is new shows how it joins, as soon as the map is open.
  const known = snapshot !== null
  useEffect(() => { if (known) void loadNetwork() }, [known, loadNetwork])
  useEffect(() => {
    if (!skellyNet) return
    const fresh = hubsSeen.current ? newHubs(hubsSeen.current, skellyNet).at(-1) : undefined
    if (fresh && scene?.kind !== 'overland') return
    hubsSeen.current = new Set(skellyNet.nodes.map(({ villageId }) => villageId))
    if (fresh) setJoined(fresh)
  }, [skellyNet, scene])
  // Whoever has left the map does not keep it.
  useEffect(() => () => { overlandEngine.current = null; setJoined(null) }, [scene?.turn])
  useEffect(() => forgetLand, [])
  const [now, setNow] = useState(() => read.current())
  const [rules, setRules] = useState(false)
  const [savesOpen, setSavesOpen] = useState(false)
  const [atlasOpen, setAtlasOpen] = useState(false)
  const [atlas, setAtlas] = useState<AtlasSnapshot | null>(null)
  const [news, setNews] = useState('')

  useEffect(() => {
    if (!atlasOpen) return
    let cancelled = false
    void invoke<AtlasSnapshot>('get_atlas_snapshot')
      .then(data => { if (!cancelled) setAtlas(data) })
      .catch(reason => reportFault('atlas', reason))
    return () => { cancelled = true }
  }, [atlasOpen])

  const atlasPlaceNames = useMemo(() => {
    const names: Record<string, string> = {}
    for (const p of catalog?.places ?? []) if (p.name) names[p.id] = p.name
    for (const r of catalog?.regions.regions ?? []) names[r.id] = r.label
    for (const v of snapshot?.villages ?? []) names[v.regionId] = v.name
    return names
  }, [catalog, snapshot])
  const [globeAsset, setGlobeAsset] = useState<LoadedOverlandGlobe | null>(null)
  // A scene that cannot be drawn is a fault of ours: the page boundary reports it.
  const [broken, setBroken] = useState<{ error: unknown } | null>(null)
  if (broken) throw broken.error

  useEffect(() => {
    let cancelled = false
    loadOverlandGlobe()
      .then(loaded => { if (!cancelled) setGlobeAsset(loaded) })
      .catch(reason => { if (!cancelled) setBroken({ error: reason }) })
    return () => { cancelled = true }
  }, [])

  // Coming back from another page shows what has been earned there.
  useEffect(() => {
    if (!active) return
    setNow(read.current())
    if (useWorldStore.getState().snapshot) void refresh()
    else void load()
  }, [active, load, refresh])

  // The last thing said is often judged only once the learner is back outside, and paid then.
  const effort = useVisibleEffort().value
  const here = useRef(active)
  here.current = active
  useEffect(() => { if (here.current) void refresh() }, [refresh, effort?.partnerUnderstood, effort?.revisionsSent])
  useEffect(() => {
    if (!active) return
    const timer = setInterval(() => setNow(read.current()), MINUTE)
    return () => clearInterval(timer)
  }, [active])

  const headingFor = useCallback((village: VillageView): Heading => {
    const language = languageFor(village.languageId, village.varietyId)
    return {
      name: village.name,
      language: language ? { text: languageLabel(language, tr.locale), tag: tr.browserLocale } : null,
    }
  }, [tr])

  const home = snapshot?.villages.find(village => village.id === snapshot.activeVillageId) ?? null
  const village = scene?.kind === 'town' ? snapshot?.villages.find(entry => entry.id === scene.villageId) : undefined

  /** The app has just been started: they are back on the globe that they have made what it is. */
  const { arriving, arrived: arrivedHere } = useNavigationStore()
  useEffect(() => {
    if (!snapshot || scene) return
    setScene({ turn: 0, ...(home && !arriving ? { kind: 'town', villageId: home.id } : { kind: 'overland', from: null }) })
  }, [snapshot, scene, home, arriving])
  // From the first place that somebody goes to on, the globe is a map like any other time.
  useEffect(() => { if (arriving && scene && (scene.turn > 0 || !home)) arrivedHere() }, [arriving, arrivedHere, scene, home])

  const ready = useCallback(() => {
    if (arrived.current) arrived.current()
    else void passage.current?.clear()
  }, [])

  const { portray, prepare } = useSights(overlandEngine, useCallback(() => read.current(), []))
  /** Whether they are on the way down into a village, or up out of one. The map stays as it is until that is over. */
  const [underway, setUnderway] = useState(false)

  /** Down into a village that is still being drawn: says where they are once they are down there, and null if nothing has
   * come of it. */
  const goDown = useCallback(async (map: OverlandEngine, settled: () => Promise<Destination>): Promise<Destination | null> => {
    const to = await settled(), village = to.kind === 'town' ? useWorldStore.getState().snapshot?.villages.find(({ id }) => id === to.villageId) : undefined
    if (!village) { map.turnBack?.(); return null }
    passage.current?.name(headingFor(village))
    return await map.land?.(await portray(village)) ? to : null
  }, [headingFor, portray])

  /** From one scene to the next: in one movement down from the map, or up from what somebody `sees` of a village, and
   * through the dark otherwise. */
  const travel = useCallback(async (heading: Heading, settled: () => Promise<Destination>, sees: Outlook | null = null) => {
    if (travelling.current) return
    travelling.current = true
    playEffect({ kind: 'clouds' })
    const map = overlandEngine.current?.diving?.() ? overlandEngine.current : null
    const to = map ? await goDown(map, settled) : sees ? await settled() : (await Promise.all([settled(), passage.current?.cover(heading)]))[0]
    if (!to) { travelling.current = false; return }
    const last = map ? map.picture : sees?.picture
    if (last) curtain.current?.hold(last)
    if (sees) setUnderway(true)
    const drawn = new Promise<void>(done => { arrived.current = done })
    setScene(from => ({ turn: (from?.turn ?? 0) + 1, ...to }))
    await drawn
    arrived.current = null
    // From here on somebody may turn around and go elsewhere.
    travelling.current = false
    // Another language changes all of the app. On the way it would stumble over that, and here nobody sees it.
    const there = to.kind === 'town' && useWorldStore.getState().snapshot?.villages.find(({ id }) => id === to.villageId)
    if (there) await practise(there.languageId, there.varietyId)
    if (!last) { await passage.current?.clear(); return }
    // Two pictures later there is something behind it.
    await new Promise<void>(done => { requestAnimationFrame(() => requestAnimationFrame(() => done())); setTimeout(done, UNSEEN_MS) })
    await curtain.current?.clear()
  }, [goDown])

  /** Into a village that the learner knows. */
  const settle = useCallback((villageId: string) => {
    const target = useWorldStore.getState().snapshot?.villages.find(entry => entry.id === villageId)
    if (!target) return
    void travel(headingFor(target), async () => {
      const there = await settleIn(villageId)
      return there ? { kind: 'town', villageId } : { kind: 'overland', from: { id: target.regionId, lat: target.globeLat, lon: target.globeLon } }
    })
  }, [headingFor, settleIn, travel])
  const onMap = useRef<OverlandWorld | null>(null)
  /** The same from wherever they are: over the map the way leads down to it from there. */
  const enter = useCallback((villageId: string) => {
    const map = overlandEngine.current, region = useWorldStore.getState().snapshot?.villages.find(entry => entry.id === villageId)?.regionId
    const spot = map?.land && region !== undefined ? onMap.current?.get(region) : undefined
    if (spot) map!.goIn(spot)
    else settle(villageId)
  }, [settle])

  /** Its picture can be on its way while everything else about a village is settled. Whoever needs it hears of what goes wrong. */
  const begin = useCallback((village: VillageView) => {
    const places = useWorldStore.getState().snapshot?.overland.places
    if (catalog && places && overlandEngine.current?.diving?.()) void drawVillage(sceneryPlan(village, catalog, read.current(), useSkyStore.getState().layers.brambles ? places : null)).catch(() => {})
  }, [catalog])

  const languageAt = useCallback(({ lat, lon }: At) => talkedWith(lat, lon, catalog?.regions.open_languages ?? [], favorites), [catalog, favorites])

  /** Says `false` where nobody can go. */
  const enterWildernessAt = useCallback((at: At): boolean => {
    const hint = globeAsset
      ? overlandLandHint(globeAsset.globe, at.lat, at.lon)
      : { land: null, coastal: false, high: 0.15, seaDx: null, seaDy: null, seaNear: null, river: 0 }
    if (!hint.land || travelling.current) return false
    const heading: Heading = { name: tr('Wilderness'), language: null }
    void travel(heading, async () => {
      const created = await plantFlag({
        lat: at.lat,
        lon: at.lon,
        land: hint.land,
        high: hint.high,
        seaDx: hint.seaDx,
        seaDy: hint.seaDy,
        seaNear: hint.seaNear,
        river: hint.river,
        languageId: languageAt(at)?.id ?? null,
        varietyId: null,
      })
      if (!created) return { kind: 'overland', from: at }
      begin(created)
      return { kind: 'town', villageId: created.id }
    })
    return true
  }, [begin, globeAsset, languageAt, plantFlag, tr, travel])

  const enterOverlandSpot = useCallback((at: At, spot: OverlandSpot | null): boolean => {
    if (travelling.current) return false
    if (!spot) return enterWildernessAt(at)
    const current = useWorldStore.getState().snapshot
    const existing = current?.villages.find(entry => entry.regionId === spot.place.id)
    const really = whereIs(spot.place)
    const speaks = languageAt(really)?.id ?? null
    // Where they talk something else by now than when it was made, the core sees whether anybody has been talked to.
    if (existing && (!speaks || existing.languageId === speaks)) {
      begin(existing)
      settle(existing.id)
      return true
    }
    const hint = globeAsset
      ? overlandLandHint(globeAsset.globe, really.lat, really.lon)
      : { land: null, coastal: false, high: 0.15, seaDx: null, seaDy: null, seaNear: null, seaAround: 0, river: 0 }
    const fallbackName = spot.place.name || tr(spot.place.village ? 'A village' : 'A sight')
    const heading: Heading = { name: fallbackName, language: null }
    void travel(heading, async () => {
      const created = await enterPlace({
        placeId: spot.place.id,
        languageId: speaks,
        varietyId: null,
        templateId: null,
        name: null,
        land: hint.land,
        coastal: hint.coastal,
        high: hint.high,
        seaDx: hint.seaDx,
        seaDy: hint.seaDy,
        seaNear: hint.seaNear,
        seaAround: hint.seaAround,
        river: hint.river,
      })
      if (!created) return { kind: 'overland', from: spot.place }
      begin(created)
      return { kind: 'town', villageId: created.id }
    })
    return true
  }, [begin, enterPlace, enterWildernessAt, globeAsset, languageAt, settle, tr, travel])

  /** Up to the overland map, over the village being left. */
  const leave = useCallback((leaving: VillageView, showing?: string) => {
    const sees = still || !document.createElement('canvas').getContext('2d') ? null : outlook.current?.() ?? null
    void travel(
      { name: tr('World map'), language: null, farther: true },
      async () => ({
        kind: 'overland', from: { id: leaving.regionId, lat: leaving.globeLat, lon: leaving.globeLon }, showing,
        ...(sees ? { rise: { portrait: await portray(leaving, sees.scenery), sight: sees.sight, hero: sees.hero } } : {}),
      }),
      sees,
    )
  }, [portray, still, travel, tr])

  /** The story of the beginning takes the place of the whole app. Afterwards they are where they were. */
  const replay = useCallback(async () => {
    if (travelling.current) return
    travelling.current = true
    playEffect({ kind: 'clouds' })
    await passage.current?.cover({ name: 'SkellySpeak', language: null })
    try { await useOnboardingStore.getState().tellAgain() } catch (reason) {
      report(reason)
      travelling.current = false
      await passage.current?.clear()
    }
  }, [report])

  // Another screen may ask for a village by name, to walk home to it.
  useEffect(() => {
    if (!active || !bound || !scene) return
    headTo(null)
    if (scene.kind !== 'town' || scene.villageId !== bound) enter(bound)
  }, [active, bound, scene, headTo, enter])

  // Choosing a language from here goes where it is spoken: to the learner's own
  // village, or to a place on the overland map where people speak it.
  useLanguageChoice(active, (language) => {
    if (!catalog || !snapshot || !scene || travelling.current || village?.languageId === language) return
    const own = snapshot.villages.find(entry => entry.languageId === language)
    if (own) { enter(own.id); return }
    if (!catalog.regions.open_languages.includes(language)) return
    const match = catalog.regions.regions.find(region => region.default_language === language)
    if (!match) return
    if (village) {
      leave(village, match.id)
    } else if (scene.kind === 'overland') {
      setScene({ ...scene, showing: match.id })
    }
  })

  /** The land as it was when somebody looked at the map last, and what a town has won since then. */
  const seenLand = useRef<OverlandSnapshot | null>(null)
  const [won, setWon] = useState<Land | null>(null)
  const wonRead = useCallback(() => setWon(null), [])

  // Seed baseline ring reaches as soon as the first snapshot arrives (even if starting inside a village),
  // so freeing someone on the very first visit animates the ring pushing outward on return to the map.
  useEffect(() => {
    if (snapshot && seenLand.current === null && scene?.kind === 'town') seenLand.current = snapshot.overland
  }, [snapshot, scene?.kind])

  const mapped = useRef<{ overland: unknown; catalog: unknown; turn: number; world: OverlandWorld } | null>(null)
  const overlandWorld = useMemo(
    () => {
      if (!snapshot || scene?.kind !== 'overland') return null
      const { overland } = snapshot, { turn } = scene, last = mapped.current
      if (last?.turn === turn && (underway || (last.overland === overland && last.catalog === catalog))) return last.world
      const world = projectOverlandWorld(catalog?.places ?? [], catalog?.regions.regions ?? [], overland, now, seenLand.current && new Map(seenLand.current.places.map(place => [place.id, place.reachKm])))
      mapped.current = { overland, catalog, turn, world }
      return world
    },
    // Rebuild projection whenever overland data changes or the learner returns to the map.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [catalog, snapshot?.overland, scene?.kind, scene?.turn, underway],
  )
  onMap.current = overlandWorld

  // Record the newly seen reaches once the overland map has mounted with its expansion animation.
  useEffect(() => {
    if (snapshot && scene?.kind === 'overland') {
      const more = seenLand.current && wonSince(seenLand.current, snapshot.overland)
      if (more) setWon(more)
      seenLand.current = snapshot.overland
    }
  }, [snapshot, scene?.kind, scene?.turn])

  const speaking = (at: At) => {
    const speaks = languageAt(at)
    const language = speaks && languageFor(speaks.id)
    return speaks && language ? { language: translatedName(tr.locale, language.name), theirs: speaks.theirs } : null
  }
  const open = catalog?.regions.open_languages
  const tongues = useMemo((): Omit<Tongues, 'talkedAt' | 'instead'> => ({
    // In the order they were chosen in, whichever is practiced: so each keeps its color when somebody changes over to another.
    favorites: [...new Set([...(mine ?? []), ...favorites])].flatMap(id => codeOf(id) ?? []),
    readIn: codeOf(tr.locale),
    standing: code => { const id = taughtBy(code); return !id ? 'map' : open?.includes(id) ? 'villages' : 'chat' },
    onFavorite: (code, on) => {
      const id = taughtBy(code)
      const { settings, saveMyLanguage } = useSettingsStore.getState()
      const variety = id && (settings?.target_varieties[id] ?? languageFor(id)?.defaultVariety)
      if (!id || !settings || !variety) return
      const others = settings.my_languages.filter(mine => mine !== id)
      const change = async () => {
        // The one being practiced can only be let go of for another one.
        if (!on && settings.target_language === id) { if (others.length === 0) return; await practise(others[0], settings.target_varieties[others[0]] ?? languageFor(others[0])!.defaultVariety) }
        await saveMyLanguage(id, on ? variety : null)
      }
      change().catch((error: unknown) => reportFault('Saving your languages', error))
    },
    onChat: code => {
      const id = taughtBy(code)
      const language = id && languageFor(id)
      if (id && language) void practise(id, language.defaultVariety).then(() => useNavigationStore.getState().openConversation('chat'))
    },
  }), [favorites, mine, open, tr.locale])
  const beginnings = useMemo((): BeginningPlace[] => {
    if (!catalog || !snapshot || snapshot.villages.length > 0) return []
    const { regions, open_languages: ready } = catalog.regions
    const wanted = favorites.filter(id => ready.includes(id))
    // The same colors as on the globe.
    const inks = inksFor(wanted.length > 0 ? tongues.favorites : ready.flatMap(id => codeOf(id) ?? []))
    // One for each language the learner has chosen, or two where it is only one.
    const chosen = (wanted.length > 0 ? wanted : ready).flatMap((id, _, all) => regions.filter(region => region.default_language === id).slice(0, all.length > 1 ? 1 : 2))
    return chosen.slice(0, 4).flatMap(region => {
      const [host, language] = [region.residents.find(person => person.villager === 'guide'), languageFor(region.default_language)]
      const ink = inks.get(codeOf(region.default_language) ?? '')
      return host && language && ink ? [{ id: region.id, name: translatedName(tr.locale, region.label), host: host.romanized_name ?? host.name, language: language.endonym, ink: ink.css }] : []
    })
  }, [catalog, snapshot, favorites, tongues, tr.locale])

  const initialHero = useMemo<At>(() => {
    const first = catalog?.regions.regions.find(({ id }) => id === beginnings[0]?.id)
    const at: At & { id?: string } = (scene?.kind === 'overland' ? scene.from : null)
      ?? (home ? { id: home.regionId, lat: home.globeLat, lon: home.globeLon } : snapshot?.overland.places.find(place => place.heart))
      ?? (first ? { id: first.id, lat: first.coordinates.lat, lon: first.coordinates.lon } : DEFAULT_HERO)
    // Next to a large city the map draws a place a little aside, and that is where he stands.
    return (at.id === undefined ? undefined : overlandWorld?.get(at.id)?.place) ?? at
  }, [scene, home, snapshot, catalog, beginnings, overlandWorld])

  // Somebody who has not been anywhere sees the whole globe, turned to where their first language is at home.
  const newcomer = snapshot !== null && snapshot.villages.length === 0
  const back = arriving && scene?.turn === 0 ? home : null
  const initialEye = useMemo(() => back ? { lat: back.globeLat, lon: back.globeLon } : newcomer ? homeOf(codeOf(favorites[0] ?? '') ?? '') ?? undefined : undefined, [back, newcomer, favorites])

  // Goes to a place requested via language choice once the overland engine is ready.
  const showingId = scene?.kind === 'overland' ? scene.showing : undefined, asked = showingId && `${scene!.turn} ${showingId}`
  const shown = useRef<string | undefined>(undefined)
  useEffect(() => {
    // Once: wherever they have gone since, a world that has changed does not take them back there.
    if (!showingId || shown.current === asked || !overlandWorld || !overlandEngine.current) return
    const spot = overlandWorld.get(showingId)
    if (!spot) return
    shown.current = asked
    overlandEngine.current.visit(spot)
  }, [showingId, asked, overlandWorld])
  /** Shows a place on the map: up there out of a village, and on the map itself without leaving it. */
  const show = (placeId: string) => {
    if (village) { leave(village, placeId); return }
    const spot = overlandWorld?.get(placeId)
    if (spot) overlandEngine.current?.visit(spot)
  }

  async function talk(villageId: string, npcId: string, coming: Coming): Promise<boolean> {
    const opened = await talkTo(villageId, npcId, coming)
    if (!opened) return false
    try {
      if (opened.languageId !== village?.languageId || opened.varietyId !== village?.varietyId) {
        await practise(opened.languageId, opened.varietyId)
      }
      await onTalk(opened.conversationId)
      return true
    } catch (reason) {
      endVisit()
      report(reason)
      return false
    }
  }

  const [water, setWater] = useState(0)
  /** The turn at which the learner went into a building, as long as they are in there. */
  const [indoors, setIndoors] = useState<number | null>(null)
  /** The game that the learner has gone into, and the turn at which they did, as long as they are in there. */
  const [played, setPlayed] = useState<{ game: 'gym' | 'cafe' | 'garden' | 'square'; turn: number } | null>(null)
  const playing = village !== undefined && played !== null && played.turn === scene?.turn ? played.game : null
  useWorldSound({
    active,
    catalog,
    village: village ?? null,
    now,
    water,
    // Voices are what one goes there for, so there is no music in any of the games.
    talking: held !== null || playing !== null,
    indoors: indoors !== null && indoors === scene?.turn,
  })

  const failed = useCallback((reason: unknown) => setBroken({ error: reason }), [])
  const handleEngineReady = useCallback((engine: OverlandEngine) => {
    overlandEngine.current = engine
  }, [])

  // Every button here is a wooden one.
  const pressed = (event: MouseEvent) => {
    if ((event.target as Element).closest('.world-button, .town-pin > button, .atlas-row, .overland-chip')) {
      playEffect({ kind: 'press' })
    }
  }

  return <div className="world-page" onClickCapture={pressed}>
    {catalog && snapshot && globeAsset && overlandWorld && scene?.kind === 'overland' && (
      <section className="world-scene overland" role="region" aria-label={tr('World map')}>
        <OverlandScene
          key={scene.turn}
          globe={globeAsset.globe}
          outlines={globeAsset.outlines}
          world={overlandWorld}
          tongues={{ ...tongues, talkedAt: speaking, instead: code => { const home = homeOf(code); return home && speaking(home)?.language || null } }}
          initialHero={initialHero}
          initialEye={initialEye}
          whole={newcomer || back !== null}
          welcome={back ? { name: back.name, place: back.regionId, onBack: () => enter(back.id), onLooked: arrivedHere } : null}
          home={home ? { name: home.name, place: home.regionId, onBack: () => enter(home.id) } : null}
          skipIntro={scene.from !== null}
          rise={scene.rise}
          joined={joined?.villageId ?? null}
          still={still}
          active={active}
          news={news}
          beginnings={beginnings}
          onReplay={() => void replay()}
          onSaves={() => setSavesOpen(true)}
          onEnter={enterOverlandSpot}
          onNear={prepare}
          onDive={setUnderway}
          onNews={setNews}
          onReady={ready}
          onEngineReady={handleEngineReady}
        >
          {joined && skellyNet && !underway && <NetJoined node={joined} snapshot={skellyNet} onDone={() => setJoined(null)} />}
          {won && !joined && !underway && <Won land={won} onDone={wonRead} />}
          <header className="overland-hud one-row">
            {home && !back ? (
              <button type="button" className="world-button" onClick={() => enter(home.id)}>
                <Glyph name="home" />
                <span>{tr('Back to {village}', { village: home.name })}</span>
              </button>
            ) : (
              <h1 className="sr-only">{tr('World map')}</h1>
            )}
            <div className="overland-hud-actions">
              <SoundButton />
              {Boolean(skellyNet?.nodes.length) && (
                <button
                  type="button"
                  className="world-button icon"
                  aria-label={tr('Message board')}
                  title={tr('Message board')}
                  onClick={() => useBoardStore.getState().show('feed')}
                >
                  <Glyph name="said" scale={2.4} />
                </button>
              )}
              <button
                type="button"
                className="world-button icon"
                aria-label={tr('Atlas')}
                title={tr('Atlas')}
                onClick={() => setAtlasOpen(true)}
              >
                <Glyph name="compass" scale={2.4} />
              </button>
              <button
                type="button"
                className="world-button icon"
                aria-label={tr('How the village works')}
                title={tr('How the village works')}
                onClick={() => setRules(true)}
              >
                <Glyph name="book" scale={2.4} />
              </button>
              {snapshot.villages.length > 0 && (
                <span className="world-chip">
                  <span className="sr-only">{tr('Coins')}</span>
                  <Coins amount={snapshot.coinBalance} />
                </span>
              )}
            </div>
          </header>
        </OverlandScene>
      </section>
    )}
    {catalog && snapshot && village && (
      <TownScene
        key={scene!.turn}
        catalog={catalog}
        snapshot={snapshot}
        village={village}
        active={active && playing === null}
        now={now}
        talk={held}
        outlook={outlook}
        onReady={ready}
        onFailed={failed}
        onLeave={() => leave(village)}
        onCloseTalk={endVisit}
        onRules={() => setRules(true)}
        onTalk={(npcId, coming) => talk(village.id, npcId, coming)}
        onWater={setWater}
        onIndoors={inside => setIndoors(inside ? scene!.turn : null)}
        onGame={game => setPlayed({ game, turn: scene!.turn })}
      />
    )}
    {catalog && snapshot && village && playing === 'gym' && <GymScreen village={village} catalog={catalog} snapshot={snapshot} active={active} onClose={() => setPlayed(null)} />}
    {catalog && snapshot && village && playing === 'garden' && <GardenScreen village={village} catalog={catalog} snapshot={snapshot} active={active} onClose={() => setPlayed(null)} />}
    {catalog && snapshot && village && playing === 'cafe' && <CafeScreen village={village} catalog={catalog} snapshot={snapshot} active={active} now={now} onClose={() => setPlayed(null)} />}
    {catalog && snapshot && village && playing === 'square' && <SquareScreen village={village} catalog={catalog} snapshot={snapshot} active={active} now={now} onClose={() => setPlayed(null)} />}
    <Curtain ref={curtain} />
    <Passage ref={passage} first={arriving ? { name: 'SkellySpeak', language: null } : home && headingFor(home)} />
    {rules && catalog && snapshot && (
      <>
        <div className="world-dim" />
        <WorldRules
          catalog={catalog}
          paceDays={snapshot.overland.paceDays}
          onSetRingPace={days => void setRingPace(days)}
          onClose={() => setRules(false)}
        />
      </>
    )}
    {savesOpen && <SavesPanel onClose={() => setSavesOpen(false)} />}
    <AtlasScreen
      open={atlasOpen}
      discoveries={atlas?.discoveries ?? []}
      leads={atlas?.leads ?? []}
      placeNames={atlasPlaceNames}
      onClose={() => setAtlasOpen(false)}
      onSelectPlace={placeId => {
        setAtlasOpen(false)
        show(placeId)
      }}
    />
    <BoardScreen globe={globeAsset?.globe ?? null} onSelectPlace={show} />
    {error && (
      <Trouble {...(snapshot ? { onDismiss: dismissError } : { onRetry: () => void load() })}>
        {error}
      </Trouble>
    )}
    {!scene && !error && <p className="sr-only" role="status">{tr('Loading…')}</p>}
  </div>
}
