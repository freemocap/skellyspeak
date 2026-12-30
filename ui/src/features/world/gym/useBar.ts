import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { voiceSpeed } from '../../../domain/language/voice-speed'
import type { GymLineView, GymOutcome, GymResultView, GymRoundView, GymView, VillageView } from '../../../generated/contracts'
import { replaySelectionAudio } from '../../../platform/audio/reading-speech'
import { microphoneHeld } from '../../../platform/audio/speech'
import { playEffect } from '../../../platform/audio/world/world-sound'
import { noteFault, reportFault } from '../../../platform/diagnostics/faults'
import { enterDrillVisit } from '../../../platform/ipc/drill'
import { finishGymRound, leaveOutGymLine, liftGymLine, peekGymLine, startGymRound } from '../../../platform/ipc/gym'
import { useSettingsStore } from '../../../state/settings/settings'
import { useWorldStore } from '../../../state/world/world'
import { ended, gone, left, orGone, under, useInsist, wait, type Presence } from '../going'
import { worldSession } from '../session'
import type { Choices } from './choices'
import { pauseFor } from './load'
import { lifts, type Scene, type Tools } from './round'
import type { GymStage } from './stage'
import type { useLook } from './useLook'
import type { useSounds } from '../lines/useSounds'
import type { useTakes } from './useTakes'

/** What somebody sees at the bar: the way in, the round itself, or what came of it. */
export type Phase = 'door' | 'getting' | 'lifting' | 'paying' | 'over'
/** So long there is to look at a take that went well, and at one that did not, before it goes on by itself. */
const [WELL_MS, NOT_WELL_MS] = [2600, 5200]
const WELL = 80

/** One take that counted. */
export interface Lifted { itemId: string; set: number; score: number; words: readonly GymOutcome[]; recordingId: string }

/** Runs rounds at the bar of a village's gym: gets the lines, has them said and heard, tells the stage what became of them, and
 * ends the round. Leaving at any time ends it as well, and what was lifted by then counts. */
export function useBar({ village, active, present, stage, takes, sounds, look, choices, challenge, times, onPaid, onView, onCursor }: {
  village: VillageView
  active: boolean
  present: Presence
  stage: RefObject<GymStage | null>
  takes: ReturnType<typeof useTakes>
  sounds: ReturnType<typeof useSounds>
  look: ReturnType<typeof useLook>
  choices: Choices
  /** How hard the lines are to be, or null for whatever suits them. */
  challenge: number | null
  /** So often every line is lifted. */
  times: number
  /** A lift has paid so much. */
  onPaid: (coins: number) => void
  onView: (view: GymView) => void
  /** Whoever speaks is so far. */
  onCursor: (seconds: number) => void
}) {
  const settings = useSettingsStore(state => state.settings)
  const [phase, setPhase] = useState<Phase>('door')
  const [round, setRound] = useState<GymRoundView | null>(null)
  const [scene, setScene] = useState<Scene | null>(null)
  const [speaking, setSpeaking] = useState(false)
  /** The score of every line that has had its turn, one after the other. */
  const [scores, setScores] = useState<readonly (number | null)[]>([])
  const [lifted, setLifted] = useState<readonly Lifted[]>([])
  const [result, setResult] = useState<GymResultView | null>(null)
  /** What is left in the purse of the round. Every look at something covered takes a coin out of it. */
  const [purse, setPurse] = useState(0)
  /** Covered words that have been opened this time around. */
  const [opened, setOpened] = useState<ReadonlySet<number>>(() => new Set())
  const { trouble, setTrouble, insist } = useInsist('Gym')
  /** Why a voice could not be heard. The round goes on without it. */
  const [mute, setMute] = useState<unknown>(null)

  const run = useRef<AbortController | null>(null)
  /** Ends the voice that is heard now. */
  const voice = useRef<AbortController | null>(null)
  const lines = useRef<readonly GymLineView[]>([])
  const latest = useRef({ settings, onPaid, onView, onCursor, takes, look, choices, challenge, times, round, scene, opened })
  latest.current = { settings, onPaid, onView, onCursor, takes, look, choices, challenge, times, round, scene, opened }
  const explanation = settings?.native_language ?? 'english', explanationVariety = settings?.native_variety ?? null
  useEffect(() => () => { run.current?.abort(gone()) }, [])

  /** Says a line, and is done when it has been said or when somebody would rather go on. */
  const say = useCallback(async (line: GymLineView, signal: AbortSignal) => {
    const own = under(signal)
    voice.current = own
    try {
      const audio = await orGone(sounds.voiceOf(line), own.signal)
      await present.back(own.signal)
      // The microphone would hear it too.
      while (microphoneHeld()) await wait(30, own.signal)
      const { settings: heard } = latest.current
      await replaySelectionAudio(audio.audioBase64, own.signal, () => { setSpeaking(true); stage.current?.listen(true) }, voiceSpeed(heard, village.languageId), (heard?.master_volume ?? 100) * (heard?.voice_volume ?? 100) / 10000,
        { sourceText: line.text, onTime: seconds => { if (!own.signal.aborted) latest.current.onCursor(seconds) } }, audio.alignment)
      setMute(null)
    } catch (error) {
      if (left(error)) return
      noteFault('Gym voice', error)
      setMute(error)
      await wait(900, own.signal).catch(() => {})
    } finally {
      own.abort()
      setSpeaking(false)
      latest.current.onCursor(0)
      stage.current?.listen(false)
    }
  }, [present, sounds, stage, village.languageId])

  /** Gets everything about these lines that takes a moment. */
  const fetch = useCallback((all: readonly GymLineView[]) => { for (const line of all) sounds.targetOf(line).catch(() => {}) }, [sounds])

  const begin = useCallback(async () => {
    run.current?.abort(gone())
    const own = new AbortController(), { signal } = own
    run.current = own
    setPhase('getting'); setResult(null); setScene(null); setScores([]); setLifted([]); setMute(null); setTrouble(null)
    let started: GymRoundView | null = null
    const { choices: { lines: many, length, load, pause, first }, times: around } = latest.current
    const tools: Tools = {
      show: setScene,
      say,
      take: async (line, covered, on) => {
        // A recording belongs to the line that is being practiced when it is made.
        await insist(() => enterDrillVisit(started!.sessionId, line.itemId), on)
        return await latest.current.takes.take({ itemId: line.itemId, pauseMs: pauseFor(Number(pause) * 1000, covered) }, on)
      },
      lift: async (line, set, covered, take) => {
        const came = await insist(() => liftGymLine(worldSession(), { roundId: started!.id, itemId: line.itemId, nth: set, covered, recordingId: take.recordingId }), signal)
        if (came.heard) setLifted(all => [...all, { itemId: line.itemId, set, score: came.score, words: came.words, recordingId: take.recordingId }])
        return came
      },
      look: (lift, on) => latest.current.look.look(on, lift.score >= WELL ? WELL_MS : NOT_WELL_MS),
      load: plates => stage.current?.load(plates),
      plate: (nth, outcome) => { stage.current?.plate(nth, outcome); playEffect(outcome === 'missed' ? { kind: 'thud' } : { kind: 'clank', nth }) },
      light: count => { stage.current?.light(count); playEffect({ kind: 'lamp' }) },
      lower: () => stage.current?.lower(),
      pay: coins => latest.current.onPaid(coins),
      done: (_, __, score) => setScores(all => [...all, score]),
      // Nothing goes on where nobody is.
      wait: async (ms, on) => { await wait(ms, on); await present.back(on) },
    }
    try {
      started = await insist(() => startGymRound(worldSession(), { villageId: village.id, lines: many, length, challenge: latest.current.challenge, explanation, explanationVariety }), signal)
      signal.throwIfAborted()
      lines.current = started.lines
      setRound(started); setPurse(started.purse)
      fetch(started.lines)
      setPhase('lifting')
      await lifts(() => lines.current, { load, times: around, heard: first === 'heard' }, tools, signal).catch((error: unknown) => { if (signal.aborted || !ended(error)) throw error })
      setPhase('paying')
      const { id } = started
      const done = await insist(() => useWorldStore.getState().elsewhere(session => finishGymRound(session, id)), signal)
      signal.throwIfAborted()
      setResult(done); latest.current.onView(done.gym); setScene(null); setPhase('over')
    } catch (error) {
      if (signal.aborted) return
      reportFault('Gym', error)
      setTrouble({ error, retry: () => void begin() })
    }
  }, [explanation, explanationVariety, fetch, insist, present, say, setTrouble, stage, village.id])

  /** Ends the round wherever it is. Whoever leaves does not wait for what it comes to. */
  const leave = useCallback(() => {
    const going = run.current && !run.current.signal.aborted && round && !result ? round.id : null
    run.current?.abort(gone())
    if (going) useWorldStore.getState().elsewhere(session => finishGymRound(session, going)).catch((error: unknown) => reportFault('Gym', error))
  }, [round, result])

  /** Back to where one chooses what to do. */
  const toHall = useCallback(() => { setPhase('door'); setResult(null); setRound(null) }, [])

  /** Goes on: past a voice, or to the next line. */
  const goOn = useCallback(() => { voice.current?.abort(); latest.current.look.choose('on') }, [])
  /** Has a look at something that is covered: one word, or all of it by ear. */
  const peek = useCallback((word: number | null) => {
    const { round: open, scene: at } = latest.current, { signal } = run.current ?? new AbortController()
    if (!open || !at || at.turn !== 'learner') return
    insist(() => peekGymLine(worldSession(), { roundId: open.id, itemId: at.line.itemId, nth: at.set, word }), signal).then(({ purse: rest }) => setPurse(rest), (error: unknown) => { if (!left(error)) noteFault('Gym', error) })
  }, [insist])
  /** Opens covered words. They stay open for as long as this time around lasts. */
  const uncover = useCallback((word: number) => { if (latest.current.opened.has(word)) return; setOpened(known => new Set([...known, word])); playEffect({ kind: 'turn' }); peek(word) }, [peek])
  const around = scene ? `${scene.line.itemId}/${scene.set}` : null
  useEffect(() => setOpened(new Set()), [around])

  /** Hears a line while it is one's own turn. The microphone is off meanwhile, and goes on again after that. */
  const hear = useCallback(async (line: GymLineView) => {
    const { signal } = run.current ?? new AbortController(), { scene: at, opened: seen } = latest.current
    if (at?.turn === 'learner' && [...at.covered].some(word => !seen.has(word))) peek(null)
    const { takes: now } = latest.current, open = now.mic.recording || now.mic.starting
    now.close()
    await say(line, signal)
    if (open && !signal.aborted) now.resume()
  }, [say, peek])
  /** Somebody reads the card of a word, or has read it. Nobody is recorded meanwhile, so that the word can be heard, and nothing
   * goes on by itself. */
  const hold = useCallback((open: boolean) => { present.reads(open); if (open) latest.current.look.stay() }, [present])

  const throwOut = useCallback(async (line: GymLineView) => {
    const signal = run.current?.signal ?? new AbortController().signal
    if (!round) return
    await insist(() => leaveOutGymLine(worldSession(), { roundId: round.id, itemId: line.itemId }), signal).then(changed => {
      const known = new Set(lines.current.map(({ itemId }) => itemId))
      lines.current = changed.lines.filter(({ itemId }) => result !== null || itemId !== line.itemId)
      setRound(changed)
      if (result) { setResult({ ...result, lines: result.lines.filter(({ itemId }) => itemId !== line.itemId) }); return }
      fetch(lines.current.filter(({ itemId }) => !known.has(itemId)))
      voice.current?.abort()
      latest.current.takes.skip()
      latest.current.look.choose('on')
    }, (error: unknown) => { if (!left(error)) throw error })
  }, [fetch, insist, result, round])

  // Nobody is spoken to behind another page.
  useEffect(() => { if (!active) voice.current?.abort() }, [active])

  return useMemo(() => ({ phase, round, scene, speaking, scores, lifted, result, purse, opened, trouble, mute, begin, leave, toHall, goOn, hear, uncover, hold, throwOut }),
    [phase, round, scene, speaking, scores, lifted, result, purse, opened, trouble, mute, begin, leave, toHall, goOn, hear, uncover, hold, throwOut])
}
