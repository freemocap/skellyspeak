import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Gift } from '../../../components/controls/Gift'
import { useI18n } from '../../../components/localization/i18n'
import type { Globe } from '../../../domain/world/globe-grid'
import type { At } from '../../../domain/world/land'
import { mapLanguages, nameIn, type MapLanguage } from '../../../domain/world/languages'
import { TONGUES, heardAt } from '../../../domain/world/tongues'
import { openOverlay } from '../../../domain/input/back'
import { unlockRewardAudio } from '../../../platform/audio/reward-sounds'
import { playEffect } from '../../../platform/audio/world/world-sound'
import { reportFault } from '../../../platform/diagnostics/faults'
import { useBoardStore } from '../../../state/world/board'
import { useEarthView, useSkyStore } from '../../../state/world/sky'
import { useWorldStore } from '../../../state/world/world'
import { css } from '../art/canvas'
import { title } from '../art/title'
import { VersionMark } from '../beginning/VersionMark'
import { missOf } from '../board/net'
import { GlobeSwitches } from '../Layers'
import { Glyph, PixelArt } from '../PixelArt'
import { placeNames } from '../town-range'
import { Atlas, type Standing } from './Atlas'
import { Beginnings, type BeginningPlace } from './Beginnings'
import { NOTHING, roomBeside, type Camera, type Covered } from './camera'
import { createOverlandEngine, type OverlandEngine, type OverlandWords, type Rise } from './engine'
import { FlatMap } from './FlatMap'
import { babelInks, inkOf } from './babel-inks'
import { placesIn } from './kept-land'
import PlaceCard, { enterName, placeName } from './PlaceCard'
import { whereIs, type OverlandSpot, type OverlandWorld } from './state'
import { Tip, type Pointed } from './Tip'

/** What the globe knows about the learner's languages. */
export interface Tongues {
  /** The ones they have chosen, by their codes on the map. They glow. */
  favorites: readonly string[]
  /** The language they read the app in. */
  readIn: string | null
  standing: (code: string) => Standing
  /** What people speak with the learner where they would speak a language that the app does not know yet. */
  instead: (code: string) => string | null
  /** In which language people at a place will talk, and whether it is one of theirs. */
  talkedAt: (at: At) => { language: string; theirs: boolean } | null
  onFavorite: (code: string, on: boolean) => void
  onChat: (code: string) => void
}

export interface OverlandSceneProps {
  globe: Globe
  outlines: Uint8Array
  world: OverlandWorld
  tongues: Tongues
  initialHero: At
  initialEye?: Partial<Camera>
  skipIntro?: boolean
  /** Opens on the whole globe and stays there. */
  whole?: boolean
  /** Somebody is back after a while: the name of the app stands over the globe, and the way to where they were last
   * under it, until they do anything with it. */
  welcome?: { name: string; place: string; onBack: () => void; onLooked: () => void } | null
  /** The active village to return to when zooming all the way back out to the whole globe. */
  home?: { name: string; place: string; onBack: () => void } | null
  /** Tells the story of the beginning once more. */
  onReplay?: () => void
  /** Opens the save picker on the title screen. */
  onSaves?: () => void
  still?: boolean
  active?: boolean
  news?: string
  /** Good places to go first, for somebody who has not been anywhere. */
  beginnings?: readonly BeginningPlace[]
  /** They come up out of a village. */
  rise?: Rise | null
  /** The village that has just joined SkellyNet: its lines go out to the others. */
  joined?: string | null
  /** Somebody goes in there. Says `false` if nothing is going to come of it. */
  onEnter: (at: At, spot: OverlandSpot | null) => boolean | void
  /** Where they may go to next. */
  onNear?: (spots: readonly OverlandSpot[]) => void
  /** They are on their way down into a village or up out of one, or that is over. */
  onDive?: (under: boolean) => void
  onNews?: (text: string) => void
  onReady?: () => void
  onEngineReady?: (engine: OverlandEngine) => void
  /** Controls of the page, over the top of the map. */
  children?: ReactNode
}

const MOST_CITIES = 8
const NAME = title()

export default function OverlandScene({ globe, outlines, world, tongues, initialHero, initialEye, skipIntro = false, whole = false, welcome = null, home = null, still = false, active = true, news = '', beginnings = [], rise = null, joined = null, onReplay, onSaves, onEnter, onNear, onDive, onNews, onReady, onEngineReady, children }: OverlandSceneProps) {
  const tr = useI18n()
  const root = useRef<HTMLDivElement>(null)
  const surface = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const tags = useRef<HTMLDivElement>(null)
  const engine = useRef<OverlandEngine | null>(null)

  const [selected, setSelected] = useState<OverlandSpot | null>(null)
  const [meter, setMeter] = useState(0)
  const [follow, setFollow] = useState(false)
  const [far, setFar] = useState(true)
  const [above, setAbove] = useState(true)
  /** The whole globe is to be seen already. */
  const [fits, setFits] = useState(true)
  /** Zooming back out to the whole globe brings up the title and Saves overlay again. */
  const [globeMenu, setGlobeMenu] = useState(false)
  const wasFits = useRef(true)
  const [tip, setTip] = useState<Pointed | null>(null)
  const [atlas, setAtlas] = useState(false)
  const [layering, setLayering] = useState(false)
  /** The flat map lies over the globe, which stands still under it. */
  const [flat, setFlat] = useState(false)
  /** The language whose page is open, or that was pressed on a card. */
  const [looked, setLooked] = useState<string | null>(null)
  const [languages, setLanguages] = useState<ReadonlyMap<string, MapLanguage> | null>(null)
  const [greeted, setGreeted] = useState(false)
  /** Whether there is a globe yet that can make room for what lies over it. */
  const [drawn, setDrawn] = useState(false)
  const [diving, setDiving] = useState(rise !== null)

  const latest = useRef({ onEnter, onNews, onNear, onDive })
  latest.current = { onEnter, onNews, onNear, onDive }
  const tongue = useCallback((code: string, own: string) => {
    const one = languages?.get(code)
    return { name: one ? nameIn(one, tr.locale) : own, own, supported: tongues.standing(code) === 'villages' }
  }, [languages, tongues, tr.locale])
  const words = useRef<OverlandWords>(null!)
  words.current = {
    water: tr('That is water. Pick a place on land.'),
    onceMore: tr('Zoom in once more to enter.'),
    named: spot => placeName(tr, spot),
    enter: spot => enterName(tr, spot),
    games: placeNames(tr),
    everybody: tr('Every language'),
    tongue,
    inTheSky: thing => thing.kind === 'star' ? thing.name : thing.kind === 'figure' ? thing.names[tr.locale]
      : { mercury: tr('Mercury'), venus: tr('Venus'), mars: tr('Mars'), jupiter: tr('Jupiter'), saturn: tr('Saturn'), uranus: tr('Uranus'), neptune: tr('Neptune') }[thing.id],
  }

  /** The land is painted around the places that there are, so only with other ones it takes another map. */
  const places = useMemo(() => placesIn(world.spots), [world])
  /** Where he stood and from where one saw it when there were other places under the open map. */
  const last = useRef<{ places: number; hero: At; eye: Camera } | null>(null)
  useEffect(() => {
    if (!surface.current || !canvas.current || !tags.current) return
    const before = last.current?.places === places ? null : last.current
    const made = createOverlandEngine({
      surface: surface.current, canvas: canvas.current, tagsHost: tags.current, globe, outlines, world, skipIntro, whole,
      initialHero: before?.hero ?? initialHero, initialEye: before?.eye ?? initialEye, rise: before ? null : rise,
      words: () => words.current,
      coveredRects: () => root.current ? [...root.current.querySelectorAll<HTMLElement>('.overland-panel, .overland-hud > *, .overland-switches > :not([data-away])')].filter(element => !element.hidden && element.offsetParent !== null).map(element => element.getBoundingClientRect()) : [],
      callbacks: {
        onSelect: setSelected,
        onEnter: (at, spot) => latest.current.onEnter(at, spot),
        onNear: spots => latest.current.onNear?.(spots),
        onDive: under => { setDiving(under); latest.current.onDive?.(under) },
        onLinked: towns => playEffect(towns === 0 ? { kind: 'wave' } : { kind: 'line', nth: towns - 1 }),
        onZoomChange: now => {
          setMeter(before => Math.abs(before - now.meter) > 0.002 ? now.meter : before)
          setFollow(now.follow)
          setFar(now.far)
          setAbove(now.above)
          setFits(now.whole)
        },
        onNews: text => latest.current.onNews?.(text),
        onTooltip: setTip,
      },
    })
    engine.current = made
    // A card that is open says what has become of the same place.
    if (before && selected) made.select(world.get(selected.place.id) ?? null)
    setDrawn(true)
    onEngineReady?.(made)
    // Somebody who has been looking at the map has nothing to wait for when the world on it changes.
    if (!before) onReady?.()
    return () => { last.current = { places, hero: { lat: made.hero.lat, lon: made.hero.lon }, eye: { ...made.eye } }; made.dispose(); engine.current = null }
    // Made once for this globe and these places.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [globe, places])
  // Whatever else changes about the world changes on the map that is there, and whoever is doing something on it goes on.
  useEffect(() => {
    const map = engine.current
    if (map?.renew(world) && selected) map.select(world.get(selected.place.id) ?? null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [world])
  useEffect(() => { engine.current?.setActive(active && !flat) }, [active, flat, places])
  useEffect(() => { engine.current?.setStill(still) }, [still, places])

  // --- The Earth as it is, and what of it one wants to see ---
  const earth = useEarthView(active), show = useSkyStore(state => state.show)
  // One language that is looked at glows alone. Otherwise the learner's own do, each in its color.
  const { favorites, standing } = tongues
  const glowing = useMemo(() => (looked ? [looked] : favorites).map(code => ({ code, ink: inkOf(code, favorites) })), [looked, favorites])
  useEffect(() => { engine.current?.light(glowing) }, [glowing, places])
  const skellyNet = useBoardStore(state => state.network)
  const loadNetwork = useBoardStore(state => state.loadNetwork)
  const upgradeNode = useBoardStore(state => state.upgradeNode)
  const showBoard = useBoardStore(state => state.show)
  const boardBusy = useBoardStore(state => state.busy)
  const coinBalance = useWorldStore(state => state.snapshot?.coinBalance ?? 0)
  useEffect(() => {
    if (active) void loadNetwork()
  }, [active, world, loadNetwork])
  useEffect(() => { engine.current?.network?.(skellyNet) }, [skellyNet, places])
  useEffect(() => { if (joined !== null) engine.current?.join(joined) }, [joined, places])
  const selectedHub = useMemo(
    () => (selected && skellyNet ? skellyNet.nodes.find(node => node.placeId === selected.place.id) ?? null : null),
    [selected, skellyNet],
  )
  const choice = useSkyStore(state => state.among), colored = earth.layers.languages
  const among = useMemo(() => choice === 'all' ? null : new Set(choice === 'mine' ? favorites : TONGUES.flatMap(({ code }) => standing(code) === 'villages' ? code : [])), [choice, favorites, standing])
  // More than the learner's own make a map of languages, with their names on it.
  const chart = useMemo(() => colored && !looked && choice !== 'mine' ? { among, inks: babelInks(favorites) } : undefined, [among, choice, colored, favorites, looked])
  useEffect(() => { engine.current?.view({ ...earth, chart }) }, [earth, chart, tongue, places])
  /** The colors that there are on the globe at the moment, by the codes of their languages. */
  const lit = useMemo(() => {
    const codes = !colored ? [] : chart ? TONGUES.map(({ code }) => code).filter(code => !chart.among || chart.among.has(code)) : glowing.map(({ code }) => code)
    return new Map(codes.map(code => [code, css(inkOf(code, favorites))]))
  }, [chart, colored, favorites, glowing])

  useEffect(() => {
    if (languages || (!chart && !atlas && !selected && !flat)) return
    mapLanguages().then(setLanguages).catch((error: unknown) => reportFault('Reading the languages of the map', error))
  }, [atlas, chart, flat, languages, selected])
  const look = useCallback((code: string | null) => {
    setLooked(code)
    if (code !== null) { engine.current?.select(null); engine.current?.turnTo(code) }
  }, [])
  const cities = useCallback((code: string) => world.spots
    .filter(({ place }) => (place.city !== undefined || place.landing) && heardAt(whereIs(place).lat, whereIs(place).lon)[0]?.code === code)
    // Where there is something to play somebody has been already, and may want to go again.
    .sort((a, b) => b.games.length - a.games.length || (a.place.city ?? -1) - (b.place.city ?? -1)).slice(0, MOST_CITIES).map(({ place, range }) => ({ id: place.id, name: place.name, range })), [world])
  /** Turns the globe to a place, sends Skelly there and opens its card. */
  const visit = (id: string) => {
    const spot = world.get(id)
    if (!spot || !engine.current) return
    setAtlas(false)
    setGreeted(true)
    engine.current.visit(spot)
  }
  const greeting = far && beginnings.length > 0 && !greeted && !selected && !atlas
  const titleHome = welcome ?? home
  const showTitle = Boolean(welcome) || (globeMenu && fits && !selected && !atlas && !layering && !flat && !diving && !greeting && Boolean(titleHome || onSaves))

  // Zooming out from close-up to the whole globe brings the title and Saves overlay right back.
  useEffect(() => {
    if (!fits) {
      setGlobeMenu(false)
    } else if (!wasFits.current && !selected && !atlas && !layering && !flat && !diving && !greeting) {
      setGlobeMenu(true)
    }
    wasFits.current = fits
  }, [fits, selected, atlas, layering, flat, diving, greeting])
  // Beside a panel, or above it, the globe has a middle of its own.
  useLayoutEffect(() => {
    const box = root.current, name = box?.querySelector<HTMLElement>('.overland-name')
    const panel = box?.querySelector<HTMLElement>('.atlas') ?? box?.querySelector<HTMLElement>('.layers-panel') ?? box?.querySelector<HTMLElement>('.beginnings, .overland-welcome, .overland-card')
    if (!box || !engine.current) return
    const covered = (): Covered | null => {
      const all = box.getBoundingClientRect(), over = panel?.getBoundingClientRect()
      if (all.width === 0) return null
      if (!over) return NOTHING
      if (name) return { ...NOTHING, top: name.getBoundingClientRect().bottom - all.top, bottom: all.bottom - over.top }
      // The card of a place stands in a corner, out of the way. On a phone it lies across the foot, and whoever walks there is above it.
      if (panel?.matches('.overland-card')) return over.width > all.width * 0.7 ? { ...NOTHING, bottom: all.bottom - over.top } : NOTHING
      return far ? roomBeside(all, over) : NOTHING
    }
    const measure = () => { const under = covered(); if (under) engine.current?.keepClear(under) }
    measure()
    const watch = new ResizeObserver(measure)
    watch.observe(box)
    if (panel) watch.observe(panel)
    if (name) watch.observe(name)
    return () => watch.disconnect()
  }, [drawn, atlas, layering, languages, greeting, far, places, showTitle, selected])

  // --- Coming back ---
  const begun = useRef(false)
  useEffect(() => { if (showTitle) begun.current = false }, [showTitle])
  /** Whatever they do with the globe, they have looked at the name long enough. */
  const onLooked = welcome?.onLooked
  const dismissTitle = useCallback(() => {
    onLooked?.()
    setGlobeMenu(false)
  }, [onLooked])
  useEffect(() => { if (selected || atlas || layering || flat) dismissTitle() }, [dismissTitle, selected, atlas, layering, flat])
  const goBack = () => {
    if (!titleHome || begun.current) return
    begun.current = true
    setGlobeMenu(false)
    unlockRewardAudio()
    const spot = world.get(titleHome.place)
    if (spot && engine.current) engine.current.goIn(spot); else titleHome.onBack()
  }

  /** The languages to look through, with the colors that they have on the globe. Where they are spoken is only to be seen
   * on the whole of it. */
  const list = () => {
    if (!atlas) {
      show('languages', true)
      if (!far) engine.current?.flyGlobe()
    }
    setAtlas(!atlas)
    setLooked(null)
  }

  // The back button of a phone leads one step out: up again for whoever is on the way down, away from whatever lies over
  // the map, and then to the whole globe. Only from there it leads out of the app.
  const [steps, setSteps] = useState(0)
  const stepOut = useRef(() => {})
  stepOut.current = () => {
    const map = engine.current
    if (map?.diving?.()) map.turnBack?.()
    else if (atlas) { setAtlas(false); setLooked(null) } else if (selected) map?.select(null)
    else map?.flyGlobe()
    setSteps(before => before + 1)
  }
  const within = active && (diving || atlas || selected !== null || !fits)
  useEffect(() => within ? openOverlay(() => stepOut.current()) : undefined, [within, steps])

  const layout = useCallback((spot: OverlandSpot, rect: DOMRect) => engine.current?.makeRoomForCard(spot, rect), [])

  return <><div ref={root} className="overland-root" data-far={far ? '' : undefined} data-welcome={showTitle ? '' : undefined} data-diving={diving ? '' : undefined} inert={flat}>
    <div
      ref={surface}
      className="overland-map"
      role="application"
      aria-label={tr('World map')}
      tabIndex={0}
      onPointerDown={dismissTitle}
      onWheel={event => {
        if (event.deltaY < 0) dismissTitle()
        else if (event.deltaY > 0 && fits && !selected && !atlas && !layering && !flat && !diving && !greeting) setGlobeMenu(true)
      }}
    >
      <canvas ref={canvas} className="overland-canvas" />
      <div ref={tags} className="overland-tags" />
    </div>
    {children}
    <GlobeSwitches near={!above} listed={atlas} onList={list} net={Boolean(skellyNet?.nodes.length)} onHubs={showTitle ? undefined : () => showBoard('network', skellyNet?.activeVillageId ?? null)} onLayers={setLayering} />

    <div className="overland-panel world-frame overland-zoom">
      <button type="button" className="world-button icon" aria-label={tr('Zoom in')} title={tr('Zoom in')} onClick={() => engine.current?.zoomStep(1)}>+</button>
      <div className="overland-where" aria-hidden="true"><span className="overland-where-thumb" style={{ bottom: `calc(${meter * 100}% - 3px)` }} /></div>
      <button type="button" className="world-button icon" aria-label={tr('Zoom out')} title={tr('Zoom out')} onClick={() => { if (fits && !selected && !atlas && !layering && !flat && !diving && !greeting) setGlobeMenu(true); else engine.current?.zoomStep(-1) }}>−</button>
      <button type="button" className="world-button icon" disabled={fits && showTitle} aria-label={tr('The whole globe')} title={tr('The whole globe')} onClick={() => { if (fits) setGlobeMenu(true); else engine.current?.flyGlobe() }}><Glyph name="map" /></button>
      <button type="button" className="world-button icon" aria-label={tr('Flat map')} title={tr('Flat map')} onClick={() => setFlat(true)}><Glyph name="sheet" /></button>
      <button type="button" className="world-button icon" disabled={follow} aria-label={tr('Back to Skelly')} title={tr('Back to Skelly')} onClick={() => engine.current?.flyHome()}><Glyph name="home" /></button>
    </div>

    {showTitle && <>
      <h1 className="opening-title overland-name"><span className="sr-only">SkellySpeak</span><PixelArt art={NAME} style={{ width: undefined, height: undefined }} /></h1>
      <footer className="opening-foot overland-welcome">
        <div>
          {titleHome && <button type="button" className="world-button primary opening-begin" autoFocus={Boolean(welcome)} onClick={goBack}>{tr('Back to {village}', { village: titleHome.name })}</button>}
          {onSaves && <button type="button" className="world-button" onClick={onSaves}>{tr('Saves')}</button>}
          {onReplay && <button type="button" className="world-button" onClick={onReplay}>{tr('Replay intro')}</button>}
        </div>
        <Gift><VersionMark /></Gift>
      </footer>
    </>}
    {atlas && languages && <Atlas languages={languages} readIn={tongues.readIn} favorites={favorites} standing={tongues.standing} instead={tongues.instead} looked={looked} ink={code => lit.get(code)} cities={cities} onLook={look}
      onFavorite={tongues.onFavorite} onCity={visit} onChat={tongues.onChat} onClose={() => { setAtlas(false); setLooked(null) }} />}
    {greeting && <Beginnings places={beginnings} onLook={visit} onReplay={onReplay} onClose={() => setGreeted(true)} />}
    {selected && <PlaceCard spot={selected} visibility={world.look(selected)} talked={tongues.talkedAt(whereIs(selected.place))} lit={lit} called={tongue}
      hub={selectedHub} miss={selectedHub && missOf(skellyNet, selectedHub.villageId)} coins={coinBalance} hubBusy={boardBusy}
      onUpgradeHub={villageId => { void upgradeNode(villageId) }}
      onOpenNetwork={villageId => showBoard('network', villageId)}
      onClose={() => engine.current?.select(null)} onEnter={spot => engine.current?.goIn(spot)} onWhoTold={at => engine.current?.flyTo(at, Math.max(engine.current.eye.s, 32))}
      onLanguage={tongue => { show('languages', true); setAtlas(true); look(tongue.code) }} onLayout={layout} />}
    {news && <div className="overland-panel world-frame overland-news" role="status">{news}</div>}
    {tip && <Tip {...tip} />}
  </div>
    {flat && <FlatMap globe={globe} own={favorites} among={among} called={tongue} onClose={() => setFlat(false)} onGo={at => { setFlat(false); engine.current?.setActive(active); engine.current?.flyTo(at, Math.max(engine.current.eye.s, 32)) }} />}
  </>
}
