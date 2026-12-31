import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ToolbarIcon } from '../../../components/controls/ToolbarIcon'
import { ErrorNotice } from '../../../components/feedback/ErrorNotice'
import { Resizable } from '../../../components/layout/Resizable'
import { useI18n } from '../../../components/localization/i18n'
import type { VoiceMode } from '../../../components/media/VoicePanel'
import { useStoredChoice } from '../../../components/persistence/useStoredChoice'
import { HelpSwitches } from '../../../components/reading/HelpSwitches'
import { LookingUpContext, type LookingUp } from '../../../components/reading/looking-up'
import { ReadingScopeContext } from '../../../components/reading/ReadingContext'
import { openOverlay } from '../../../domain/input/back'
import { seedFrom } from '../../../domain/world/noise'
import { phrasesFor } from '../../../domain/world/phrasebook'
import { darkness, sunHeight } from '../../../domain/world/sun'
import type { VillageView, WorldCatalog, WorldSnapshot } from '../../../generated/contracts'
import { useReducedMotion } from '../../../platform/appearance/motion'
import { playRewardSound } from '../../../platform/audio/reward-sounds'
import { playEffect } from '../../../platform/audio/world/world-sound'
import { errorMessage } from '../../../platform/diagnostics/error-details'
import { languageFor } from '../../../platform/ipc/tauri'
import { useSettingsStore } from '../../../state/settings/settings'
import { Coins } from '../Counters'
import { usePresence } from '../going'
import { flyCoins } from '../gym/flying-coins'
import { GymRecorder } from '../gym/GymRecorder'
import { useTakes } from '../gym/useTakes'
import { useChallenge } from '../lines/Difficulty'
import { HeardInstead } from '../lines/HeardInstead'
import { LineRow } from '../lines/Line'
import type { Known } from '../lines/useAbout'
import { Glyph } from '../PixelArt'
import { SoundButton } from '../SoundButton'
import { Bubble, canRead } from './Bubble'
import { CafeDoor, useServing } from './CafeDoor'
import { CafeResult } from './CafeResult'
import { goodLine } from './goods'
import { Shelf } from './Shelf'
import { createCafeStage, type CafeStage, type Spot } from './stage'
import { HOLDS, useCafe } from './useCafe'
import { useLines } from './useLines'

const MODES = ['auto', 'tap', 'hold'] as const
const WORDS = ['shown', 'hidden'] as const
const nothing = () => {}

/** Behind the counter of the café. Guests say what they would like, and whoever serves them has to have understood it. */
export function CafeScreen({ village, catalog, snapshot, active, now, onClose }: {
  village: VillageView
  catalog: WorldCatalog
  snapshot: WorldSnapshot
  active: boolean
  now: Date
  onClose: () => void
}) {
  const tr = useI18n()
  const still = useReducedMotion()
  const screen = useRef<HTMLElement>(null), canvas = useRef<HTMLCanvasElement>(null), purse = useRef<HTMLSpanElement>(null)
  const stage = useRef<CafeStage | null>(null)
  const [chosen, onMode] = useStoredChoice<VoiceMode>('skellyspeak_gym_microphone', MODES)
  const [reads, onReads] = useStoredChoice<typeof WORDS[number]>('skellyspeak_cafe_words', WORDS)
  const mode = chosen ?? 'auto', words = reads === 'shown'
  const present = usePresence(active), takes = useTakes(mode, present)
  const settings = useSettingsStore(state => state.settings)
  const language = languageFor(village.languageId, village.varietyId)
  if (!language) throw new Error(`${village.name} speaks a language this app no longer has.`)
  const scope = useMemo(() => ({ language: village.languageId, variety: village.varietyId, explanation: settings?.native_language ?? 'english', explanationVariety: settings?.native_variety ?? null }), [village.languageId, village.varietyId, settings?.native_language, settings?.native_variety])
  const thanks = useMemo(() => phrasesFor(catalog.phrasebook, village.languageId, village.varietyId)?.phrase('thank-you') ?? null, [catalog.phrasebook, village.languageId, village.varietyId])

  /** What has been earned here and is not in the purse yet. */
  const [flown, setFlown] = useState(0), booked = useRef(false)
  const paid = useCallback((coins: number, seat: number) => {
    const [host, to, from] = [screen.current, purse.current, stage.current?.purse(seat)]
    const landed = () => { if (!booked.current) setFlown(sum => sum + coins); if (to) playRewardSound({ kind: 'xp', xp: coins }, to) }
    if (!host || !to || !from || still) landed(); else flyCoins(host, from, to.getBoundingClientRect(), coins, landed)
  }, [still])
  const [step, onStep] = useChallenge('cafe', village.languageId)
  const cafe = useCafe({ village, active, present, stage, takes, words, step, onPaid: paid })
  const { phase, shift, scene, tray, result, saying, trouble, hand, again, put, back, reads: onLook } = cafe
  // Once the shift has paid it is in the purse, and nothing is counted twice.
  const over = result !== null
  booked.current = over
  useEffect(() => { if (over) { setFlown(0); if (result?.served && screen.current) playRewardSound({ kind: 'milestone' }, screen.current) } }, [over]) // eslint-disable-line react-hooks/exhaustive-deps

  const [spots, setSpots] = useState<readonly Spot[]>([])
  const atOnce = useRef(1)
  atOnce.current = phase === 'open' ? shift?.atOnce ?? 1 : 1
  const night = darkness(sunHeight(village.globeLat, village.globeLon, now)) > 0.6
  const plan = useRef({ look: village.look, seed: seedFrom(village.id) % 1000, night, goods: [] })
  useLayoutEffect(() => {
    if (!canvas.current) return
    const made = createCafeStage(canvas.current, plan.current, { still, atOnce: () => atOnce.current, onSpots: setSpots })
    stage.current = made
    const watch = new ResizeObserver(() => made.resize())
    watch.observe(canvas.current)
    return () => { watch.disconnect(); made.dispose(); stage.current = null }
  }, [still])
  // There is another picture for one guest than for three.
  useEffect(() => stage.current?.resize(), [shift?.atOnce, phase])
  useEffect(() => { stage.current?.setActive(active) }, [active, still])
  const speaks = saying !== null && takes.mic.recording
  useEffect(() => stage.current?.speak(speaks), [speaks])

  const { leave } = cafe
  const out = useRef(() => {})
  out.current = () => { leave(); playEffect({ kind: 'door' }); onClose() }
  useEffect(() => openOverlay(() => out.current()), [])
  useEffect(() => { screen.current?.focus({ preventScroll: true }) }, [])

  const during = phase === 'open' && shift !== null
  const waiting = scene.standing.filter(({ mood }) => mood !== 'glad'), first = waiting[0]
  // The keys of a till: a number for everything on the shelf, one to take it back, and one to hand it over.
  const key = useRef<(event: KeyboardEvent) => boolean>(() => false)
  key.current = event => {
    if (!during || saying) return false
    const nth = /^Digit([1-9])$/.exec(event.code)?.[1]
    if (nth && shift.menu[Number(nth) - 1]) { put(shift.menu[Number(nth) - 1].id); return true }
    if (event.code === 'Backspace') { back(); return true }
    if (event.code === 'Space' && first) { again(first.guest.nth); return true }
    if (event.code === 'Enter') { void hand(); return true }
    return false
  }
  useEffect(() => {
    if (!active) return
    const press = (event: KeyboardEvent) => {
      const on = event.target as Element | null
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey || on?.closest?.('input, textarea, select, dialog')) return
      if (on?.closest?.('button, [role="button"]') && ['Space', 'Enter'].includes(event.code)) return
      if (key.current(event)) event.preventDefault()
    }
    window.addEventListener('keydown', press)
    return () => window.removeEventListener('keydown', press)
  }, [active])

  const said = saying && scene.standing.find(({ guest }) => guest.nth === saying.nth)?.guest
  const canSay = during && shift.seconds === null && first?.guest.itemId != null

  const { varietyId } = village, busy = (shift?.atOnce ?? 1) > 1
  /** Guests can be read by whoever wants to, and by everybody if they cannot be heard. */
  const written = words || cafe.mute !== null
  /** An order is said from memory, unless it is there to read. */
  const order: Known | null = said && (words || saying.heard) ? { text: said.back, varietyId } : null
  const inSight: Known[] = phase === 'over' ? [
    ...cafe.ordered.map(({ guest }): Known => ({ text: guest.text, varietyId })),
    ...(result?.newly ?? []).map(good => goodLine(good, varietyId)),
  ] : !during ? (cafe.view?.menu ?? []).map(good => goodLine(good, varietyId)) : [
    ...(words ? shift.menu.map(good => goodLine(good, varietyId)) : []),
    ...waiting.filter(one => canRead(one, written, busy, scene.speaking === one.guest.nth)).map(({ guest }): Known => ({ text: guest.text, varietyId })),
    ...(order ? [order] : []),
  ]
  const { unread, ...lines } = useLines({ village, language, scope, active, inSight }), { shown } = lines.help
  const lookingUp = useMemo((): LookingUp => ({ word: nothing, translation: nothing, allWords: nothing, units: nothing, reads: onLook }), [onLook])
  const mute = unread != null && <ErrorNotice as="p" error={unread}>{errorMessage(unread)}</ErrorNotice>
  // Whoever serves for the first time is told what comes next, until somebody has got what they wanted.
  const steps = useServing(), beginner = during && cafe.view?.shifts === 0 && scene.served === 0 && first !== undefined && !saying
  const next = tray.length > 0 ? 2 : scene.speaking !== null || !first?.told ? 0 : 1
  return <section ref={screen} className="gym cafe" role="dialog" aria-modal="true" aria-label={tr('Café')} tabIndex={-1} data-phase={phase}>
    <header className="gym-head one-row">
      <button type="button" className="world-button icon" aria-label={tr('Leave the counter')} onClick={() => out.current()}><Glyph name="cross" /></button>
      <h1 className="world-heading">{tr('Café')}</h1>
      {during && (scene.left !== null && shift.seconds !== null
        ? <Clock left={scene.left} all={shift.seconds} served={scene.served} />
        : <Served done={scene.served} all={shift.guests.length} />)}
      <span className="gym-gap" />
      <SoundButton />
      <span ref={purse} className="world-chip"><span className="sr-only">{tr('Coins')}</span><Coins amount={snapshot.coinBalance + flown} /></span>
    </header>
    <ReadingScopeContext value={scope}><LookingUpContext value={lookingUp}>
    <div className="gym-room">
      <canvas ref={canvas} className="pixel-art gym-stage" aria-hidden="true" />
      {during && spots.map(({ nth, x, y }) => {
        const standing = scene.standing.find(({ guest }) => guest.nth === nth)
        return standing && <Bubble key={nth} standing={standing} x={x} y={y} lines={lines} speaking={scene.speaking === nth} busy={busy}
          words={written} thanks={thanks} canHand={tray.length > 0} onAgain={() => again(nth)} onHand={() => void hand(nth)} />
      })}
      {beginner && <p className="gym-notice how-to-next world-chip" role="status"><b>{tr.number(next + 1)}</b>{steps[next].text}</p>}
      {phase === 'door' && !trouble && <CafeDoor view={cafe.view} policy={catalog.behavioralShaping.cafe} challenge={{ value: step, onChange: onStep }} lines={lines} trouble={mute} onBegin={rush => void cafe.begin(rush)} />}
      {phase === 'over' && result && <CafeResult result={result} ordered={cafe.ordered} lines={lines} trouble={mute} onAgain={rush => void cafe.begin(rush)} onLeave={() => out.current()} />}
      {(phase === 'getting' || phase === 'paying') && !trouble && <p className="gym-notice world-chip" role="status">{phase === 'getting' ? tr('Opening…') : tr('Counting…')}</p>}
      {trouble && <div className="gym-board"><div className="world-frame"><ErrorNotice error={trouble.error} dismissible={false} onRetry={trouble.retry}>{errorMessage(trouble.error)}</ErrorNotice></div></div>}
    </div>
    {during && <Resizable id="cafe" label={tr('Resize panel')} min={150} className="gym-panel cafe-panel world-frame">
      {cafe.mute !== null ? <ErrorNotice as="p" error={cafe.mute}>{errorMessage(cafe.mute)}</ErrorNotice> : mute}
      <div className="cafe-hands">
      <Shelf menu={shift.menu} tray={tray} words={words} full={tray.length >= HOLDS} away={said !== null && said !== undefined} lines={lines} onPut={put} />
      {said && <div className="cafe-says">
        <div className="cafe-back" role="status">
          {order ? <LineRow line={order} about={lines.about(order)} shown={shown} language={language} voice={lines.voice(order)} /> : <b>{tr('Say what they want')}</b>}
          {saying.heard && <small>{saying.heard.understood ? tr('Understood') : <HeardInstead text={saying.heard.transcript} language={language} varietyId={varietyId} />}</small>}
        </div>
        {takes.mic.failure !== null && <ErrorNotice as="p" error={takes.mic.failure} onRetry={takes.press}>{errorMessage(takes.mic.failure)}</ErrorNotice>}
        <GymRecorder takes={takes} mode={mode} onMode={onMode} turn={saying.heard === null} onGoOn={() => saying.heard?.understood ? cafe.quiet() : void cafe.sayBack(said)} />
      </div>}
      </div>
      <div className="cafe-keys one-row">
        <button type="button" className="world-button" aria-pressed={words} onClick={() => onReads(words ? 'hidden' : 'shown')}><Glyph name="book" /><span>{tr('Words')}</span></button>
        {/* Without anything to read there is nothing that these would be for. */}
        {written && <HelpSwitches {...lines.help} />}
        {canSay && <button type="button" className="world-button cafe-back-key" aria-pressed={saying !== null} disabled={!first.told && saying === null} title={tr('Say the order back, for a tip')} onClick={() => saying ? cafe.quiet() : void cafe.sayBack(first.guest)}><ToolbarIcon name="mic" size={18} /><span>{tr('Say it back')}</span></button>}
        <span className="gym-gap" />
        <button type="button" className="world-button icon" disabled={tray.length === 0} aria-label={tr('Take one back')} title={tr('Take one back')} onClick={back}><ToolbarIcon name="back" size={18} /></button>
        <button type="button" className="world-button primary" disabled={tray.length === 0 || waiting.length === 0} onClick={() => void hand()}>{tr('Serve')}</button>
      </div>
    </Resizable>}
    </LookingUpContext></ReadingScopeContext>
  </section>
}

/** Every guest of the shift, and how many of them have what they wanted. */
function Served({ done, all }: { done: number; all: number }) {
  const tr = useI18n()
  return <span className="gym-lifted" role="img" aria-label={tr('{done} of {all} guests', { done, all })}>
    {Array.from({ length: all }, (_, nth) => <i key={nth} data-lamps={nth < done ? 3 : undefined} data-now={nth === done ? '' : undefined} />)}
  </span>
}

function Clock({ left, all, served }: { left: number; all: number; served: number }) {
  const tr = useI18n()
  return <span className="cafe-clock" role="timer" aria-label={tr('{seconds} seconds left', { seconds: Math.ceil(left) })}>
    <span className="cafe-time"><i style={{ inlineSize: `${left / all * 100}%` }} /></span>
    <b>{tr.number(Math.ceil(left))}</b>
    <span className="cafe-count" aria-label={tr('{count} served', { count: served })}><Glyph name="heart" />{tr.number(served)}</span>
  </span>
}
