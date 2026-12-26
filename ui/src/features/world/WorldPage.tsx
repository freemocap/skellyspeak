import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from 'react'
import { useI18n } from '../../components/localization/i18n'
import { languageLabel } from '../../domain/language/language-label'
import { KM, type At } from '../../domain/world/land'
import { darkness, sunHeight } from '../../domain/world/sun'
import type { VillageView } from '../../generated/contracts'
import { useReducedMotion } from '../../platform/appearance/motion'
import { playEffect } from '../../platform/audio/world/world-sound'
import { languageFor } from '../../platform/ipc/tauri'
import { useVisibleEffort } from '../../state/learning/EffortProgressContext'
import { practise } from '../../state/settings/practised-language'
import { useWorldStore, type Coming } from '../../state/world/world'
import { Coins } from './Counters'
import type { OverlandEngine } from './overland/engine'
import OverlandScene from './overland/OverlandScene'
import {
  loadOverlandGlobe,
  overlandLabels,
  overlandLandHint,
  projectOverlandWorld,
  type LoadedOverlandGlobe,
} from './overland/project'
import { toward, type OverlandSpot } from './overland/state'
import { Passage, type Heading, type PassageHandle } from './Passage'
import { Glyph } from './PixelArt'
import { SoundButton } from './SoundButton'
import { useWorldSound } from './sound/useWorldSound'
import { TownScene, type HeldTalk } from './town/TownScene'
import { Trouble } from './Trouble'
import { useLanguageChoice } from './useLanguageChoice'
import { WorldRules } from './WorldRules'

/** Somewhere to be: a village, or the overland map risen from `from`, optionally selecting `showing`. */
type Destination =
  | { kind: 'overland'; from: At | null; showing?: string }
  | { kind: 'town'; villageId: string }

/** What is on screen. `turn` counts arrivals, so going back to the map opens fresh. */
type Scene = { turn: number } & Destination

const MINUTE = 60_000
const DEFAULT_HERO: At = { lat: 14.84, lon: -89.14 }

/** Maps app language ids (`spanish`, `arabic`, ...) to ISO tongue codes used in `tongues.yaml`. */
const LANGUAGE_TONGUE_CODE: Record<string, string> = {
  spanish: 'es',
  arabic: 'ar',
  french: 'fr',
  german: 'de',
  italian: 'it',
  portuguese: 'pt',
  japanese: 'ja',
  korean: 'ko',
  mandarin: 'zh',
  cantonese: 'yue',
  irish: 'ga',
  hindi: 'hi',
  malayalam: 'ml',
  indonesian: 'id',
  thai: 'th',
  turkish: 'tr',
  vietnamese: 'vi',
  ukrainian: 'uk',
  russian: 'ru',
  english: 'en',
}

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

  const [scene, setScene] = useState<Scene | null>(null)
  const [now, setNow] = useState(() => read.current())
  const [rules, setRules] = useState(false)
  const [news, setNews] = useState('')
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
      night: darkness(sunHeight(village.globeLat, village.globeLon, read.current())) > 0.6,
    }
  }, [tr])

  const home = snapshot?.villages.find(village => village.id === snapshot.activeVillageId) ?? null
  const village = scene?.kind === 'town' ? snapshot?.villages.find(entry => entry.id === scene.villageId) : undefined

  useEffect(() => {
    if (!snapshot || scene) return
    setScene({
      turn: 0,
      ...(home ? { kind: 'town', villageId: home.id } : { kind: 'overland', from: null }),
    })
  }, [snapshot, scene, home])

  const ready = useCallback(() => {
    if (arrived.current) arrived.current()
    else void passage.current?.clear()
  }, [])

  /** Close the circle, change the scene behind it, and open once the new one is drawn. */
  const travel = useCallback(async (heading: Heading, settled: () => Promise<Destination>) => {
    if (travelling.current) return
    travelling.current = true
    playEffect({ kind: 'clouds' })
    const [to] = await Promise.all([settled(), passage.current?.cover(heading)])
    const drawn = new Promise<void>(done => { arrived.current = done })
    setScene(from => ({ turn: (from?.turn ?? 0) + 1, ...to }))
    await drawn
    arrived.current = null
    await passage.current?.clear()
    travelling.current = false
  }, [])

  const enter = useCallback((villageId: string) => {
    const target = useWorldStore.getState().snapshot?.villages.find(entry => entry.id === villageId)
    if (!target) return
    void travel(headingFor(target), async () => {
      if (!await settleIn(villageId)) return { kind: 'overland', from: { lat: target.globeLat, lon: target.globeLon } }
      await practise(target.languageId, target.varietyId)
      return { kind: 'town', villageId }
    })
  }, [headingFor, settleIn, travel])

  const enterWildernessAt = useCallback((at: At) => {
    const hint = globeAsset
      ? overlandLandHint(globeAsset.globe, at.lat, at.lon)
      : { land: null, coastal: false, high: 0.15, seaDx: null, seaDy: null, seaNear: null, river: 0 }
    if (!hint.land) return
    const heading: Heading = {
      name: tr('Wilderness'),
      language: null,
      night: darkness(sunHeight(at.lat, at.lon, read.current())) > 0.6,
    }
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
        languageId: null,
        varietyId: null,
      })
      if (!created) return { kind: 'overland', from: at }
      await practise(created.languageId, created.varietyId)
      return { kind: 'town', villageId: created.id }
    })
  }, [globeAsset, plantFlag, tr, travel])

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
    const hint = globeAsset
      ? overlandLandHint(globeAsset.globe, spot.place.lat, spot.place.lon)
      : { land: null, coastal: false, high: 0.15, seaDx: null, seaDy: null, seaNear: null, river: 0 }
    const fallbackName = spot.place.name || tr(spot.place.village ? 'A village' : 'A sight')
    const heading: Heading = {
      name: fallbackName,
      language: null,
      night: darkness(sunHeight(spot.place.lat, spot.place.lon, read.current())) > 0.6,
    }
    void travel(heading, async () => {
      const created = await enterPlace({
        placeId: spot.place.id,
        languageId: null,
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
  }, [enter, enterPlace, enterWildernessAt, globeAsset, tr, travel])

  /** Up to the overland map, centered over the village being left. */
  const leave = useCallback((leaving: VillageView, showing?: string) => {
    void travel(
      { ...headingFor(leaving), name: tr('World map'), language: null },
      async () => ({ kind: 'overland', from: { lat: leaving.globeLat, lon: leaving.globeLon }, showing }),
    )
  }, [headingFor, travel, tr])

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
    const code = LANGUAGE_TONGUE_CODE[language]
    if (!code) return
    const match = snapshot.overland.places.find(place => place.languages.some(t => t.code === code))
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
      return projectOverlandWorld(snapshot.overland, now, seenReachRef.current)
    },
    // Rebuild projection whenever overland data changes or the learner returns to the map.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [snapshot?.overland, scene?.kind, scene?.turn],
  )

  // Record the newly seen reaches once the overland map has mounted with its expansion animation.
  useEffect(() => {
    if (snapshot && scene?.kind === 'overland') {
      seenReachRef.current = reachSnapshot(snapshot.overland)
    }
  }, [snapshot, scene?.kind, scene?.turn])

  const pushTowardSpot = useCallback((spot: OverlandSpot) => {
    if (!overlandWorld) return
    const short = overlandWorld.short(spot.place)
    const target = short
      ? toward(short.from.place, spot.place, Math.max(25, short.from.goal * KM * 0.92))
      : spot.place
    enterWildernessAt(target)
  }, [enterWildernessAt, overlandWorld])

  const labels = useMemo(() => overlandLabels(tr), [tr])

  const initialHero = useMemo<At>(() => {
    if (scene?.kind === 'overland' && scene.from) return scene.from
    if (home) return { lat: home.globeLat, lon: home.globeLon }
    const heart = snapshot?.overland.places.find(place => place.heart)
    if (heart) return { lat: heart.lat, lon: heart.lon }
    return DEFAULT_HERO
  }, [scene, home, snapshot])

  const initialEye = useMemo(() => {
    if (!snapshot) return undefined
    // First start with no villages: open on the whole globe so the learner picks where to land.
    if (snapshot.villages.length === 0) return { lat: 18, lon: -40, s: 1.5 }
    return undefined
  }, [snapshot])

  // Focus a place requested via language choice once the overland engine is ready.
  const showingId = scene?.kind === 'overland' ? scene.showing : undefined
  useEffect(() => {
    if (!showingId || !overlandWorld || !overlandEngine.current) return
    const spot = overlandWorld.get(showingId)
    if (!spot) return
    overlandEngine.current.flyTo(spot.place, Math.max(overlandEngine.current.eye.s, 32), false, () => {
      overlandEngine.current?.select(spot)
    })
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
    if ((event.target as Element).closest('.world-button, .town-pin > button, .overland-btn')) {
      playEffect({ kind: 'press' })
    }
  }

  return <div className="world-page" onClickCapture={pressed}>
    {catalog && snapshot && globeAsset && overlandWorld && scene?.kind === 'overland' && (
      <section className="world-scene overland" role="region" aria-label={tr('World map')}>
        <OverlandScene
          key={scene.turn}
          globe={globeAsset.globe}
          packedGlobe={globeAsset.packed}
          world={overlandWorld}
          labels={labels}
          initialHero={initialHero}
          initialEye={initialEye}
          skipIntro={scene.from !== null}
          still={still}
          active={active}
          news={news}
          onEnter={enterOverlandSpot}
          onPushToward={pushTowardSpot}
          onLandHere={spot => enterOverlandSpot(spot.place, spot)}
          onNews={setNews}
          onReady={ready}
          onEngineReady={handleEngineReady}
        >
          <header className="overland-hud">
            {home ? (
              <button type="button" className="world-button" onClick={() => enter(home.id)}>
                <Glyph name="home" />
                <span>{tr('Back to {village}', { village: home.name })}</span>
              </button>
            ) : (
              <h1 className="world-chip globe-title">{tr('Choose a place for your first village')}</h1>
            )}
            <div className="overland-hud-actions">
              <SoundButton />
              <button
                type="button"
                className="world-button icon"
                aria-label={tr('How the village works')}
                onClick={() => setRules(true)}
              >
                <Glyph name="book" />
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
    <Passage ref={passage} mode="circle" first={home && headingFor(home)} />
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
    {error && (
      <Trouble {...(snapshot ? { onDismiss: dismissError } : { onRetry: () => void load() })}>
        {error}
      </Trouble>
    )}
    {!scene && !error && <p className="sr-only" role="status">{tr('Loading…')}</p>}
  </div>
}
