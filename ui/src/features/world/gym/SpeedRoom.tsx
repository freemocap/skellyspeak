import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ErrorNotice } from '../../../components/feedback/ErrorNotice'
import { Resizable } from '../../../components/layout/Resizable'
import { useI18n } from '../../../components/localization/i18n'
import type { GymBoutView, GymKind, GymPick } from '../../../generated/contracts'
import { microphoneLevel } from '../../../platform/audio/microphone-level'
import { playRewardSound } from '../../../platform/audio/reward-sounds'
import { playEffect } from '../../../platform/audio/world/world-sound'
import { errorMessage } from '../../../platform/diagnostics/error-details'
import { enterDrillVisit } from '../../../platform/ipc/drill'
import { landGymCombo, throwGymCombo } from '../../../platform/ipc/gym'
import { gloveOf } from '../art/boxing'
import { glyph } from '../art/glyphs'
import { wait } from '../going'
import { peopleOf } from './BarRoom'
import { BoutResult } from './BoutResult'
import { TIMES, type Time } from './choices'
import { KindChoice } from './Corner'
import { createEar, type Ear } from './ear'
import { Choice } from './GymChoices'
import { GymFrame, usePurse, useStage } from './GymFrame'
import { GymHall } from './GymHall'
import { GymRecorder } from './GymRecorder'
import { Match } from './Match'
import { createRingStage } from './ring'
import type { Room } from './room'
import type { Take } from './round'
import { bandOf } from './Score'
import { run, type Fast, type Tools } from './speed'
import { boutSession, useBout, usePicks } from './useBout'
import { useDuet } from './useDuet'
import { useLoaded } from './useLoaded'
import { useMeanings } from './useMeanings'
import { useSay } from './useSay'
import { useTakes } from './useTakes'

const NONE = () => false
/** Nothing is asked for that goes by so quickly. What came with the language says what it means. */
const NOBODY: readonly GymPick[] = []
/** After so long a pause something is over, in seconds. Between the words of a sentence there may be a little more of it. */
const PAUSES: Record<GymKind, number> = { words: 0.22, phrases: 0.38, sentences: 0.6 }
/** How often it is looked whether somebody has said something. */
const LOOK_MS = 25
/** Whoever is in the middle of it when the time is up gets so much more to finish. After that it is taken for noise. */
const GRACE_MS = 2500

/** At the speed bag. Words come one at a time, and the next one is there as soon as the one before has been said. */
export function SpeedRoom({ room }: { room: Room }) {
  const tr = useI18n()
  const { village, snapshot, active, language, scope, choices, policy, view, onView, sounds, loudness, onLeave, host } = room
  const { explanation, explanationVariety } = scope
  const people = useRef(peopleOf(snapshot, village.languageId))
  const { canvas, stage } = useStage(useCallback((paper: HTMLCanvasElement, still: boolean) => createRingStage(paper, 'speed_bag', people.current, { still, loud: microphoneLevel }), []), active)
  const takes = useTakes('tap')
  const play = useBout({ village, station: 'speed_bag', kind: choices.kind, onView, explanation, explanationVariety })
  const { phase, bout: open, result, trouble, insist } = play
  const { purse, flown, pay } = usePurse(host, () => stage.current?.bag(), result !== null)
  const deck = usePicks({ village, kind: choices.kind, many: choices.words, explanation, explanationVariety })
  const picks = useMemo(() => deck.picks ? deck.picked.map(pick => deck.picks![pick]) : [], [deck.picks, deck.picked])
  const meaning = useMeanings(NOBODY, { language: village.languageId, explanation, explanationVariety })
  const [scene, setScene] = useState<Fast | null>(null)
  /** What became of each word of the run, as far as it is known. */
  const [came, setCame] = useState<Readonly<Record<number, number>>>({})
  const [fault, setFault] = useState<unknown>(null)
  const { say, speaking } = useSay({ sounds, loudness, onError: setFault })
  const ear = useRef<{ ear: Ear; seen: number } | null>(null), taking = useRef<Promise<Take | null> | null>(null)
  /** Somebody would rather have the next one. */
  const pressed = useRef(false)
  const latest = useRef({ choices, takes, pay })
  latest.current = { choices, takes, pay }
  useEffect(() => { if (result) { stage.current?.cheer(result.record ? 'record' : result.score >= 90 ? 'gold' : result.score >= 70 ? 'silver' : result.score >= 40 ? 'bronze' : 'none'); if (result.score >= 40 && host.current) playRewardSound({ kind: 'milestone' }, host.current) } }, [result, stage, host])

  const box = useCallback(async (started: GymBoutView, signal: AbortSignal) => {
    const { items, sessionId, id } = started
    setCame({}); setFault(null); setScene(null)
    let nth = 0
    const tools: Tools = {
      show: next => { setScene(next); if (next.landed) setCame(all => ({ ...all, ...Object.fromEntries(next.hits.map(({ score }, at) => [next.items[at], score])) })) },
      prepare: (places, on) => insist(() => throwGymCombo(boutSession(), { boutId: id, order: [...places] }), on),
      open: async (combo, on) => {
        await insist(() => enterDrillVisit(sessionId, combo.itemId), on)
        ear.current = { ear: createEar(PAUSES[latest.current.choices.kind]), seen: 0 }
        taking.current = latest.current.takes.take(combo.itemId, 1000, on)
        taking.current.catch(() => {})
        // The microphone belongs to the card a moment later.
        while (latest.current.takes.itemId !== combo.itemId) await wait(LOOK_MS, on)
        await insist(async () => {
          latest.current.takes.press()
          await wait(LOOK_MS, on)
          while (!latest.current.takes.mic.recording) { const { failure } = latest.current.takes.mic; if (failure !== null) throw failure; await wait(LOOK_MS, on) }
        }, on)
        stage.current?.speak(true)
      },
      said: async on => {
        const { time } = latest.current.choices, until = time === 'none' ? Infinity : performance.now() + Number(time) * 1000
        pressed.current = false
        for (;;) {
          await wait(LOOK_MS, on)
          const { mic: now } = latest.current.takes, listens = ear.current!, spectrum = now.spectrum.get()
          if (spectrum) { const count = listens.ear.hear(spectrum.data); if (count > listens.seen) { listens.seen = count; return true } }
          if (pressed.current) return listens.ear.speaking
          if (!now.recording) return false
          const late = performance.now() - until
          if (late > (listens.ear.speaking ? GRACE_MS : 0)) return listens.ear.speaking
        }
      },
      close: async on => {
        stage.current?.speak(false)
        const { takes: now } = latest.current
        if (!now.mic.recording) return null
        now.press()
        await wait(LOOK_MS, on)
        const failed = (async () => { for (;;) { await wait(100, on); const { failure, recording, transcribing } = latest.current.takes.mic; if (failure !== null && !recording && !transcribing) { setFault(failure); return null } } })()
        return await Promise.race([taking.current!, failed])
      },
      land: (combo, take, seconds) => insist(() => landGymCombo(boutSession(), { boutId: id, nth: combo.nth, recordingId: take.recordingId, seconds }), signal),
      tap: power => { stage.current?.tap(power); playEffect(power === 1 ? { kind: 'clank', nth: nth++ % 8 } : { kind: 'rattle' }) },
      tick: () => playEffect({ kind: 'lamp' }), pay: coins => latest.current.pay(coins), now: () => performance.now(), wait,
    }
    await run(items.map(({ text }) => text), tools, signal)
    setScene(null)
  }, [insist, stage])
  useEffect(() => { if (!active) latest.current.takes.close() }, [active])

  const learner = scene?.turn === 'learner', { combo, take: said } = scene ?? { combo: null, take: null }
  const take = useLoaded(combo && said && scene?.landed ? `${combo.itemId}/${said.recordingId}` : null, () => sounds.takeOf(combo!.itemId, said!.recordingId))
  const duet = useDuet({ target: null, take: take.value?.audio ?? null, ...loudness, enabled: false, onError: setFault })
  const next = useCallback(() => { pressed.current = true }, [])
  const { onSpace } = room
  useEffect(() => onSpace(next), [onSpace, next])
  const out = () => { play.leave(); onLeave() }
  useEffect(() => room.onOut(out))

  const during = phase === 'fighting' && open !== null && scene !== null
  const now = during && learner ? open.items[scene.items[scene.at]] : null
  /** What is still to come stays hidden. Whoever reads it says two of them in one go, and it would lag behind them from there on. */
  const ahead = (at: number) => during && (learner ? at >= scene.at : scene.turn === 'ready')
  const labels = new Map(picks.map(({ text, label }) => [text, label]))
  return <GymFrame title={tr('Speed bag')} snapshot={snapshot} flown={flown} purse={purse} canvas={canvas} trouble={trouble} onLeave={out}
    notice={phase === 'getting' ? tr('Getting your lines…') : phase === 'paying' ? tr('Counting…') : null}
    progress={during ? <span className="gym-count">{tr.number(Math.min(open.items.length, scene.items[0] + scene.at + (learner ? 1 : 0)))}/{tr.number(open.items.length)}</span> : undefined}
    board={phase === 'door' ? <GymHall {...room.hall} title={tr('Say each word at once')} played={view && view.bouts} ready={picks.length > 3} beginning={tr('Start')} onBegin={() => void play.begin(picks, box)}
      steps={[{ art: glyph('list'), text: tr('A word comes up') }, { art: glyph('said'), text: tr('Say it at once') }, { art: gloveOf(2), text: tr('The next one comes') }]}>
        <div className="gym-choices">
          <KindChoice choices={choices} />
          <Choice label={tr('How many')} value={String(choices.words)} onChange={choices.onWords} options={policy.speed_bag.words_to_choose.map(count => [String(count), tr.number(count)] as const)} />
          <Choice<Time> label={tr('Time for each')} value={choices.time} onChange={choices.onTime} options={TIMES.map(time => [time, time === 'none' ? tr('No limit') : tr.number(Number(time), { style: 'unit', unit: 'second', unitDisplay: 'narrow' })] as const)} />
        </div>
        {deck.trouble ? <ErrorNotice error={deck.trouble.error} dismissible={false} onRetry={async () => deck.trouble!.retry()}>{errorMessage(deck.trouble.error)}</ErrorNotice>
          : <p className="gym-words-ahead" lang={language.languageTag} dir={language.direction}>{picks.map(({ text }: GymPick) => text).join(' · ')}</p>}
        {deck.picks && deck.picks.length > picks.length && <button type="button" className="world-link" onClick={deck.deal}>{tr('Others')}</button>}
      </GymHall>
      : phase === 'over' && result && open ? <BoutResult result={result} items={open.items} language={language} speaking={speaking} onSay={line => void say(line)} onAgain={() => void play.begin(picks, box)} onHall={play.toHall} />
      : during && scene.count !== null ? <strong key={scene.count} className="speed-count" role="status">{tr.number(scene.count)}</strong> : undefined}>
    {during && <Resizable id="gym-speed" label={tr('Resize panel')} min={220} className="gym-panel ring-panel world-frame">
      <div className="speed-now" dir={language.direction} aria-live="assertive">
        {now ? <><strong key={scene.items[scene.at]} lang={language.languageTag} dir={language.direction}>{now.text}</strong><small dir="auto">{meaning({ text: now.text, label: labels.get(now.text) ?? null })}</small></>
          : <small role="status">{tr(scene.turn === 'ready' ? 'Say each word at once' : 'Counting…')}</small>}
      </div>
      <ol className="speed-words" dir={language.direction}>{scene.items.map((item, at) => { const score = came[item]; return <li key={item} data-band={score === undefined ? undefined : bandOf(score)} data-ahead={ahead(at) ? '' : undefined} lang={language.languageTag} dir={language.direction}>{open.items[item].text}</li> })}</ol>
      {combo && scene.landed && <Match alone line={combo} target={null} targetNote={null} take={take.value?.seen ?? null} recordingId={said?.recordingId} clip={null} outcomes={scene.hits.flatMap(({ words }) => words)} covered={NONE} direction={language.direction} duet={duet} enabled={false} names={{ target: '', take: tr('You') }} hint={<p role="status">{tr('Loading…')}</p>} />}
      {fault != null && <ErrorNotice as="p" error={fault}>{errorMessage(fault)}</ErrorNotice>}
      <GymRecorder takes={takes} mode="tap" onMode={() => {}} turn={false} onGoOn={next} />
    </Resizable>}
  </GymFrame>
}
