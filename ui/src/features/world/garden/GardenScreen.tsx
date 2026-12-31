import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import { ErrorNotice } from '../../../components/feedback/ErrorNotice'
import { useI18n } from '../../../components/localization/i18n'
import { useStoredChoice } from '../../../components/persistence/useStoredChoice'
import { voiceSpeed } from '../../../domain/language/voice-speed'
import { LookingUpContext, type LookingUp } from '../../../components/reading/looking-up'
import { openOverlay } from '../../../domain/input/back'
import type { GardenGame, GardenPlantView, GardenResultView, GardenRoundView, GardenView, VillageView, WorldCatalog, WorldSnapshot } from '../../../generated/contracts'
import { microphoneLevel } from '../../../platform/audio/microphone-level'
import { playRewardSound } from '../../../platform/audio/reward-sounds'
import { hearDry, playEffect } from '../../../platform/audio/world/world-sound'
import { errorMessage } from '../../../platform/diagnostics/error-details'
import { noteFault, reportFault } from '../../../platform/diagnostics/faults'
import { finishGardenRound, getGarden, leaveOutGardenPlant, pickGardenFlower, startGardenRound } from '../../../platform/ipc/garden'
import { languageFor } from '../../../platform/ipc/tauri'
import { useLineHelpStore, useShownHelp } from '../../../state/settings/line-help'
import { useSettingsStore } from '../../../state/settings/settings'
import { useWorldStore } from '../../../state/world/world'
import { ended, gone, useInsist, usePresence } from '../going'
import { useChoices } from '../gym/choices'
import { GymFrame, usePurse, useStage } from '../gym/GymFrame'
import { useLook } from '../gym/useLook'
import { useSay } from '../lines/useSay'
import { useSounds } from '../lines/useSounds'
import { useTakes } from '../gym/useTakes'
import { useChallenge } from '../lines/Difficulty'
import { useAbout } from '../lines/useAbout'
import { Glyph } from '../PixelArt'
import { worldSession } from '../session'
import { BugSign } from './BugSign'
import { GAMES, GardenHall } from './GardenHall'
import { GardenResult } from './GardenResult'
import { CallPanel, ShoutPanel } from './NightPanel'
import { noise, sceneAfterNight } from './mornings'
import { pictureOfThing } from './pictures'
import { PlantCard } from './PlantCard'
import { createGardenStage, type Shown } from './stage'
import { useNight } from './useNight'
import { useWater } from './useWater'
import { lineOf, WaterPanel } from './WaterPanel'

/** What somebody sees of the garden: by day before a round, the night itself, now and then a small scene the morning after, or what
 * came of it. */
type Phase = 'door' | 'getting' | 'night' | 'water' | 'paying' | 'scene' | 'over'
const shownOf = ({ id, step }: GardenPlantView): Shown => ({ seed: id, step })
const NOBODY: readonly GardenPlantView[] = []
const nothing = () => {}
/** Whatever grew somewhere stays there while somebody looks at it, whatever becomes of it. */
function inPlace(before: GardenView | null, next: GardenView): GardenView {
  const at = new Map(before?.plants.map(({ id }, nth) => [id, nth])), place = ({ id }: GardenPlantView) => at.get(id) ?? at.size
  return { ...next, plants: [...next.plants].sort((one, other) => place(one) - place(other)) }
}

/** In the garden. Words that people have said on the way here grow in it, and beetles come for them at night. */
export function GardenScreen({ village, catalog, snapshot, active, onClose }: {
  village: VillageView
  catalog: WorldCatalog
  snapshot: WorldSnapshot
  active: boolean
  onClose: () => void
}) {
  const tr = useI18n()
  const screen = useRef<HTMLElement>(null)
  const settings = useSettingsStore(state => state.settings), policy = catalog.behavioralShaping.garden
  const language = languageFor(village.languageId, village.varietyId)
  if (!language) throw new Error(`${village.name} speaks a language this app no longer has.`)
  const letters = language.romanization !== null, shown = useShownHelp({ meanings: true, sounds: letters }), onShow = useLineHelpStore(state => state.show), help = { shown, onShow, letters }
  const explanation = settings?.native_language ?? 'english', explanationVariety = settings?.native_variety ?? null
  const scope = useMemo(() => ({ language: village.languageId, variety: village.varietyId, explanation, explanationVariety }), [village.languageId, village.varietyId, explanation, explanationVariety])
  const sounds = useSounds({ village, explanation, explanationVariety }), choices = useChoices(catalog.behavioralShaping.gym)
  const loudness = { rate: voiceSpeed(settings, village.languageId), volume: (settings?.master_volume ?? 100) * (settings?.voice_volume ?? 100) / 10000 }

  const [game, onGame] = useStoredChoice<GardenGame>('skellyspeak_garden_game', GAMES), chosen = game ?? 'slingshot'
  const [challenge, onChallenge] = useChallenge(`garden-${chosen}`, village.languageId)
  const { trouble, setTrouble, insist } = useInsist('Garden')
  const [view, setView] = useState<GardenView | null>(null)
  const [phase, setPhase] = useState<Phase>('door')
  const [round, setRound] = useState<GardenRoundView | null>(null)
  const [result, setResult] = useState<GardenResultView | null>(null)
  /** The plant that somebody looks at, and where in the picture they have pressed. */
  const [looked, setLooked] = useState<{ id: number; x: number; y: number } | null>(null)
  /** The plants that beetles have eaten from in the last night. */
  const [eaten, setEaten] = useState<readonly number[]>([])
  const [fault, setFault] = useState<unknown>(null)
  const [busy, setBusy] = useState(false)

  const ticks = useRef<(seconds: number) => void>(() => {})
  const { canvas, stage } = useStage(useCallback((paper: HTMLCanvasElement, still: boolean) => createGardenStage(paper, { still, loud: microphoneLevel, onTick: seconds => ticks.current(seconds) }), []), active)
  const { purse, flown, pay } = usePurse(screen, () => stage.current?.spot('him'), result !== null)
  const present = usePresence(active), voice = useSay({ sounds, present, loudness, onError: setFault }), { stop: hush, say: speak } = voice
  const takes = useTakes(choices.mode, present), look = useLook(choices.onward === 'itself', present)
  const night = useNight({ stage, present, insist, say: useCallback((plant: GardenPlantView) => speak({ ...plant, itemId: undefined }), [speak]), onHurt: setFault })
  const water = useWater({ stage, present, takes, look, insist, say: useCallback((plant: GardenPlantView, signal: AbortSignal) => speak(lineOf(plant), signal), [speak]), onPaid: pay })
  const { tick, pause } = night
  ticks.current = active ? tick : () => {}

  const find = useCallback(() => { setTrouble(null); getGarden(village.id).then(setView, (error: unknown) => { noteFault('Garden', error); setTrouble({ error, retry: find }) }) }, [village.id, setTrouble])
  useEffect(find, [find])
  // By day everything that grows here is there to see.
  const beds = phase === 'door' || phase === 'over' ? view?.plants : undefined
  useEffect(() => { if (beds) stage.current?.day(beds.map(shownOf)) }, [beds, stage])

  const run = useRef<AbortController | null>(null), open = useRef<{ id: string } | null>(null)
  useEffect(() => () => run.current?.abort(gone()), [])
  const begin = useCallback(async (what: GardenGame) => {
    run.current?.abort(gone())
    const own = new AbortController(), { signal } = own
    run.current = own; open.current = null
    hush(); setPhase('getting'); setResult(null); setLooked(null); setFault(null); setTrouble(null)
    const silence = hearDry()
    try {
      const started = await insist(() => startGardenRound(worldSession(), { villageId: village.id, game: what, challenge, explanation, explanationVariety }), signal)
      signal.throwIfAborted()
      open.current = started
      setRound(started)
      // The first ones to come are the first ones that are wanted.
      if (what !== 'megaphone') for (const plant of started.plants) sounds.readAloud(plant.text, plant.varietyId, plant.who?.voice).catch(() => {})
      let came = { freed: 0, chain: 0, eaten: [] as number[] }
      /** Where the core has ended it already, what was known by then counts. */
      const byThen = (error: unknown) => { if (signal.aborted || !ended(error)) throw error; return what === 'watering' ? came : night.came() }
      if (what === 'watering') { setPhase('water'); came = await water.play(started, signal).catch(byThen) } else {
        const rows = stage.current?.rows() ?? 4, grown = [...started.plants].sort((one, other) => other.step - one.step)
        setPhase('night')
        came = await night.play(started, what, started.challenge / 100, Array.from({ length: rows }, (_, row) => { const plant = grown[row % grown.length]; return { plant: plant.id, shown: shownOf(plant) } }), signal).catch(byThen)
      }
      signal.throwIfAborted()
      setPhase('paying')
      const done = await insist(() => useWorldStore.getState().elsewhere(id => finishGardenRound(id, { roundId: started.id, ...came })), signal)
      signal.throwIfAborted()
      open.current = null
      const scene = what === 'watering' ? null : sceneAfterNight()
      if (scene !== null) { setPhase('scene'); await stage.current?.interlude(scene, noise); signal.throwIfAborted() }
      setResult(done); setEaten(came.eaten); setView(done.garden); setPhase('over')
      if (done.score >= 40 && screen.current) playRewardSound({ kind: 'milestone' }, screen.current)
    } catch (error) {
      if (signal.aborted) return
      reportFault('Garden', error)
      setTrouble({ error, retry: () => void begin(what) })
    } finally { silence() }
  }, [challenge, explanation, explanationVariety, hush, insist, night, setTrouble, sounds, stage, village.id, water])

  /** Ends whatever is going on. What was known by then has grown. */
  const leave = () => {
    const going = open.current?.id, so = phase === 'night' ? night.came() : { freed: 0, chain: 0, eaten: [] }
    run.current?.abort(gone()); hush()
    if (going) useWorldStore.getState().elsewhere(id => finishGardenRound(id, { roundId: going, ...so })).catch((error: unknown) => reportFault('Garden', error))
  }
  const toHall = () => { hush(); setPhase('door'); setResult(null); setRound(null) }
  const out = useRef(() => {})
  out.current = () => { leave(); playEffect({ kind: 'door' }); onClose() }
  useEffect(() => openOverlay(() => out.current()), [])
  useEffect(() => { screen.current?.focus({ preventScroll: true }) }, [])
  // Nothing goes on where nobody looks.
  useEffect(() => { if (active) return; if (phase === 'night') pause(true); hush() }, [active, phase, pause, hush])

  const key = useRef<(event: KeyboardEvent) => boolean>(() => false)
  key.current = event => {
    if (event.code === 'KeyP' && phase === 'night') { pause(!night.paused); return true }
    if (event.code !== 'Space') return false
    if (phase === 'scene') { stage.current?.skip(); return true }
    if (phase === 'night') { if (night.paused) pause(false); else if (round?.game === 'slingshot') night.again(); return true }
    if (phase === 'water') { if (water.pot?.turn === 'learner') { if (choices.mode !== 'hold') takes.press() } else { hush(); look.choose('on') } return true }
    return false
  }
  useEffect(() => {
    if (!active) return
    const press = (event: KeyboardEvent) => { if (!event.repeat && !(event.target as Element | null)?.closest?.('button, input, textarea, select, dialog, [role="button"], [role="slider"]') && key.current(event)) event.preventDefault() }
    window.addEventListener('keydown', press)
    return () => window.removeEventListener('keydown', press)
  }, [active])

  const plants = phase === 'door' ? view?.plants.filter(({ id }) => id === looked?.id) ?? NOBODY : round?.plants ?? NOBODY
  const about = useAbout(useMemo(() => plants.map(plant => ({ ...plant, meaning: plant.gloss })), [plants]), scope, { meanings: true, sounds: letters && shown.sounds })
  const meaningOf = (plant: GardenPlantView) => about.of({ ...plant, meaning: plant.gloss }).meaning ?? '…'
  const plant = phase === 'door' ? plants[0] : undefined
  const change = (work: () => Promise<GardenView>) => { setBusy(true); work().then(next => { setView(known => inPlace(known, next)) }, (error: unknown) => { noteFault('Garden', error); setFault(error) }).finally(() => setBusy(false)) }
  /** A press into the picture: on a plant by day, on the pot that is to be next, or on a beetle by night. */
  const press = (event: PointerEvent<HTMLElement>) => {
    if (phase === 'door') {
      const nth = stage.current?.plantAt(event.clientX, event.clientY), pressed = nth == null ? undefined : view?.plants[nth], { left, top } = event.currentTarget.getBoundingClientRect()
      setLooked(pressed ? { id: pressed.id, x: event.clientX - left, y: event.clientY - top } : null)
      // It says what it is called.
      if (pressed) void speak({ ...pressed, itemId: undefined }); else hush()
      return
    }
    if (phase === 'water') { const nth = stage.current?.plantAt(event.clientX, event.clientY); if (nth != null && water.turnTo(nth)) hush(); return }
    if (phase !== 'night') return
    const hit = stage.current?.hit(event.clientX, event.clientY)
    if (hit) pressed(hit.bug, hit.word)
  }
  const pressed = (bug: number, word: number) => { if (night.paused) return; if (round?.game === 'slingshot') night.shoot(bug, word); else night.help(word) }

  const { view: seen } = night, during = phase === 'night' && round !== null, called = seen.called
  useEffect(() => { stage.current?.aim(called?.bug ?? null) }, [called?.bug, stage]) // eslint-disable-line react-hooks/exhaustive-deps
  const { hold } = night, lookingUp = useMemo((): LookingUp => ({ word: nothing, translation: nothing, allWords: nothing, units: nothing, reads: hold }), [hold])
  const room = { village, active, language, help, choices, sounds, loudness }
  return <section ref={screen} className="gym garden" role="dialog" aria-modal="true" aria-label={tr('Garden')} tabIndex={-1} data-phase={phase} data-game={round?.game} data-reloads={during && seen.reloads ? '' : undefined}>
    <LookingUpContext value={during ? lookingUp : null}><GymFrame title={tr('Garden')} leaves={tr('Leave the garden')} snapshot={snapshot} flown={flown} purse={purse} canvas={canvas} trouble={trouble} onLeave={() => out.current()}
      notice={phase === 'getting' ? tr('It is getting dark…') : phase === 'paying' ? tr('The sun is up…') : null}
      progress={during ? <><NightBar part={seen.part} king={seen.king} dawn={seen.dawn} /><span className="garden-freed" title={tr('Freed')}><Glyph name="butterfly" />{tr.number(seen.freed)}</span>
        <button type="button" className="world-button icon" aria-pressed={night.paused} aria-label={tr('Pause')} title={tr('Pause')} onClick={() => pause(!night.paused)}><Glyph name={night.paused ? 'onward' : 'pause'} /></button></>
        : phase === 'water' && round ? <><span className="gym-count">{tr.number(Math.min(water.all, water.scores.length + 1))}/{tr.number(water.all)}</span><span className="garden-freed" title={tr('Butterflies')}><Glyph name="butterfly" />{tr.number(water.guests)}</span></> : undefined}
      board={<>
        {(phase === 'door' || phase === 'night' || phase === 'water') && <div className="garden-ground" onPointerDown={press}>{plant && looked && <i key={plant.id} className="garden-mark" style={{ left: looked.x, top: looked.y }} />}</div>}
        {during && seen.carried.map(carried => { const one = round.plants[carried.word]; return <BugSign key={`${carried.bug}-${carried.word}`} carried={carried} plant={one} meaning={meaningOf(one)} about={about.of({ ...one, meaning: one.gloss })} art={pictureOfThing(one.thing, catalog)} named={night.named.has(carried.word) && round.game === 'megaphone'} sounds={letters && shown.sounds} given={called?.helped === true && called.word === carried.word} stage={stage} language={language} onPress={() => pressed(carried.bug, carried.word)} /> })}
        {during && seen.chain > 1 && <output key={seen.chain} className="garden-row">{tr('{count} in a row', { count: seen.chain })}</output>}
        {phase === 'scene' && <div className="garden-scene" onPointerDown={() => stage.current?.skip()}><button type="button" className="world-button" onClick={() => stage.current?.skip()}>{tr('Skip')}</button></div>}
        {night.paused && during && <div className="garden-paused">{night.waits && round.game === 'megaphone' && <p className="world-chip" role="status">{tr('No sound: check mute, or move closer')}</p>}<button type="button" className="world-button primary" onClick={() => pause(false)} autoFocus>{tr('Go on')}</button></div>}
        {phase === 'door' && <GardenHall view={view} game={chosen} onGame={onGame} challenge={{ value: challenge, onChange: onChallenge }} follows={view?.follows[chosen] ?? null} onBegin={() => void begin(chosen)}>
          {plant && <PlantCard plant={plant} about={about.of({ ...plant, meaning: plant.gloss })} shown={shown} language={language} voice={voice.of({ ...plant, itemId: undefined })} coins={policy.coins.flower} busy={busy} onClose={() => { hush(); setLooked(null) }} onAskAgain={() => about.ask({ ...plant, meaning: plant.gloss })}
            onPick={() => { const at = view!.plants.indexOf(plant); void stage.current?.pluck(at); change(async () => (await useWorldStore.getState().elsewhere(id => pickGardenFlower(id, { villageId: village.id, plant: plant.id }))).garden) }}
            onThrowOut={() => { setLooked(null); change(() => leaveOutGardenPlant(worldSession(), { villageId: village.id, plant: plant.id })) }} />}
        </GardenHall>}
        {phase === 'over' && result && round && <GardenResult result={result} eaten={eaten} round={round} about={about.of} language={language} help={help} voice={one => voice.of({ ...one, itemId: undefined })} onAgain={() => void begin(round.game)} onHall={toHall} />}
        {fault != null && <div className="gym-trouble world-frame"><ErrorNotice error={fault}>{errorMessage(fault)}</ErrorNotice></div>}
      </>}>
      {during && round.game === 'slingshot' && <CallPanel round={round} night={night} about={about.of} language={language} help={help} speaking={voice.speaking !== null} languageId={village.languageId} />}
      {during && round.game === 'megaphone' && <ShoutPanel round={round} night={night} about={about.of} language={language} help={help} />}
      {phase === 'water' && <WaterPanel water={water} room={room} present={present} takes={takes} look={look} voice={voice} about={about} />}
    </GymFrame></LookingUpContext>
  </section>
}

/** How far the night has gone: the moon goes its way, the king waits at the end of it, and then the sun comes up. */
function NightBar({ part, king, dawn }: { part: number; king: boolean; dawn: boolean }) {
  const tr = useI18n()
  return <span className="garden-night" role="img" aria-label={dawn ? tr('It is day') : king ? tr('The king is here') : tr('{percent} of the night', { percent: tr.number(part, { style: 'percent' }) })} data-king={king ? '' : undefined}>
    <span style={{ inlineSize: `${part * 100}%` }} /><i style={{ insetInlineStart: `${part * 100}%` }}><Glyph name={dawn ? 'sun' : 'moon'} /></i>
  </span>
}
