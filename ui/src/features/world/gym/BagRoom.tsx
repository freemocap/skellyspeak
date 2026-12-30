import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ErrorNotice } from '../../../components/feedback/ErrorNotice'
import { Resizable } from '../../../components/layout/Resizable'
import { useI18n } from '../../../components/localization/i18n'
import { useClipPreview } from '../../../components/media/useClipPreview'
import type { GymBoutView, GymPick } from '../../../generated/contracts'
import { microphoneLevel } from '../../../platform/audio/microphone-level'
import { speakSelection } from '../../../platform/audio/reading-speech'
import { playRewardSound } from '../../../platform/audio/reward-sounds'
import { playEffect } from '../../../platform/audio/world/world-sound'
import { errorMessage } from '../../../platform/diagnostics/error-details'
import { noteFault } from '../../../platform/diagnostics/faults'
import { enterDrillVisit } from '../../../platform/ipc/drill'
import { landGymCombo, throwGymCombo } from '../../../platform/ipc/gym'
import { gloveOf } from '../art/boxing'
import { glyph } from '../art/glyphs'
import { left, under, wait } from '../going'
import { PixelArt } from '../PixelArt'
import { bout, shadow, type Bagged, type Tools } from './bout'
import { peopleOf } from './BarRoom'
import { BoutResult } from './BoutResult'
import { BagChoices, KindChoice, PUNCHES, SixPicks } from './Corner'
import { DuringChoices, SpeedChoice } from './GymChoices'
import { GymFrame, usePurse, useStage } from './GymFrame'
import { GymHall } from './GymHall'
import { GymRecorder } from './GymRecorder'
import { Match } from './Match'
import { inOneGo } from './pictures'
import { createRingStage, type Punch } from './ring'
import type { Room } from './room'
import { bandOf, Score } from './Score'
import { TakeReport } from './TakeReport'
import { boutSession, useBout, usePicks } from './useBout'
import { useDuet } from './useDuet'
import { useLoaded } from './useLoaded'
import { LOOK_MS, useLook } from './useLook'
import { useMeanings } from './useMeanings'
import { useSay } from './useSay'
import type { Sounded } from './useSounds'
import { useTakes } from './useTakes'
import { joined } from './wav'

const SIX = 6
const NONE = () => false
/** Where nobody can call the numbers out, each of them stands there for so long. */
const SILENT_MS = 480

/** At the bag. Six lines are on the six punches. Numbers are called out, and whoever boxes says what is on them, in that order. */
export function BagRoom({ room }: { room: Room }) {
  const tr = useI18n()
  const { village, snapshot, active, language, scope, choices, view, onView, sounds, loudness, onLeave, host } = room
  const { explanation, explanationVariety } = scope
  const people = useRef(peopleOf(snapshot, village.languageId))
  const { canvas, stage } = useStage(useCallback((paper: HTMLCanvasElement, still: boolean) => createRingStage(paper, 'bag', people.current, { still, loud: microphoneLevel }), []), active)
  const takes = useTakes(choices.mode), look = useLook(choices.onward === 'itself')
  const { mic } = takes
  const play = useBout({ village, station: 'bag', kind: choices.kind, onView, explanation, explanationVariety })
  const { phase, bout: open, result, trouble, insist } = play
  const { purse, flown, pay } = usePurse(host, () => stage.current?.bag(), result !== null)
  const deck = usePicks({ village, kind: choices.kind, many: SIX, explanation, explanationVariety })
  const picks = useMemo(() => deck.picks ? deck.picked.map(pick => deck.picks![pick]) : [], [deck.picks, deck.picked])
  const meaning = useMeanings(picks, { language: village.languageId, explanation, explanationVariety })
  const [scene, setScene] = useState<Bagged | null>(null)
  const [scores, setScores] = useState<readonly (number | null)[]>([])
  const [fault, setFault] = useState<unknown>(null)
  const { say, speaking, voice } = useSay({ sounds, loudness, onError: setFault, onSpeak: on => stage.current?.listen(on) })
  const warm = useRef<AbortController | null>(null)
  const latest = useRef({ choices, loudness, takes, look, pay, active })
  latest.current = { choices, loudness, takes, look, pay, active }
  useEffect(() => { if (result) { stage.current?.cheer(result.record ? 'record' : result.score >= 90 ? 'gold' : result.score >= 70 ? 'silver' : result.score >= 40 ? 'bronze' : 'none'); if (result.score >= 40 && host.current) playRewardSound({ kind: 'milestone' }, host.current) } }, [result, stage, host])

  const box = useCallback(async (started: GymBoutView, signal: AbortSignal) => {
    const { items, numbers, calls, sessionId, id } = started
    setScores([]); setFault(null); setScene(null)
    for (const line of items) sounds.targetOf(line).catch(() => {})
    const tools: Tools = {
      show: setScene,
      say: (item, on) => say(items[item], on),
      call: async (order, next, on) => {
        const own = under(on)
        voice.current = own
        stage.current?.listen(true)
        try {
          const { rate, volume } = latest.current.loudness
          await speakSelection({ language: village.languageId, variety: village.varietyId, explanation, explanationVariety, text: order.map(item => numbers[item]).join(', '), aid: 'speech' }, own.signal, () => next(1), rate, volume,
            { onTime: (seconds, length) => { if (length > 0) next(Math.min(order.length, Math.floor(seconds / length * order.length) + 1)) } })
        } catch (error) {
          on.throwIfAborted()
          // Whoever is in a hurry has seen the numbers already.
          if (!left(error)) { noteFault('Gym voice', error); for (let nth = 1; nth <= order.length; nth += 1) { next(nth); await wait(SILENT_MS, on) } }
        } finally { own.abort(); stage.current?.listen(false) }
        next(order.length)
      },
      prepare: (order, on) => insist(() => throwGymCombo(boutSession(), { boutId: id, order: [...order] }), on),
      take: async (combo, on) => {
        await insist(() => enterDrillVisit(sessionId, combo.itemId), on)
        return await latest.current.takes.take(combo.itemId, Number(latest.current.choices.pause) * 1000, on)
      },
      land: (combo, take) => insist(() => landGymCombo(boutSession(), { boutId: id, nth: combo.nth, recordingId: take.recordingId, seconds: null }), signal),
      punch: async (item, power) => { await stage.current?.punch((item + 1) as Punch, power); playEffect(power < 0.05 ? { kind: 'whiff' } : { kind: 'punch', power }) },
      look: on => latest.current.look.look(on), pay: coins => latest.current.pay(coins), done: (_, score) => setScores(all => [...all, score]), wait,
    }
    if (latest.current.choices.first === 'heard') {
      const enough = under(signal)
      warm.current = enough
      await shadow(items.length, tools, enough.signal).catch((error: unknown) => { if (!left(error)) throw error })
      warm.current = null
      signal.throwIfAborted()
    }
    playEffect({ kind: 'bell' })
    await wait(700, signal)
    await bout(calls, tools, signal)
    playEffect({ kind: 'bell' })
    setScene(null)
  }, [explanation, explanationVariety, insist, say, sounds, stage, village.languageId, village.varietyId, voice])
  useEffect(() => { if (!active) { latest.current.takes.close(); voice.current?.abort() } }, [active])

  const learner = scene?.turn === 'learner', looks = scene?.turn === 'look', { combo, take: said } = scene ?? { combo: null, take: null }
  const order = scene?.order ?? []
  useEffect(() => stage.current?.speak(Boolean(learner && mic.recording)), [learner, mic.recording, stage])
  /** The voices of a combination, as if somebody had said it in one go. */
  const target = useLoaded<Sounded>(open && combo ? combo.itemId : null, async () => {
    const all = await Promise.all(order.map(item => sounds.targetOf(open!.items[item])))
    return { audio: { audioBase64: joined(all.map(({ audio }) => audio.audioBase64)), alignment: null }, seen: inOneGo(all.map(({ seen }) => seen)) }
  })
  const take = useLoaded(combo && said && scene?.landed ? `${combo.itemId}/${said.recordingId}` : null, () => sounds.takeOf(combo!.itemId, said!.recordingId))
  const clip = useClipPreview(combo?.itemId ?? null, mic.listeningStatus)
  const quiet = !mic.recording && !mic.starting && !mic.transcribing && active
  const duet = useDuet({ target: target.value?.audio ?? null, take: take.value?.audio ?? null, ...loudness, enabled: quiet, onError: setFault })
  const [report, setReport] = useState(false)
  useEffect(() => { setReport(false); setFault(null) }, [said?.recordingId])
  const { stay } = look
  useEffect(() => { if (duet.playing || report) stay() }, [duet.playing, report, stay])
  /** Lines that somebody has looked up in this combination. That costs nothing. */
  const [opened, setOpened] = useState<ReadonlySet<number>>(() => new Set())
  useEffect(() => setOpened(new Set()), [scene?.nth])

  const goOn = useCallback(() => { if (warm.current) { warm.current.abort(); voice.current?.abort() } else if (looks) look.choose('on'); else voice.current?.abort() }, [look, looks])
  const { onSpace } = room
  useEffect(() => onSpace(() => { if (learner && choices.mode !== 'hold') takes.press(); else if (!learner) goOn() }), [onSpace, learner, choices.mode, takes, goOn])
  const out = () => { play.leave(); onLeave() }
  useEffect(() => room.onOut(out))

  const during = phase === 'fighting' && open !== null && scene !== null
  const outcomes = scene?.hits.flatMap(({ words }) => words) ?? []
  const names = { target: tr('Voice'), take: tr('You') }
  const task = !during ? null : scene.nth === null ? tr('One line for each punch') : scene.turn === 'calls' ? tr('Listen to the numbers') : learner ? tr('Say those lines, in order') : null

  return <GymFrame title={tr('Punching bag')} snapshot={snapshot} flown={flown} purse={purse} canvas={canvas} trouble={trouble} onLeave={out} task={task}
    notice={phase === 'getting' ? tr('Getting your lines…') : phase === 'paying' ? tr('Counting…') : null}
    progress={during ? <Progress scores={scores} all={open.calls.length} /> : undefined}
    board={phase === 'door' ? <GymHall {...room.hall} title={tr('Six lines, six punches')} played={view && view.bouts} ready={picks.length > 1} beginning={tr('Start')} onBegin={() => void play.begin(picks, box)}
      steps={[{ art: gloveOf(1), text: tr('Each number is a line') }, { art: glyph('voice'), text: tr('Hear the numbers') }, { art: gloveOf(3), text: tr('Say those lines, in order') }]}>
        <div className="gym-choices"><KindChoice choices={choices} /></div>
        <SixPicks deck={deck} language={language} meaning={meaning} onSay={(line: GymPick) => { const own = new AbortController(); voice.current?.abort(); voice.current = own; speakSelection({ language: village.languageId, variety: line.varietyId, explanation, explanationVariety, text: line.text, aid: 'speech', ...(line.who ? { voice: line.who.voice } : {}) }, own.signal, () => {}, loudness.rate, loudness.volume).catch((error: unknown) => { if (!left(error)) setFault(error) }) }} />
        <BagChoices choices={choices} languageId={village.languageId} />
        {fault != null && <ErrorNotice as="p" error={fault}>{errorMessage(fault)}</ErrorNotice>}
      </GymHall>
      : phase === 'over' && result && open ? <BoutResult result={result} items={open.items} language={language} speaking={speaking} onSay={line => void say(line)} onAgain={() => void play.begin(picks, box)} onHall={play.toHall} />
      : during && scene.nth !== null ? <Called scene={scene} /> : undefined}>
    {during && <Resizable id="gym-ring" label={tr('Resize panel')} min={260} className="gym-panel ring-panel world-frame">
      <div className="ring-lines">
        <ol className="ring-cards" data-turn={scene.turn}>{open.items.map((line, item) => {
          const called = scene.turn !== 'calls' ? order.includes(item) : order.slice(0, scene.called).includes(item), hit = scene.hits.find(entry => entry.item === item)
          const hidden = choices.face === 'numbers' && scene.nth !== null && !looks && !opened.has(item)
          return <li key={line.itemId}><button type="button" className="ring-card" data-called={called ? '' : undefined} data-speaking={speaking === line.itemId ? '' : undefined} data-band={hit ? bandOf(hit.score) : undefined} disabled={!quiet && !hidden}
            aria-label={hidden ? tr('Show line {number}', { number: item + 1 }) : undefined} title={tr(PUNCHES[item])} onClick={() => hidden ? setOpened(known => new Set([...known, item])) : void say(line)}>
            <b>{tr.number(item + 1)}</b><PixelArt art={gloveOf((item + 1) as Punch)} />
            <span lang={language.languageTag} dir={language.direction} data-covered={hidden ? '' : undefined}>{line.text}</span>
          </button></li>
        })}</ol>
        {scene.landed && <Score score={scene.turn === 'look' ? scene.landed.score : Math.round(scene.hits.reduce((sum, { score }) => sum + score, 0) / Math.max(1, order.length))} best={null} onOpen={looks && take.value ? () => setReport(true) : undefined} />}
      </div>
      {combo && <Match line={combo} target={target.value?.seen ?? null} targetNote={<p role="status">{target.waiting ? tr('Loading…') : target.failure ? errorMessage(target.failure) : ''}</p>} take={take.value?.seen ?? null} recordingId={said?.recordingId} clip={clip.preview} outcomes={outcomes}
        covered={choices.face === 'numbers' && !looks ? () => true : NONE} direction={language.direction} duet={duet} enabled={quiet && speaking === null} measures names={names}
        hint={<p>{scene.unheard !== null ? scene.unheard.trim() ? <>{tr('Heard:')} <q lang={language.languageTag} dir={language.direction}>{scene.unheard}</q></> : tr('Not heard. Say it again.') : learner ? tr('Your voice comes here') : ''}</p>} />}
      {fault != null && <ErrorNotice as="p" error={fault}>{errorMessage(fault)}</ErrorNotice>}
      {learner && mic.failure !== null && <ErrorNotice as="p" error={mic.failure} onRetry={takes.press}>{errorMessage(mic.failure)}</ErrorNotice>}
      <GymRecorder takes={takes} mode={choices.mode} onMode={choices.onMode} turn={learner} settings={<DuringChoices choices={choices} languageId={village.languageId} />} onGoOn={goOn} keys={<>
        <SpeedChoice languageId={village.languageId} />
        {learner && <button type="button" className="world-button" onClick={takes.skip}>{tr('Skip')}</button>}
        {looks && <button type="button" className="world-button" onClick={() => look.choose('again')}>{tr('Say it again')}</button>}
        {!learner && <button type="button" className="world-button primary gym-next" disabled={scene.turn === 'lands'} data-soon={look.soon ? '' : undefined} style={look.soon ? { animationDuration: `${LOOK_MS}ms` } : undefined} onClick={goOn}>{tr(looks ? 'Next' : 'Go on')}</button>}
      </>} />
      {report && take.value && said && combo && <TakeReport itemId={combo.itemId} recordingId={said.recordingId} take={take.value.seen} target={target.value?.seen ?? null} rtl={language.direction === 'rtl'} onClose={() => setReport(false)} />}
    </Resizable>}
  </GymFrame>
}

/** The numbers that are called out, large, and how hard each of them has landed. */
function Called({ scene: { order, called, hits, turn } }: { scene: Bagged }) {
  const tr = useI18n()
  return <ol className="ring-call" aria-label={tr('Combination')} data-turn={turn}>{order.map((item, nth) => {
    const hit = hits[nth]
    return <li key={nth} data-called={nth < called ? '' : undefined} data-band={hit ? bandOf(hit.score) : undefined}><PixelArt art={gloveOf((item + 1) as Punch)} /><strong>{tr.number(item + 1)}</strong><small>{hit ? tr.number(hit.score / 100, { style: 'percent' }) : ' '}</small></li>
  })}</ol>
}

/** Every combination of the bout as a small lamp, as bright as it landed. */
function Progress({ scores, all }: { scores: readonly (number | null)[]; all: number }) {
  const tr = useI18n()
  return <span className="gym-lifted" role="img" aria-label={tr('{done} of {all} combinations', { done: scores.length, all })}>
    {Array.from({ length: all }, (_, nth) => { const score = scores[nth]; return <i key={nth} data-band={score == null ? undefined : bandOf(score)} data-left-out={score === null ? '' : undefined} data-now={nth === scores.length ? '' : undefined} /> })}
  </span>
}
