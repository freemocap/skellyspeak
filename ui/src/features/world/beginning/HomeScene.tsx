import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useI18n } from '../../../components/localization/i18n'
import { translatedName } from '../../../domain/localization'
import { sunHeight } from '../../../domain/world/sun'
import type { VillageView, WorldCatalog } from '../../../generated/contracts'
import { useReducedMotion } from '../../../platform/appearance/motion'
import { unlockRewardAudio } from '../../../platform/audio/reward-sounds'
import { playEffect } from '../../../platform/audio/world/world-sound'
import { languageFor } from '../../../platform/ipc/tauri'
import { NOTHING_COVERED, type Covered } from '../covered'
import { Glyph } from '../PixelArt'
import { calledIn } from '../residents'
import { Room } from '../Room'
import { ScenePanel } from '../ScenePanel'
import { SoundButton } from '../SoundButton'
import { createTownEngine, type Target, type TownEngine } from '../town/engine'
import { Grounds } from '../town/Grounds'
import { DIRECTIONS } from '../town/keys'
import { ROAD } from '../town/scenery'
import { drawVillage, sceneryPlan } from '../town/studio'

/** What the neighbor at the thorns says, one thing at a time, and what the learner does about it. */
const BEATS = [
  { says: 'There you are! The road is gone. Brambles, all around us, since last night.', does: 'Continue' },
  { says: 'Dew is supposed to make them let go. Here, try it!', does: 'Pour the dew' },
  { says: 'Nothing. They only let go where somebody is understood in a language that is not their own, and here we all speak the same one.', does: 'Continue' },
  { says: 'But look at you! You are all bones: the brambles find nothing to hold on to. You can walk right through.', does: 'Continue' },
  { says: 'Go and find people whose language is new to you. Every time one of them understands you, the brambles will let go.', does: 'Walk into the brambles' },
] as const
const DROPS = 3
/** How far off everybody else spends the day, in tiles. */
const ALONE = 8
/** How long it takes to be sure that nothing happens. */
const NOTHING_MS = 900

const pause = (ms: number) => new Promise<void>(done => setTimeout(done, ms))

/** The village the learner comes from. Everybody understands them here, so nothing can be done about
 * the thorns from the inside: the way to walk, to talk and to pour is learned, and why to go out. */
export function HomeScene({ catalog, village, now, onReady, onFailed, onLeave, onSkip }: {
  catalog: WorldCatalog
  village: VillageView
  now: Date
  onReady: () => void
  onFailed: (error: unknown) => void
  /** The learner has walked out through the thorns. */
  onLeave: () => void
  onSkip: () => void
}) {
  const tr = useI18n()
  const still = useReducedMotion()
  const scene = useRef<HTMLElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const layer = useRef<HTMLDivElement>(null)
  const [engine, setEngine] = useState<TownEngine | null>(null)
  const [drawn, setDrawn] = useState(false)
  const [beat, setBeat] = useState(0)
  const [open, setOpen] = useState(false)
  const [walked, setWalked] = useState(false)
  const [away, setAway] = useState(false)
  const [busy, setBusy] = useState(false)
  const [greeting, setGreeting] = useState<string | null>(null)
  const neighbor = village.npcs.find(npc => npc.role === 'neighbor')!
  const name = calledIn(village.languageId, neighbor, tr.locale)
  const language = languageFor(village.languageId, village.varietyId)
  const host = useMemo((): Target => ({ kind: 'villager', id: neighbor.id }), [neighbor.id])
  const latest = useRef({ onReady, onFailed })
  latest.current = { onReady, onFailed }

  useLayoutEffect(() => {
    if (!canvas.current || !layer.current) return
    let gone = false
    const made = createTownEngine({ canvas: canvas.current, layer: layer.current, events: {
      near() {}, greeting: setGreeting, water() {}, away: setAway,
      reached: target => { if (target.id === neighbor.id) setOpen(true) },
      walking: () => setWalked(true),
      step: () => playEffect({ kind: 'step', on: 'grass' }),
    } })
    const watch = new ResizeObserver(() => made.resize())
    watch.observe(canvas.current)
    setEngine(made)
    void drawVillage({ ...sceneryPlan(village, catalog, now), hemmed: true }).then(scenery => {
      if (gone) return
      // The neighbor waits where the road goes under the thorns, and nobody crowds in on the two of them.
      const { plots } = scenery.map
      const { stop } = plots.find(plot => plot.slotId === ROAD)!
      const others = village.npcs.filter(npc => { const { door } = plots.find(plot => plot.slotId === npc.slotId)!; return npc.id !== neighbor.id && Math.hypot(door.x - stop.x, door.y - stop.y) > ALONE })
      made.enter(scenery, [{ id: neighbor.id, slotId: ROAD, look: neighbor.look, stays: true }, ...others.map(({ id, slotId, look }) => ({ id, slotId, look }))], 'square')
      made.setActive(true)
      setDrawn(true)
      latest.current.onReady()
    }).catch((error: unknown) => { if (!gone) latest.current.onFailed(error) })
    return () => { gone = true; watch.disconnect(); made.dispose() }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => engine?.setStill(still), [engine, still])
  useEffect(() => engine?.setSun(sunHeight(village.globeLat, village.globeLon, now)), [engine, village, now])
  const [covered, setCovered] = useState<Covered>(NOTHING_COVERED)
  useEffect(() => { engine?.attend(open ? host : null, open ? covered : NOTHING_COVERED) }, [engine, open, covered, host])
  const close = useCallback(() => setOpen(false), [])
  const approach = useCallback(() => { unlockRewardAudio(); engine?.approach(host) }, [engine, host])

  useEffect(() => {
    if (!engine || open) return
    const press = (event: KeyboardEvent) => {
      const at = event.target as HTMLElement
      if (event.ctrlKey || event.metaKey || event.altKey || (at !== document.body && !scene.current?.contains(at))) return
      const direction = DIRECTIONS[event.key.length === 1 ? event.key.toLowerCase() : event.key]
      if (direction) { event.preventDefault(); engine.press(direction, event.type === 'keydown') }
    }
    window.addEventListener('keydown', press)
    window.addEventListener('keyup', press)
    return () => { window.removeEventListener('keydown', press); window.removeEventListener('keyup', press) }
  }, [engine, open])

  async function act() {
    if (!engine || busy) return
    if (beat === BEATS.length - 1) {
      setBusy(true)
      setOpen(false)
      engine.leave(onLeave)
    } else {
      if (BEATS[beat].does === 'Pour the dew') {
        setBusy(true)
        for (let drop = 0; drop < DROPS; drop += 1) await new Promise<void>(landed => engine.pour(ROAD, 'hero', () => { playEffect({ kind: 'drip' }); landed() }))
        await pause(still ? 0 : NOTHING_MS)
        setBusy(false)
      }
      setBeat(beat + 1)
    }
  }
  const { says, does } = BEATS[beat]
  const waiting = drawn && !open && !busy
  return <section ref={scene} className="world-scene town" aria-label={translatedName(tr.locale, village.name)}>
    <Grounds canvas={canvas} engine={engine} onPress={(x, y) => { if (busy) return; setOpen(false); engine?.walkTo(x, y) }}>
      <div className="town-labels"><div ref={layer} className="town-layer">
        {engine && drawn && village.npcs.map(npc => <div key={npc.id} className="town-pin person" ref={element => { engine.pin({ kind: 'villager', id: npc.id }, element) }}>
          {npc === neighbor && <button type="button" tabIndex={-1} aria-hidden="true" onClick={approach} />}
          {npc === neighbor && waiting && beat === 0 ? <span className="speech">{tr('Over here! Look at this!')}</span>
            : greeting === npc.id && waiting && language && <span className="speech"><span lang={language.languageTag} dir={language.direction}>{language.greeting.text}</span></span>}
        </div>)}
      </div></div>
    </Grounds>
    <header className="town-hud">
      <div className="world-chip town-plate"><strong>{translatedName(tr.locale, village.name)}</strong><span className="town-time">{tr('Your home village')}</span></div>
      <SoundButton />
      <button type="button" className="world-button home-skip" onClick={onSkip}>{tr('Skip')}</button>
    </header>
    {waiting && <button type="button" className="world-button town-goal" data-ready="" onClick={approach}><Glyph name="call" />{beat === 0 ? tr('See what {name} has found', { name }) : tr('Talk to {name}', { name })}</button>}
    {waiting && away && <button type="button" className="world-button town-back" onClick={() => engine?.lookBack()}><Glyph name="home" />{tr('Back to where you are')}</button>}
    {waiting && !walked && !away && <div className="town-prompt"><p className="scene-caption"><span className="by-pointer">{tr('Press where you want to walk, or use the arrow keys.')}</span><span className="by-touch">{tr('Tap where you want to walk.')}</span></p></div>}
    {open && <ScenePanel label={name} shape="talk" stays onClose={close} onCover={setCovered} picture={<Room catalog={catalog} village={village} npc={neighbor} now={now} speaking={!busy} />}>
      <div className="dialogue">
        <header className="dialogue-who"><h2 className="world-heading">{name}</h2></header>
        <p key={beat} className="home-says" role="status">{tr(says)}</p>
        <div className="dialogue-choices"><button key={beat} type="button" className="world-button primary" disabled={busy} autoFocus onClick={() => void act()}>{tr(does)}</button></div>
      </div>
    </ScenePanel>}
  </section>
}
