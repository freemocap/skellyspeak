import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from 'react'
import { useI18n } from '../../components/localization/i18n'
import { languageLabel } from '../../domain/language/language-label'
import { translatedName } from '../../domain/localization'
import type { At } from '../../domain/world/land'
import { codeOf, taughtBy } from '../../domain/world/languages'
import { talkableAt } from '../../domain/world/spoken-there'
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
import { useBoardStore } from '../../state/world/board'
import { useSkyStore } from '../../state/world/sky'
import { useWorldStore, type Coming } from '../../state/world/world'
import type { AtlasSnapshot } from '../../generated/contracts'
import { AtlasScreen } from './atlas/AtlasScreen'
import { BoardScreen } from './board/BoardScreen'
import { Coins } from './Counters'
import type { BeginningPlace } from './overland/Beginnings'
import type { OverlandEngine } from './overland/engine'
import { inksFor } from './overland/inks'
import OverlandScene, { type Tongues } from './overland/OverlandScene'
import {
  loadOverlandGlobe,
  overlandLandHint,
  projectOverlandWorld,
  type LoadedOverlandGlobe,
} from './overland/project'
import { whereIs, type OverlandSpot } from './overland/state'
import { Passage, type Heading, type PassageHandle } from './Passage'
import { Glyph } from './PixelArt'
import { SavesPanel } from './SavesPanel'
import { SoundButton } from './SoundButton'
import { useWorldSound } from './sound/useWorldSound'
import { TownScene, type HeldTalk } from './town/TownScene'
import { Trouble } from './Trouble'
import { useLanguageChoice } from './useLanguageChoice'
import { WorldRules } from './WorldRules'

/** Somewhere to be: a village, or the overland map risen from `from`, which may be a place with an id of its own,
 * optionally selecting `showing`. */
type Destination =
  | { kind: 'overland'; from: (At & { id?: string }) | null; showing?: string }
  | { kind: 'town'; villageId: string }

/** What is on screen. `turn` counts arrivals, so going back to the map opens fresh. */
type Scene = { turn: number } & Destination

const MINUTE = 60_000
const DEFAULT_HERO: At = { lat: 14.84, lon: -89.14 }

/** The home screen: the overland map of the world, and the villages on it. Only one of them
 * is ever drawn; a closing circle bridges the change from one to the other. */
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
  const showBoard = useBoardStore(state => state.show)
  const networkOn = useSkyStore(state => state.layers.network)
  const showLayer = useSkyStore(state => state.show)
  const [scene, setScene] = useState<Scene | null>(null)
  // Whoever has left the map does not keep it.
  useEffect(() => () => { overlandEngine.current = null }, [scene?.turn])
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

  /** Lets the scene go dark, changes it behind that, and lets the new one come once it is drawn. */
  const travel = useCallback(async (heading: Heading, settled: () => Promise<Destination>) => {
    if (travelling.current) return
    travelling.current = true
    playEffect({ kind: 'clouds' })
    const [to] = await Promise.all([settled(), passage.current?.cover(heading)])
    const drawn = new Promise<void>(done => { arrived.current = done })
    setScene(from => ({ turn: (from?.turn ?? 0) + 1, ...to }))
    await drawn
    arrived.current = null
    // From here on somebody may turn around and go elsewhere.
    travelling.current = false
    await passage.current?.clear()
  }, [])

  const enter = useCallback((villageId: string) => {
    const target = useWorldStore.getState().snapshot?.villages.find(entry => entry.id === villageId)
    if (!target) return
    void travel(headingFor(target), async () => {
      if (!await settleIn(villageId)) return { kind: 'overland', from: { id: target.regionId, lat: target.globeLat, lon: target.globeLon } }
      await practise(target.languageId, target.varietyId)
      return { kind: 'town', villageId }
    })
  }, [headingFor, settleIn, travel])

  /** The language people talk in at a place: one of the learner's own if it is spoken there, or else any that is
   * and that is ready. Where none is, they go on in one of the learner's own, or in whichever is ready. */
  const languageAt = useCallback(({ lat, lon }: At): { id: string; theirs: boolean } | null => {
    const ready = catalog?.regions.open_languages ?? []
    const heard = talkableAt(lat, lon, ready)
    const theirs = favorites.find(id => heard.includes(id)) ?? heard[0]
    if (theirs) return { id: theirs, theirs: true }
    const other = favorites.find(id => ready.includes(id)) ?? ready[0]
    return other ? { id: other, theirs: false } : null
  }, [catalog, favorites])

  const enterWildernessAt = useCallback((at: At) => {
    const hint = globeAsset
      ? overlandLandHint(globeAsset.globe, at.lat, at.lon)
      : { land: null, coastal: false, high: 0.15, seaDx: null, seaDy: null, seaNear: null, river: 0 }
    if (!hint.land) return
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
      await practise(created.languageId, created.varietyId)
      return { kind: 'town', villageId: created.id }
    })
  }, [globeAsset, languageAt, plantFlag, tr, travel])

  const enterOverlandSpot = useCallback((at: At, spot: OverlandSpot | null) => {
    if (!spot) {
      enterWildernessAt(at)
      return
    }
    const current = useWorldStore.getState().snapshot
    const existing = current?.villages.find(entry => entry.regionId === spot.place.id)
    if (existing) {
      enter(existing.id)
      return
    }
    const really = whereIs(spot.place)
    const hint = globeAsset
      ? overlandLandHint(globeAsset.globe, really.lat, really.lon)
      : { land: null, coastal: false, high: 0.15, seaDx: null, seaDy: null, seaNear: null, river: 0 }
    const fallbackName = spot.place.name || tr(spot.place.village ? 'A village' : 'A sight')
    const heading: Heading = { name: fallbackName, language: null }
    void travel(heading, async () => {
      const created = await enterPlace({
        placeId: spot.place.id,
        languageId: languageAt(really)?.id ?? null,
        varietyId: null,
        templateId: null,
        name: null,
        land: hint.land,
        coastal: hint.coastal,
        high: hint.high,
        seaDx: hint.seaDx,
        seaDy: hint.seaDy,
        seaNear: hint.seaNear,
        river: hint.river,
      })
      if (!created) return { kind: 'overland', from: spot.place }
      await practise(created.languageId, created.varietyId)
      return { kind: 'town', villageId: created.id }
    })
  }, [enter, enterPlace, enterWildernessAt, globeAsset, languageAt, tr, travel])

  /** Up to the overland map, centered over the village being left. */
  const leave = useCallback((leaving: VillageView, showing?: string) => {
    void travel(
      { name: tr('World map'), language: null, farther: true },
      async () => ({ kind: 'overland', from: { id: leaving.regionId, lat: leaving.globeLat, lon: leaving.globeLon }, showing }),
    )
  }, [travel, tr])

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

  const seenReachRef = useRef<Map<string, number> | null>(null)
  const reachSnapshot = (overland: NonNullable<typeof snapshot>['overland']) =>
    new Map(overland.places.map(p => [p.id, p.reachKm]))

  // Seed baseline ring reaches as soon as the first snapshot arrives (even if starting inside a village),
  // so freeing someone on the very first visit animates the ring pushing outward on return to the map.
  useEffect(() => {
    if (snapshot && seenReachRef.current === null && scene?.kind === 'town') {
      seenReachRef.current = reachSnapshot(snapshot.overland)
    }
  }, [snapshot, scene?.kind])

  const overlandWorld = useMemo(
    () => {
      if (!snapshot || scene?.kind !== 'overland') return null
      return projectOverlandWorld(catalog?.places ?? [], catalog?.regions.regions ?? [], snapshot.overland, now, seenReachRef.current)
    },
    // Rebuild projection whenever overland data changes or the learner returns to the map.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [catalog, snapshot?.overland, scene?.kind, scene?.turn],
  )

  // Record the newly seen reaches once the overland map has mounted with its expansion animation.
  useEffect(() => {
    if (snapshot && scene?.kind === 'overland') {
      seenReachRef.current = reachSnapshot(snapshot.overland)
    }
  }, [snapshot, scene?.kind, scene?.turn])

  const speaking = (at: At) => {
    const speaks = languageAt(at)
    const language = speaks && languageFor(speaks.id)
    return speaks && language ? { language: translatedName(tr.locale, language.name), theirs: speaks.theirs } : null
  }
  const open = catalog?.regions.open_languages
  const tongues = useMemo((): Omit<Tongues, 'talkedAt' | 'instead'> => ({
    favorites: favorites.flatMap(id => codeOf(id) ?? []),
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
  }), [favorites, open, tr.locale])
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
  const initialEye = useMemo(() => back ? { lat: back.globeLat, lon: back.globeLon } : newcomer && tongues.favorites[0] ? homeOf(tongues.favorites[0]) ?? undefined : undefined, [back, newcomer, tongues])

  // Goes to a place requested via language choice once the overland engine is ready.
  const showingId = scene?.kind === 'overland' ? scene.showing : undefined
  useEffect(() => {
    if (!showingId || !overlandWorld || !overlandEngine.current) return
    const spot = overlandWorld.get(showingId)
    if (!spot) return
    overlandEngine.current.visit(spot)
  }, [showingId, overlandWorld])

  async function talk(villageId: string, npcId: string, coming: Coming): Promise<boolean> {
    const opened = await talkTo(villageId, npcId, coming)
    if (!opened) return false
    try {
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
  useWorldSound({
    active,
    catalog,
    village: village ?? null,
    now,
    water,
    talking: held !== null,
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
          skipIntro={scene.from !== null}
          still={still}
          active={active}
          news={news}
          beginnings={beginnings}
          onReplay={() => void replay()}
          onSaves={() => setSavesOpen(true)}
          onEnter={enterOverlandSpot}
          onNews={setNews}
          onReady={ready}
          onEngineReady={handleEngineReady}
        >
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
              {!back && skellyNet && skellyNet.nodes.length > 0 && (
                <span className="overland-net-group">
                  <button
                    type="button"
                    className="world-button overland-net-toggle"
                    aria-pressed={networkOn}
                    aria-label={tr('SkellyNet')}
                    title={tr('SkellyNet')}
                    onPointerEnter={() => overlandEngine.current?.peekNetwork?.(true)}
                    onPointerLeave={() => overlandEngine.current?.peekNetwork?.(false)}
                    onFocus={() => overlandEngine.current?.peekNetwork?.(true)}
                    onBlur={() => overlandEngine.current?.peekNetwork?.(false)}
                    onClick={() => showLayer('network', !networkOn)}
                  >
                    <Glyph name="strand" scale={2.4} />
                    <span className="overland-net-label">{tr('SkellyNet')}</span>
                  </button>
                  <button
                    type="button"
                    className="world-button icon"
                    aria-label={tr('SkellyNet hubs')}
                    title={tr('SkellyNet hubs')}
                    onClick={() => showBoard('network', skellyNet.activeVillageId)}
                  >
                    <Glyph name="list" scale={2.4} />
                  </button>
                </span>
              )}
              <button
                type="button"
                className="world-button icon"
                aria-label={tr('Atlas')}
                onClick={() => setAtlasOpen(true)}
              >
                <Glyph name="layers" scale={2.4} />
              </button>
              <button
                type="button"
                className="world-button icon"
                aria-label={tr('How the village works')}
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
        active={active}
        now={now}
        talk={held}
        onReady={ready}
        onFailed={failed}
        onLeave={() => leave(village)}
        onCloseTalk={endVisit}
        onRules={() => setRules(true)}
        onTalk={(npcId, coming) => talk(village.id, npcId, coming)}
        onWater={setWater}
        onIndoors={inside => setIndoors(inside ? scene!.turn : null)}
      />
    )}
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
        setScene(was => ({ kind: 'overland', from: null, showing: placeId, turn: (was?.turn ?? 0) + 1 }))
      }}
    />
    <BoardScreen
      globe={globeAsset?.globe ?? null}
      onSelectPlace={placeId => {
        setScene(was => ({ kind: 'overland', from: null, showing: placeId, turn: (was?.turn ?? 0) + 1 }))
      }}
    />
    {error && (
      <Trouble {...(snapshot ? { onDismiss: dismissError } : { onRetry: () => void load() })}>
        {error}
      </Trouble>
    )}
    {!scene && !error && <p className="sr-only" role="status">{tr('Loading…')}</p>}
  </div>
}
