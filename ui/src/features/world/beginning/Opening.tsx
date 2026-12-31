import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import { useI18n } from '../../../components/localization/i18n'
import { translatedName, UI_LOCALE_METADATA } from '../../../domain/localization'
import { codeOf } from '../../../domain/world/languages'
import { homeOf } from '../../../domain/world/tongues'
import type { WorldCatalog } from '../../../generated/contracts'
import { useReducedMotion } from '../../../platform/appearance/motion'
import { unlockRewardAudio } from '../../../platform/audio/reward-sounds'
import { playEffect } from '../../../platform/audio/world/world-sound'
import { languages } from '../../../platform/ipc/tauri'
import { useEarthView } from '../../../state/world/sky'
import { title } from '../art/title'
import { Gift } from '../../../components/controls/Gift'
import { LayersButton } from '../Layers'
import { inksFor } from '../overland/inks'
import { loadOverlandGlobe } from '../overland/project'
import { Glyph, PixelArt } from '../PixelArt'
import { SoundButton } from '../SoundButton'
import { SpokenLine } from '../SpokenLine'
import { Choice, type Offer } from './Choice'
import { createCosmos, type Cosmos } from './cosmos'
import { IntroSample } from './IntroSample'
import { ASKS, FAREWELL, STORY } from './story'
import { VersionMark } from './VersionMark'

const NAME = title()
const OUTBREAK_S = 3.8
/** Brisk murmur speed so the intro feels punchy and lively. */
const INTRO_LETTER_MS = 24
/** How high he speaks, in Hz: lower than anybody else, and still not like thunder. */
const VOICE = 82
/** As many cities as have their lights on at night. */
const CITIES = 320
/** How many languages are there to choose from before somebody asks for more. */
const FIRST = 12

/** The first thing that somebody new sees: the world as it is right now, to be spun by hand, and the little Skelly
 * walking on top of it. It goes on with somebody who is larger than the world, who tells how the brambles came over it
 * and why the learner can do something about them, asks which languages they would like, and sends them down. */
export function Opening({ again, busy, catalog, favorites, onLocale, onReady, onFailed, onDone, onSkip, onSaves }: {
  /** They have asked to hear it, and it begins without another press. */
  again: boolean
  busy: boolean
  catalog: WorldCatalog | null
  /** What they have chosen before, if they hear this again. */
  favorites: readonly string[]
  /** Another language for the app, by the name of its interface. */
  onLocale: (locale: string) => void
  onReady: () => void
  onFailed: (error: unknown) => void
  /** With the languages that were chosen, by their names in the app, the first one first. */
  onDone: (chosen: readonly string[]) => void
  onSkip: () => void
  /** Opens the save picker on the title screen. */
  onSaves?: () => void
}) {
  const tr = useI18n()
  const still = useReducedMotion()
  const canvas = useRef<HTMLCanvasElement>(null)
  const story = useRef<HTMLDivElement>(null)
  const [cosmos, setCosmos] = useState<Cosmos | null>(null)
  /** Which line is being told: none before the learner has begun, and one more than there are to choose. */
  const [line, setLine] = useState<number | null>(null)
  /** Optional secondary beat index inside `STORY[line].more`, or null on the fast main path. */
  const [detail, setDetail] = useState<number | null>(null)
  const [chosen, setChosen] = useState<readonly string[]>(favorites)
  const [more, setMore] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const latest = useRef({ still, onReady, onFailed })
  latest.current = { still, onReady, onFailed }
  const choosing = line === STORY.length
  /** The first view, before anything is told. */
  const waiting = line === null && !again

  const cities = useMemo(() => catalog?.places.filter(place => place.kind === 'city').slice(0, CITIES).map(({ lat, lon }) => ({ lat, lon })), [catalog])
  useLayoutEffect(() => {
    if (!cities) return
    let gone = false
    let made: Cosmos | null = null
    const watch = new ResizeObserver(() => made?.resize())
    loadOverlandGlobe().then(({ globe }) => {
      if (gone || !canvas.current) return
      made = createCosmos({ canvas: canvas.current, globe, lights: cities })
      made.setStill(latest.current.still)
      watch.observe(canvas.current)
      setCosmos(made)
      latest.current.onReady()
    }).catch((error: unknown) => { if (!gone) latest.current.onFailed(error) })
    return () => { gone = true; watch.disconnect(); made?.dispose() }
  }, [cities])
  useEffect(() => cosmos?.setStill(still), [cosmos, still])

  // Whoever speaks keeps clear of what is written below.
  const telling = line !== null
  // --- What the world looks like, before anything is told ---
  const earth = useEarthView()
  useEffect(() => cosmos?.dress(earth), [cosmos, earth])
  useEffect(() => cosmos?.tell(telling), [cosmos, telling])
  const hand = useRef<{ id: number; x: number; y: number } | null>(null)
  const grab = (event: PointerEvent<HTMLCanvasElement>) => {
    if (event.button !== 0 || hand.current) return
    event.currentTarget.setPointerCapture(event.pointerId)
    hand.current = { id: event.pointerId, x: event.clientX, y: event.clientY }
    cosmos?.grab()
  }
  const drag = (event: PointerEvent<HTMLCanvasElement>) => {
    const from = hand.current
    if (!from || from.id !== event.pointerId) return
    cosmos?.drag(event.clientX - from.x, event.clientY - from.y)
    hand.current = { id: from.id, x: event.clientX, y: event.clientY }
  }
  const release = (event: PointerEvent<HTMLCanvasElement>) => { if (hand.current?.id === event.pointerId) { hand.current = null; cosmos?.release() } }
  useLayoutEffect(() => {
    const panel = story.current
    if (!cosmos || !panel) return
    const measure = () => cosmos.keepClear(panel.offsetHeight + parseFloat(getComputedStyle(panel).marginBottom))
    measure()
    const watch = new ResizeObserver(measure)
    watch.observe(panel)
    return () => watch.disconnect()
  }, [cosmos, telling])

  const tell = (next: number, nextDetail: number | null = null) => {
    setLine(next)
    setDetail(nextDetail)
    const beat = STORY[next]
    const step = nextDetail !== null ? beat?.more?.[nextDetail] : beat
    cosmos?.speak(true)
    cosmos?.act(step?.does ?? 'ask')
    const brings = step?.brings
    if (brings === 'hop') cosmos?.hop()
    if (brings === 'brambles') {
      cosmos?.overgrow(OUTBREAK_S)
      if (!still) playEffect({ kind: 'brambles', seconds: OUTBREAK_S })
    }
    if (brings === 'network') {
      cosmos?.network('roads')
      if (!still) playEffect({ kind: 'bloom' })
    } else if (brings === 'bridges') {
      cosmos?.network('bridges')
      if (!still) playEffect({ kind: 'bloom' })
    } else {
      cosmos?.network('off')
    }
  }
  const begin = () => {
    unlockRewardAudio()
    cosmos?.rise()
    // Whoever comes from another view has heard the clouds on the way here.
    if (!still && !again) playEffect({ kind: 'clouds' })
    tell(0)
  }
  useEffect(() => {
    if (again && cosmos) begin()
    // Once, as soon as there is a world to stand on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [again, cosmos])
  const spoken = useCallback(() => cosmos?.speak(false), [cosmos])

  // --- What may be chosen ---
  const open = catalog?.regions.open_languages
  const offers = useMemo(() => {
    const all = languages().map(({ code, endonym, name, languageTag, direction }): Offer => ({ id: code, own: endonym, name: translatedName(tr.locale, name), tag: languageTag ?? code, direction }))
    // Hardly anybody comes to speak the language they read this in.
    const place = ({ id }: Offer) => (open?.indexOf(id) ?? 0) + (id === tr.locale ? 1000 : 0)
    const ready = all.filter(({ id }) => open?.includes(id)).sort((a, b) => place(a) - place(b))
    return { ready, others: all.filter(({ id }) => !open?.includes(id)) }
  }, [open, tr.locale])
  // The ones that most people speak come first, and the others are one press away.
  const [first, later] = [offers.ready.slice(0, FIRST), [...offers.ready.slice(FIRST), ...offers.others]]
  const all = more || later.some(({ id }) => favorites.includes(id))
  const inks = useMemo(() => inksFor(chosen.flatMap(id => codeOf(id) ?? [])), [chosen])
  const inkOf = (id: string) => { const code = codeOf(id); return code ? inks.get(code)?.css : undefined }
  useEffect(() => { if (choosing) cosmos?.light([...inks].map(([code, { tone }]) => ({ code, ink: tone }))) }, [cosmos, inks, choosing])
  const toggle = (id: string) => {
    const on = !chosen.includes(id)
    setChosen(on ? [...chosen, id] : chosen.filter(other => other !== id))
    const home = on && homeOf(codeOf(id) ?? '')
    if (home) cosmos?.turnTo(home)
  }
  const leave = () => {
    const [first] = chosen
    const home = catalog?.regions.regions.find(region => region.default_language === first)?.coordinates ?? homeOf(codeOf(first) ?? '')
    if (!cosmos || !home) { onDone(chosen); return }
    setLeaving(true)
    cosmos.speak(true)
    playEffect({ kind: 'bloom' })
    cosmos.send({ lat: home.lat, lon: home.lon }, () => onDone(chosen))
  }

  const beat = line !== null && !choosing ? STORY[line] : undefined
  const extras = beat?.more ?? []
  const activeStep = detail !== null ? extras[detail] : beat
  const says = leaving ? FAREWELL : choosing ? ASKS : activeStep?.says ?? ''
  const sample = !leaving && !choosing ? activeStep?.sample : undefined
  const hasMoreDetails = detail !== null && detail + 1 < extras.length
  const stepKey = `${line ?? 'none'}:${detail ?? 'main'}`
  return <section className="world-scene globe opening" aria-label="SkellySpeak" data-telling={waiting ? undefined : ''}>
    <canvas ref={canvas} className="globe-canvas" aria-hidden="true" onPointerDown={grab} onPointerMove={drag} onPointerUp={release} onPointerCancel={release} />
    <header className="opening-head one-row">
      {waiting && <LayersButton places={false} />}
      <SoundButton />
      {waiting
        ? <label className="world-chip opening-locale"><Glyph name="map" /><span className="sr-only">{tr('App language')}</span>
            <select value={tr.locale} disabled={busy} onChange={event => onLocale(event.target.value)}>
              {Object.entries(UI_LOCALE_METADATA).map(([id, { endonym, tag }]) => <option key={id} value={id} lang={tag}>{endonym}</option>)}
            </select></label>
        : <button type="button" className="world-button" disabled={leaving} onClick={onSkip}>{tr('Skip')}</button>}
    </header>
    <h1 className="opening-title"><span className="sr-only">SkellySpeak</span><PixelArt art={NAME} style={{ width: undefined, height: undefined }} /></h1>
    {waiting && <footer className="opening-foot">
      <div>
        <button type="button" className="world-button primary opening-begin" disabled={!cosmos || busy} onClick={begin}>{tr('Begin')}</button>
        {onSaves && <button type="button" className="world-button" disabled={busy} onClick={onSaves}>{tr('Saves')}</button>}
      </div>
      <Gift><VersionMark /></Gift>
    </footer>}
    {line !== null && <div ref={story} className="world-frame opening-story" data-choosing={choosing && !leaving ? '' : undefined} data-has-sample={sample ? '' : undefined}>
      <SpokenLine key={says} text={tr(says)} language={tr.browserLocale} direction={UI_LOCALE_METADATA[tr.locale].direction} voice={VOICE} speedMs={INTRO_LETTER_MS} onSpoken={spoken}>{tr(says)}</SpokenLine>
      {sample && <IntroSample kind={sample} />}
      {choosing && !leaving && <Choice ready={all ? offers.ready : first} others={all ? offers.others : []} chosen={chosen} ink={inkOf} onToggle={toggle} />}
      {choosing && !leaving && !all && <button type="button" className="md-term" onClick={() => setMore(true)}>{tr('More languages')}</button>}
      {!leaving && (choosing
        ? <button type="button" className="world-button primary" disabled={chosen.length === 0 || busy} onClick={leave}>{tr('Jump down')}</button>
        : <div className="opening-actions">
            <span className="opening-pips" aria-hidden="true">
              {STORY.map((item, index) => <i key={item.says} data-state={index === line ? 'now' : index < line ? 'past' : 'next'} />)}
              {detail !== null && extras.length > 1 && <span className="opening-detail-step">{`${tr.number(detail + 1)}/${tr.number(extras.length)}`}</span>}
            </span>
            {detail !== null ? (
              <>
                <button type="button" className="world-button" onClick={() => tell(line, detail > 0 ? detail - 1 : null)}>{tr('Back')}</button>
                {hasMoreDetails ? (
                  <>
                    <button type="button" className="world-button" onClick={() => tell(line + 1, null)}>{tr('Move on')}</button>
                    <button key={stepKey} type="button" className="world-button primary" autoFocus onClick={() => tell(line, detail + 1)}>{tr('Next')}</button>
                  </>
                ) : (
                  <button key={stepKey} type="button" className="world-button primary" autoFocus onClick={() => tell(line + 1, null)}>{tr('Move on')}</button>
                )}
              </>
            ) : (
              <>
                {line > 0 && <button type="button" className="world-button" onClick={() => tell(line - 1, null)}>{tr('Back')}</button>}
                {extras.length > 0 && <button type="button" className="world-button" onClick={() => tell(line, 0)}>{tr('Learn more')}</button>}
                <button key={stepKey} type="button" className="world-button primary" autoFocus onClick={() => tell(line + 1, null)}>{tr('Continue')}</button>
              </>
            )}
          </div>)}
    </div>}
  </section>
}
