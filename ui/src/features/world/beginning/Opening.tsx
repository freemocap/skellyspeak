import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useI18n } from '../../../components/localization/i18n'
import { UI_LOCALE_METADATA } from '../../../domain/localization'
import { useReducedMotion } from '../../../platform/appearance/motion'
import { unlockRewardAudio } from '../../../platform/audio/reward-sounds'
import { playEffect } from '../../../platform/audio/world/world-sound'
import { toCanvas } from '../art/canvas'
import { skelly } from '../art/people'
import { title } from '../art/title'
import { createGlobeEngine, type GlobeEngine } from '../globe/engine'
import { drawPlanet } from '../globe/studio'
import { Glyph, PixelArt } from '../PixelArt'
import { SoundButton } from '../SoundButton'
import { figureSheet } from '../town/folk'

const NAME = title()
/** Where people stopped understanding each other, and so where the brambles come from. */
const BABEL = { lat: 32.5, lon: 44.4 }
/** They came at nightfall there, putting out the lights of one city after another. */
const NIGHTFALL = new Date('2026-10-10T15:30:00Z')
const SPREADING_S = 9
const SOUND_MS = 350
/** What the whole world leaves free: for the learner standing on top of it, and for what is told below. */
const ROOM = { head: 116, foot: 104 }
const STORY = ['One night, people stopped understanding each other.', 'Babel brambles grow wherever that happens. By morning they had the whole world.'] as const

/** The first thing anybody sees: the world as it was, and then how the brambles came over it. */
export function Opening({ busy, onLocale, onReady, onFailed, onDone, onSkip }: {
  busy: boolean
  /** Another language for the app, by the name of its interface. */
  onLocale: (locale: string) => void
  onReady: () => void
  onFailed: (error: unknown) => void
  onDone: () => void
  onSkip: () => void
}) {
  const tr = useI18n()
  const still = useReducedMotion()
  const canvas = useRef<HTMLCanvasElement>(null)
  const [engine, setEngine] = useState<GlobeEngine | null>(null)
  /** Which line is being told; none before the learner has begun. */
  const [line, setLine] = useState<number | null>(null)
  const latest = useRef({ still, onReady, onFailed })
  latest.current = { still, onReady, onFailed }

  useLayoutEffect(() => {
    let gone = false
    let made: GlobeEngine | null = null
    const watch = new ResizeObserver(() => made?.resize())
    drawPlanet().then(({ atlas, planet }) => {
      if (gone || !canvas.current) return
      made = createGlobeEngine({ canvas: canvas.current, atlas, planet, bars: () => ROOM, events: { over() {}, pressed() {} } })
      made.setStill(latest.current.still)
      made.setClock(NIGHTFALL)
      made.setPlaces([])
      made.resize()
      made.remember(BABEL, toCanvas(figureSheet(skelly)))
      made.setActive(true)
      watch.observe(canvas.current)
      setEngine(made)
      latest.current.onReady()
    }).catch((error: unknown) => { if (!gone) latest.current.onFailed(error) })
    return () => { gone = true; watch.disconnect(); made?.dispose() }
  }, [])
  useEffect(() => engine?.setStill(still), [engine, still])

  const begin = () => {
    unlockRewardAudio()
    engine?.overrun(SPREADING_S, () => {})
    // This press is what allows any sound at all, and it takes a moment until there is some.
    if (!still) setTimeout(() => playEffect({ kind: 'brambles', seconds: SPREADING_S }), SOUND_MS)
    setLine(0)
  }
  return <section className="world-scene globe opening" aria-label="SkellySpeak" data-telling={line === null ? undefined : ''}>
    <canvas ref={canvas} className="globe-canvas" aria-hidden="true" />
    <header className="opening-head">
      {line === null
        ? <label className="world-chip opening-locale"><Glyph name="map" /><span className="sr-only">{tr('App language')}</span>
            <select value={tr.locale} disabled={busy} onChange={event => onLocale(event.target.value)}>
              {Object.entries(UI_LOCALE_METADATA).map(([id, { endonym, tag }]) => <option key={id} value={id} lang={tag}>{endonym}</option>)}
            </select></label>
        : <><SoundButton /><button type="button" className="world-button" onClick={onSkip}>{tr('Skip')}</button></>}
    </header>
    <h1 className="opening-title"><span className="sr-only">SkellySpeak</span><PixelArt art={NAME} style={{ width: undefined, height: undefined }} /></h1>
    {line === null
      ? <button type="button" className="world-button primary opening-begin" disabled={!engine || busy} onClick={begin}>{tr('Begin')}</button>
      : <div key={line} className="world-frame opening-story">
          <p role="status">{tr(STORY[line])}</p>
          <button type="button" className="world-button primary" autoFocus onClick={() => { if (line + 1 < STORY.length) setLine(line + 1); else onDone() }}>{tr('Continue')}</button>
        </div>}
  </section>
}
