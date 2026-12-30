import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ErrorNotice } from '../../../components/feedback/ErrorNotice'
import { Resizable } from '../../../components/layout/Resizable'
import { useI18n } from '../../../components/localization/i18n'
import { useClipPreview } from '../../../components/media/useClipPreview'
import { seedFrom } from '../../../domain/world/noise'
import type { GymView, WorldSnapshot } from '../../../generated/contracts'
import { microphoneLevel } from '../../../platform/audio/microphone-level'
import { playRewardSound } from '../../../platform/audio/reward-sounds'
import { errorMessage } from '../../../platform/diagnostics/error-details'
import type { Framed } from '../art/gym'
import { glyph } from '../art/glyphs'
import { stationPicture } from '../art/boxing'
import { Glyph } from '../PixelArt'
import { BarChoices, DuringChoices, SpeedChoice } from './GymChoices'
import { GymFrame, usePurse, useStage } from './GymFrame'
import { GymHall } from './GymHall'
import { GymRecorder } from './GymRecorder'
import { GymResult } from './GymResult'
import { LineCard } from './LineCard'
import { Match } from './Match'
import type { Room } from './room'
import { bandOf, Score, SmallScore } from './Score'
import { createGymStage } from './stage'
import { TakeReport } from './TakeReport'
import { useBar } from './useBar'
import { useDuet } from './useDuet'
import { useLoaded } from './useLoaded'
import { LOOK_MS, useLook } from './useLook'
import { useTakes } from './useTakes'

/** As many people as there is ever room for on the wall. */
const FRAMES = 8

/** Whoever has talked with the learner in this language, those they were with last first. */
export function peopleOf({ villages }: WorldSnapshot, languageId: string): Framed[] {
  const met = villages.filter(village => village.languageId === languageId).flatMap(({ npcs }) => npcs.filter(({ visits }) => visits > 0))
  return met.sort((one, other) => (other.lastVisitedAt ?? '').localeCompare(one.lastVisitedAt ?? '')).slice(0, FRAMES).map(({ look, id }) => ({ look, seed: seedFrom(id) % 1000 }))
}

/** At the bar. Lines that people have said on the way here are lifted: each word that comes across is a plate on it, and Skelly
 * gets it up as far as they do. What was said stands under the voice it was held against, word under word. */
export function BarRoom({ room }: { room: Room }) {
  const tr = useI18n()
  const { village, snapshot, active, language, letters, scope, choices, policy, view, onView, sounds, loudness, onLeave } = room
  const people = useRef(peopleOf(snapshot, village.languageId))
  const { canvas, stage } = useStage(useCallback((paper: HTMLCanvasElement, still: boolean) => createGymStage(paper, people.current, { still, loud: microphoneLevel }), []), active)
  const takes = useTakes(choices.mode), look = useLook(choices.onward === 'itself')
  const { mic } = takes
  const [over, setOver] = useState(false)
  const { purse, flown, pay } = usePurse(room.host, () => stage.current?.lamps(), over)
  const [fault, setFault] = useState<unknown>(null)
  const cursor = useRef<(seconds: number) => void>(() => {})
  const bar = useBar({ village, active, stage, takes, sounds, look, choices, times: policy.lifts_per_line, letters, onPaid: pay, onView, onCursor: useCallback((seconds: number) => cursor.current(seconds), []) })
  const { phase, scene, round, result, trouble, about, goOn, lifted } = bar
  useEffect(() => { setOver(result !== null); if (result) { stage.current?.cheer(result.medal); if (result.medal && room.host.current) playRewardSound({ kind: 'milestone' }, room.host.current) } }, [result, stage, room.host])

  const line = scene?.line ?? null, learner = scene?.turn === 'learner', looks = scene?.turn === 'look'
  /** An earlier take of this line that somebody has gone back to. */
  const [chosen, setChosen] = useState<string | null>(null)
  const said = scene?.take?.recordingId ?? null, seen = chosen ?? said
  useEffect(() => { setChosen(null) }, [said, line?.itemId])
  const target = useLoaded(line?.itemId ?? null, () => sounds.targetOf(line!))
  const take = useLoaded(line && seen && scene?.lift ? `${line.itemId}/${seen}` : null, () => sounds.takeOf(line!.itemId, seen!))
  const clip = useClipPreview(line?.itemId ?? null, mic.listeningStatus)
  const quiet = !mic.recording && !mic.starting && !mic.transcribing && active
  const duet = useDuet({ target: target.value?.audio ?? null, take: take.value?.audio ?? null, ...loudness, enabled: quiet, onError: setFault })
  cursor.current = seconds => duet.at('target', seconds)
  const [report, setReport] = useState(false)
  useEffect(() => { setReport(false); setFault(null) }, [line?.itemId, said])
  const { stay } = look
  // Whoever listens to it again is not done looking.
  useEffect(() => { if (duet.playing || report || chosen) stay() }, [duet.playing, report, chosen, stay])

  const [open, setOpen] = useState<ReadonlySet<number>>(() => new Set())
  const hides = useCallback((word: number) => learner && scene.covered.has(word) && !open.has(word), [learner, scene, open])
  const shown = chosen && line ? lifted.find(entry => entry.recordingId === chosen) : undefined
  const during = phase === 'warmup' || phase === 'lifting'
  // It counts up with the plates.
  const judged = scene?.lift ? Math.round(scene.lift.score * (scene.turn === 'bar' ? scene.outcomes.length / Math.max(1, scene.lift.words.length) : 1)) : null

  // The space bar is the microphone, wherever one is that has no use for it, and else it leads on.
  const { onSpace } = room
  useEffect(() => onSpace(() => { if (learner && choices.mode !== 'hold') takes.press(); else if (!learner) goOn() }), [onSpace, learner, choices.mode, takes, goOn])

  const out = () => { bar.leave(); onLeave() }
  useEffect(() => room.onOut(out))
  const covers = scene?.covered.size ?? 0, all = line?.words.length ?? 0
  const task = phase === 'warmup' ? tr('Listen') : !learner ? null : covers === 0 ? tr('Say it out loud') : covers < all ? tr('Fill the gaps and say it') : tr('Say it from memory')
  const tries = line ? lifted.filter(entry => entry.itemId === line.itemId) : []
  const name = line?.who ? line.who.romanizedName ?? line.who.name : tr('Voice')
  const more = useMemo(() => <DuringChoices choices={choices} languageId={village.languageId} />, [choices, village.languageId])

  return <GymFrame title={phase === 'warmup' ? tr('Warm-up') : phase === 'lifting' && scene?.set != null ? tr('Set {set}', { set: scene.set + 1 }) : tr('Gym')} snapshot={snapshot} flown={flown} purse={purse} canvas={canvas} trouble={trouble} onLeave={out}
    task={during ? task : null} notice={phase === 'getting' ? tr('Getting your lines…') : phase === 'paying' ? tr('Counting…') : null}
    progress={during && round ? <Progress scores={bar.scores} all={round.lines.length * policy.lifts_per_line} row={round.lines.length} /> : undefined}
    board={phase === 'door' ? <GymHall {...room.hall} title={tr('Say lines you have heard')} played={view && view.rounds} ready beginning={tr('Lift {count} lines', { count: choices.lines })} onBegin={() => void bar.begin()} note={<Rests view={view} />}
      steps={[{ art: glyph('voice'), text: tr('Hear the line') }, { art: glyph('said'), text: tr('Say it and compare') }, { art: stationPicture('bar'), scale: 1, text: tr('Then some words are covered') }]}><BarChoices choices={choices} policy={policy} languageId={village.languageId} /></GymHall>
      : phase === 'over' && result && round ? <GymResult result={result} lines={round.lines} lifted={lifted} room={room} onAgain={() => void bar.begin()} onHall={bar.toHall} onThrowOut={thrown => void bar.throwOut(thrown)} /> : undefined}>
    {during && scene && line && <Resizable id="gym-bar" label={tr('Resize panel')} min={260} className="gym-panel world-frame">
      <LineCard scene={shown ? { ...scene, outcomes: shown.words } : scene} about={about[line.itemId]} scope={scope} language={language} letters={letters} speaking={bar.speaking || duet.playing === 'target'} onOpen={setOpen} onThrowOut={() => void bar.throwOut(line)} onAskAgain={() => bar.ask(line)}>
        {judged !== null ? <Score score={shown?.score ?? judged} best={scene.lift!.best} onOpen={looks && take.value ? () => setReport(true) : undefined} /> : null}
        {tries.length > 1 && looks && <span className="gym-tries">{tries.map((entry, nth) => <SmallScore key={entry.recordingId} score={entry.score} label={tr('Attempt {value0}', { value0: nth + 1 })} pressed={(chosen ?? said) === entry.recordingId} onPress={() => setChosen(entry.recordingId === said ? null : entry.recordingId)} />)}</span>}
      </LineCard>
      <Match line={line} target={target.value?.seen ?? null} targetNote={target.failure ? <ErrorNotice as="p" error={target.failure} dismissible={false} onRetry={async () => target.retry()}>{errorMessage(target.failure)}</ErrorNotice> : <p role="status">{tr('Loading…')}</p>}
        take={take.value?.seen ?? null} recordingId={seen ?? undefined} clip={chosen ? null : clip.preview} outcomes={shown?.words ?? scene.outcomes} covered={hides} direction={language.direction} duet={duet} enabled={quiet && !bar.speaking} measures
        names={{ target: name, take: tr('You') }} hint={<p>{learner ? tr('Your voice comes here') : ''}</p>} />
      {[bar.mute, fault, clip.failure, take.failure].filter(error => error != null).slice(0, 1).map((error, nth) => <ErrorNotice as="p" key={nth} error={error}>{errorMessage(error)}</ErrorNotice>)}
      {learner && mic.failure !== null && <ErrorNotice as="p" error={mic.failure} onRetry={takes.press}>{errorMessage(mic.failure)}</ErrorNotice>}
      <GymRecorder takes={takes} mode={choices.mode} onMode={choices.onMode} turn={learner} settings={more} onGoOn={goOn} keys={<>
        {learner && <button type="button" className="world-button" disabled={bar.speaking || mic.transcribing} onClick={() => void bar.hear(line)}><Glyph name="voice" />{tr('Hear it')}</button>}
        <SpeedChoice languageId={village.languageId} />
        {learner && <button type="button" className="world-button" onClick={takes.skip}>{tr('Skip')}</button>}
        {looks && <button type="button" className="world-button" onClick={() => look.choose('again')}>{tr('Say it again')}</button>}
        {!learner && <button type="button" className="world-button primary gym-next" disabled={scene.turn === 'bar'} data-soon={look.soon ? '' : undefined} style={look.soon ? { animationDuration: `${LOOK_MS}ms` } : undefined} onClick={goOn}>{tr(phase === 'warmup' ? 'Go on' : 'Next')}</button>}
      </>} />
      {report && take.value && seen && <TakeReport itemId={line.itemId} recordingId={seen} take={take.value.seen} target={target.value?.seen ?? null} rtl={language.direction === 'rtl'} onClose={() => setReport(false)} />}
    </Resizable>}
  </GymFrame>
}

/** When lines are rested that are not now. */
function Rests({ view }: { view: GymView | null }) {
  const tr = useI18n()
  if (!view || view.restedInDays === null || view.rested + view.fresh > 0) return null
  return view.restedInDays === 1 ? tr('Your lines are rested tomorrow.') : tr('Your lines are rested in {count} days.', { count: view.restedInDays })
}

/** Every lift of the round as a small lamp, as bright as it went. */
function Progress({ scores, all, row }: { scores: readonly (number | null)[]; all: number; row: number }) {
  const tr = useI18n()
  return <span className="gym-lifted" role="img" aria-label={tr('{done} of {all} lifts', { done: scores.length, all })}>
    {Array.from({ length: all }, (_, nth) => { const score = scores[nth]; return <i key={nth} data-band={score == null ? undefined : bandOf(score)} data-left-out={score === null ? '' : undefined} data-now={nth === scores.length ? '' : undefined} data-first={nth > 0 && nth % row === 0 ? '' : undefined} /> })}
  </span>
}
