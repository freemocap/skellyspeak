import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { useReadingLookup } from '../../../components/reading/ReadingContext'
import { voiceSpeed } from '../../../domain/language/voice-speed'
import type { GlossSegment, GymLineView, GymOutcome, GymResultView, GymRoundView, GymView, VillageView } from '../../../generated/contracts'
import { replaySelectionAudio } from '../../../platform/audio/reading-speech'
import { microphoneHeld } from '../../../platform/audio/speech'
import { playEffect } from '../../../platform/audio/world/world-sound'
import { noteFault, reportFault } from '../../../platform/diagnostics/faults'
import { enterDrillVisit } from '../../../platform/ipc/drill'
import { finishGymRound, leaveOutGymLine, liftGymLine, startGymRound } from '../../../platform/ipc/gym'
import { useSettingsStore } from '../../../state/settings/settings'
import { useWorldStore } from '../../../state/world/world'
import { gone, left, under, useInsist, wait } from '../going'
import type { Choices } from './choices'
import { pauseFor } from './load'
import { lifts, warmUp, type Scene, type Tools } from './round'
import type { GymStage } from './stage'
import type { useLook } from './useLook'
import type { useSounds } from './useSounds'
import type { useTakes } from './useTakes'

/** What somebody sees at the bar: the way in, the round itself, or what came of it. */
export type Phase = 'door' | 'getting' | 'warmup' | 'lifting' | 'paying' | 'over'

/** What is known of a line besides its words: what it means, and how each of them is read. */
export interface About { meaning: string | null; segments: readonly GlossSegment[]; failed: unknown }
const NOTHING: About = { meaning: null, segments: [], failed: null }
/** One take that counted. */
export interface Lifted { itemId: string; set: number; score: number; words: readonly GymOutcome[]; recordingId: string }

/** Runs rounds at the bar of a village's gym: gets the lines, has them said and heard, tells the stage what became of them, and
 * ends the round. Leaving at any time ends it as well, and what was lifted by then counts. */
export function useBar({ village, active, stage, takes, sounds, look, choices, times, letters, onPaid, onView, onCursor }: {
  village: VillageView
  active: boolean
  stage: RefObject<GymStage | null>
  takes: ReturnType<typeof useTakes>
  sounds: ReturnType<typeof useSounds>
  look: ReturnType<typeof useLook>
  choices: Choices
  /** So often every line is lifted. */
  times: number
  /** How each word is read has to be found out as well. */
  letters: boolean
  /** A lift has paid so much. */
  onPaid: (coins: number) => void
  onView: (view: GymView) => void
  /** Whoever speaks is so far. */
  onCursor: (seconds: number) => void
}) {
  const settings = useSettingsStore(state => state.settings)
  const lookup = useReadingLookup()
  const [phase, setPhase] = useState<Phase>('door')
  const [round, setRound] = useState<GymRoundView | null>(null)
  const [scene, setScene] = useState<Scene | null>(null)
  const [speaking, setSpeaking] = useState(false)
  /** The score of every line that has had its turn, one after the other. */
  const [scores, setScores] = useState<readonly (number | null)[]>([])
  const [lifted, setLifted] = useState<readonly Lifted[]>([])
  const [result, setResult] = useState<GymResultView | null>(null)
  const [about, setAbout] = useState<Readonly<Record<string, About>>>({})
  const { trouble, setTrouble, insist } = useInsist('Gym')
  /** Why a voice could not be heard. The round goes on without it. */
  const [mute, setMute] = useState<unknown>(null)

  const run = useRef<AbortController | null>(null)
  /** Ends the voice that is heard now, and in the warm-up all that would come after it. */
  const [voice, rest] = [useRef<AbortController | null>(null), useRef<AbortController | null>(null)]
  const lines = useRef<readonly GymLineView[]>([])
  const latest = useRef({ settings, onPaid, onView, onCursor, takes, look, choices, times, active })
  latest.current = { settings, onPaid, onView, onCursor, takes, look, choices, times, active }
  const explanation = settings?.native_language ?? 'english', explanationVariety = settings?.native_variety ?? null
  const session = () => {
    const { snapshot } = useWorldStore.getState()
    if (!snapshot) throw new Error('There is no village yet.')
    return snapshot.sessionId
  }
  useEffect(() => () => { run.current?.abort(gone()) }, [])

  /** Says a line, and is done when it has been said or when somebody would rather go on. */
  const say = useCallback(async (line: GymLineView, signal: AbortSignal) => {
    const own = under(signal)
    voice.current = own
    try {
      const audio = await sounds.voiceOf(line)
      own.signal.throwIfAborted()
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
  }, [sounds, stage, village.languageId])

  /** Finds out what lines mean, and how they are read, while everybody says theirs. */
  const learn = useCallback((all: readonly GymLineView[], signal: AbortSignal) => {
    if (!lookup) return
    const note = (itemId: string, change: Partial<About>) => { if (!signal.aborted) setAbout(known => ({ ...known, [itemId]: { ...NOTHING, ...known[itemId], ...change } })) }
    for (const line of all) {
      const asks = { language: village.languageId, variety: line.varietyId, explanation, explanationVariety, text: line.text }
      note(line.itemId, { failed: null })
      lookup({ ...asks, aid: 'translation' }, signal).then(found => note(line.itemId, { meaning: found.translation }), (failed: unknown) => { if (!left(failed)) note(line.itemId, { failed }) })
      if (letters) lookup({ ...asks, aid: 'word_gloss' }, signal).then(found => note(line.itemId, { segments: found.gloss?.segments ?? [] }), (error: unknown) => { if (!left(error)) noteFault('Gym words', error) })
    }
  }, [explanation, explanationVariety, letters, lookup, village.languageId])
  /** Gets everything about these lines that takes a moment. */
  const fetch = useCallback((all: readonly GymLineView[], signal: AbortSignal) => { learn(all, signal); for (const line of all) sounds.targetOf(line).catch(() => {}) }, [learn, sounds])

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
        return await latest.current.takes.take(line.itemId, pauseFor(Number(pause) * 1000, covered), on)
      },
      lift: async (line, set, covered, take) => {
        const came = await insist(() => liftGymLine(session(), { roundId: started!.id, itemId: line.itemId, nth: set, covered, recordingId: take.recordingId }), signal)
        if (came.heard) setLifted(all => [...all, { itemId: line.itemId, set, score: came.score, words: came.words, recordingId: take.recordingId }])
        return came
      },
      look: (_, on) => latest.current.look.look(on),
      load: plates => stage.current?.load(plates),
      plate: (nth, outcome) => { stage.current?.plate(nth, outcome); playEffect(outcome === 'missed' ? { kind: 'thud' } : { kind: 'clank', nth }) },
      light: count => { stage.current?.light(count); playEffect({ kind: 'lamp' }) },
      lower: () => stage.current?.lower(),
      pay: coins => latest.current.onPaid(coins),
      done: (_, __, score) => setScores(all => [...all, score]),
      wait,
    }
    try {
      started = await insist(() => startGymRound(session(), { villageId: village.id, lines: many, length, explanation, explanationVariety }), signal)
      signal.throwIfAborted()
      lines.current = started.lines
      setRound(started)
      fetch(started.lines, signal)
      if (first === 'heard') {
        setPhase('warmup')
        const enough = under(signal)
        rest.current = enough
        await warmUp(() => lines.current, tools, enough.signal).catch((error: unknown) => { if (!left(error)) throw error })
        signal.throwIfAborted()
      }
      setPhase('lifting')
      await lifts(() => lines.current, { load, times: around }, tools, signal)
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
  }, [explanation, explanationVariety, fetch, insist, say, setTrouble, stage, village.id])

  /** Ends the round wherever it is. Whoever leaves does not wait for what it comes to. */
  const leave = useCallback(() => {
    const going = run.current && !run.current.signal.aborted && round && !result ? round.id : null
    run.current?.abort(gone())
    if (going) useWorldStore.getState().elsewhere(session => finishGymRound(session, going)).catch((error: unknown) => reportFault('Gym', error))
  }, [round, result])

  /** Back to where one chooses what to do. */
  const toHall = useCallback(() => { setPhase('door'); setResult(null); setRound(null) }, [])

  /** Goes on: past the rest of the warm-up, or to the next line. */
  const goOn = useCallback(() => { if (phase === 'warmup') { rest.current?.abort(); voice.current?.abort() } else latest.current.look.choose('on') }, [phase])
  /** Hears a line while it is one's own turn. The microphone is off meanwhile, and goes on again after that. */
  const hear = useCallback(async (line: GymLineView) => {
    const { signal } = run.current ?? new AbortController()
    const { takes: now } = latest.current
    const open = now.mic.recording || now.mic.starting
    now.close()
    await say(line, signal)
    if (open && !signal.aborted && latest.current.active && now.waits()) { await wait(200, signal).catch(() => {}); latest.current.takes.press() }
  }, [say])

  const throwOut = useCallback(async (line: GymLineView) => {
    const signal = run.current?.signal ?? new AbortController().signal
    if (!round) return
    await insist(() => leaveOutGymLine(session(), { roundId: round.id, itemId: line.itemId }), signal).then(changed => {
      const known = new Set(lines.current.map(({ itemId }) => itemId))
      lines.current = changed.lines.filter(({ itemId }) => result !== null || itemId !== line.itemId)
      setRound(changed)
      if (result) { setResult({ ...result, lines: result.lines.filter(({ itemId }) => itemId !== line.itemId) }); return }
      fetch(lines.current.filter(({ itemId }) => !known.has(itemId)), signal)
      voice.current?.abort()
      latest.current.takes.skip()
      latest.current.look.choose('on')
    }, (error: unknown) => { if (!left(error)) throw error })
  }, [fetch, insist, result, round])

  // Nobody is recorded behind another page.
  useEffect(() => { if (!active) { latest.current.takes.close(); voice.current?.abort() } }, [active])

  /** Asks once more for what a line means. */
  const ask = useCallback((line: GymLineView) => { if (run.current) learn([line], run.current.signal) }, [learn])

  return useMemo(() => ({ phase, round, scene, speaking, scores, lifted, result, about, trouble, mute, begin, leave, toHall, goOn, hear, throwOut, ask }),
    [phase, round, scene, speaking, scores, lifted, result, about, trouble, mute, begin, leave, toHall, goOn, hear, throwOut, ask])
}
