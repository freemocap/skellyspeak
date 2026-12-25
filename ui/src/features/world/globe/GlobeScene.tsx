import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useI18n } from '../../../components/localization/i18n'
import { translatedName } from '../../../domain/localization'
import { openPlaces } from '../../../domain/world/economy'
import type { CreateVillageInput, WorldCatalog, WorldSnapshot } from '../../../generated/contracts'
import { useReducedMotion } from '../../../platform/appearance/motion'
import { unlockRewardAudio } from '../../../platform/audio/reward-sounds'
import { languageFor } from '../../../platform/ipc/tauri'
import { Coins } from '../Counters'
import type { Covered } from '../covered'
import { Glyph } from '../PixelArt'
import { SoundButton } from '../SoundButton'
import { ClosedPlace } from './ClosedPlace'
import { createGlobeEngine, type GlobeEngine, type GlobeEvents } from './engine'
import { FoundVillage } from './FoundVillage'
import { PostcardStrip, type Destination } from './PostcardStrip'
import { drawPlanet } from './studio'

/** What leaving the map for a village needs: a way to fall towards it. */
export interface GlobeHandle { dive: (regionId: string) => void }

const TURN = { ArrowLeft: [-14, 0], ArrowRight: [14, 0], ArrowUp: [0, 10], ArrowDown: [0, -10] } as const

/** The planet with every place on it. Pressing one the learner has settled goes
 * there; pressing any other opens what a village there would be like, or what can be
 * done until there is one. */
export function GlobeScene({ catalog, snapshot, busy, active, now, language: practising, arriving, showing, onReady, onFailed, onVisit, onFound, onLearn, onRules, handle }: {
  catalog: WorldCatalog
  snapshot: WorldSnapshot
  busy: boolean
  active: boolean
  now: Date
  /** The language being practised, whose places come first. */
  language: string | null
  /** The region just left, to pull back up from; null when the app opens here. */
  arriving: string | null
  /** A region the learner was sent to look at, as if they had pressed it. */
  showing: string | null
  onReady: () => void
  onFailed: (error: unknown) => void
  onVisit: (villageId: string) => void
  onFound: (input: CreateVillageInput) => void
  /** Goes to talk in a language that has no village yet. */
  onLearn: (language: string, variety: string) => void
  onRules: () => void
  handle: (globe: GlobeHandle | null) => void
}) {
  const tr = useI18n()
  const still = useReducedMotion()
  const canvas = useRef<HTMLCanvasElement>(null)
  const scene = useRef<HTMLElement>(null)
  const [engine, setEngine] = useState<GlobeEngine | null>(null)
  const [over, setOver] = useState<string | null>(null)
  const [chosen, setChosen] = useState<string | null>(showing)
  useEffect(() => { if (showing) setChosen(showing) }, [showing])
  const { villages, activeVillageId } = snapshot

  const destinations = useMemo<Destination[]>(() => {
    const { regions, open_languages: opened } = catalog.regions
    const listed = regions.flatMap(region => {
      const language = languageFor(region.default_language)
      const village = villages.find(entry => entry.regionId === region.id) ?? null
      const spoken = village ? languageFor(village.languageId) : language
      return spoken ? [{ region, language: spoken, village, open: village !== null || opened.includes(region.default_language) }] : []
    })
    const rank = ({ village, region, open }: Destination) => village ? (village.id === activeVillageId ? 0 : 1) : !open ? 4 : region.default_language === practising ? 2 : 3
    const name = ({ language }: Destination) => translatedName(tr.locale, language.name)
    return listed.sort((a, b) => rank(a) - rank(b) || name(a).localeCompare(name(b), tr.browserLocale))
  }, [catalog, villages, activeVillageId, practising, tr])
  const places = useMemo(() => destinations.map(({ region, village, open }) => ({
    id: region.id, lat: region.coordinates.lat, lon: region.coordinates.lon, open, cloth: open ? region.look.accents[0] : 'grey' as const,
    settled: village ? { level: Math.max(1, openPlaces(village).open - 3), wall: region.look.paints[0], roof: region.look.roof_paint } : null,
    // A village that is asleep has little more than its welcome center.
    clearing: !village ? 0 : village.awake ? 5 + openPlaces(village).open : 3,
  })), [destinations])
  const active_ = villages.find(village => village.id === activeVillageId) ?? null

  const go = useCallback((destination: Destination) => {
    unlockRewardAudio()
    if (destination.village) onVisit(destination.village.id)
    else setChosen(destination.region.id)
  }, [onVisit])

  const events = useRef<GlobeEvents>({ over() {}, pressed() {} })
  events.current = {
    over: id => { engine?.point(null); setOver(id) },
    pressed: id => { const destination = destinations.find(entry => entry.region.id === id); if (destination) go(destination) },
  }
  const latest = useRef({ places, still, now, arriving, onReady, onFailed, handle })
  latest.current = { places, still, now, arriving, onReady, onFailed, handle }

  useLayoutEffect(() => {
    let gone = false
    let made: GlobeEngine | null = null
    const watch = new ResizeObserver(() => made?.resize())
    drawPlanet().then(({ atlas, planet }) => {
      if (gone || !canvas.current || !scene.current) return
      const element = canvas.current
      const root = scene.current
      const bars = () => ({ head: root.querySelector('.globe-hud')?.clientHeight ?? 0, foot: root.querySelector('.postcard-strip')?.clientHeight ?? 0 })
      made = createGlobeEngine({ canvas: element, atlas, planet, bars, events: { over: id => events.current.over(id), pressed: id => events.current.pressed(id) } })
      const { places: known, arriving: from } = latest.current
      made.setStill(latest.current.still)
      made.setClock(latest.current.now)
      made.setPlaces(known)
      const start = known.find(place => place.id === from) ?? known[0]
      if (start) made.start(start, from ? 'ground' : 'orbit', known.some(place => place.settled) || from !== null)
      watch.observe(element)
      const strip = root.querySelector('.postcard-strip')
      if (strip) watch.observe(strip)
      setEngine(made)
      latest.current.handle(made)
      latest.current.onReady()
    }).catch((error: unknown) => { if (!gone) latest.current.onFailed(error) })
    return () => { gone = true; watch.disconnect(); made?.dispose(); latest.current.handle(null) }
  }, [])
  useEffect(() => engine?.setActive(active), [engine, active])
  useEffect(() => engine?.setStill(still), [engine, still])
  useEffect(() => engine?.setClock(now), [engine, now])
  useEffect(() => engine?.setPlaces(places), [engine, places])
  useEffect(() => { engine?.choose(chosen) }, [engine, chosen])
  const cover = useCallback((covered: Covered) => engine?.cover(covered), [engine])
  const close = useCallback(() => setChosen(null), [])

  useEffect(() => {
    if (!active || !engine) return
    const press = (event: KeyboardEvent) => {
      const at = event.target as HTMLElement
      if (event.ctrlKey || event.metaKey || event.altKey || at.closest('input, textarea, select, dialog, [role="dialog"]')) return
      if (at !== document.body && !scene.current?.contains(at)) return
      const turn = Object.hasOwn(TURN, event.key) ? TURN[event.key as keyof typeof TURN] : null
      if (turn) { event.preventDefault(); engine.turn(turn[0], turn[1]) }
      else if (event.key === '+' || event.key === '=') engine.lean(1.25)
      else if (event.key === '-') engine.lean(0.8)
    }
    window.addEventListener('keydown', press)
    return () => window.removeEventListener('keydown', press)
  }, [active, engine])

  const looked = destinations.find(entry => entry.region.id === chosen && !entry.village)
  return <section ref={scene} className="world-scene globe" aria-label={tr('World map')}>
    <canvas ref={canvas} className="globe-canvas" aria-hidden="true" />
    {engine && <div className="globe-tags" aria-hidden="true">
      {destinations.map(({ region, language, village, open }) => <span key={region.id} ref={element => engine.pin(region.id, element)} className="globe-tag" data-settled={village ? '' : undefined} data-picked={over === region.id || chosen === region.id ? '' : undefined}>
        <strong dir="auto">{village?.name ?? translatedName(tr.locale, region.label)}</strong><small>{translatedName(tr.locale, language.name)}{!open && ` · ${tr('Coming soon')}`}</small>
      </span>)}
    </div>}
    <header className="globe-hud">
      {active_ ? <button type="button" className="world-button" onClick={() => onVisit(active_.id)}><Glyph name="home" />{tr('Back to {village}', { village: active_.name })}</button>
        : <h1 className="world-chip globe-title">{tr('Choose a place for your first village')}</h1>}
      <SoundButton />
      <button type="button" className="world-button icon globe-rules" aria-label={tr('How the village works')} onClick={onRules}><Glyph name="book" /></button>
      {villages.length > 0 && <span className="world-chip"><span className="sr-only">{tr('Coins')}</span><Coins amount={snapshot.coinBalance} /></span>}
    </header>
    <PostcardStrip destinations={destinations} catalog={catalog} now={now} chosen={chosen} onPoint={id => engine?.point(id)} onPick={go} />
    {looked && (looked.open
      ? <FoundVillage key={looked.region.id} destination={looked} catalog={catalog} now={now} busy={busy} onFound={onFound} onClose={close} onCover={cover} />
      : <ClosedPlace key={looked.region.id} destination={looked} catalog={catalog} now={now} onLearn={onLearn} onClose={close} onCover={cover} />)}
  </section>
}
