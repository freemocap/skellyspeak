import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { voiceSpeed } from '../../../domain/language/voice-speed'
import type { SquareCallView, SquarePolicy, SquareResultView, SquareRoundView, SquareView, VillageView } from '../../../generated/contracts'
import { useReducedMotion } from '../../../platform/appearance/motion'
import { onSpeechInterrupted, speechPlaybackPermit } from '../../../platform/audio/speech'
import { hearDry, playDry } from '../../../platform/audio/world/world-sound'
import { noteFault, reportFault } from '../../../platform/diagnostics/faults'
import { beginSquareRound, finishSquareRound, getSquare, pickSquarePerson } from '../../../platform/ipc/square'
import { useSettingsStore } from '../../../state/settings/settings'
import { useWorldStore } from '../../../state/world/world'
import { createGameClock } from '../cafe/game-clock'
import { BACK_MS, ended, gone, left, orGone, under, useInsist, wait, type Presence } from '../going'
import { useSay } from '../lines/useSay'
import { useSounds } from '../lines/useSounds'
import { worldSession } from '../session'
import { canRead, NOBODY, openCalls, stakeOf, type Calls, type Press, type Said, type Scene, type Tools } from './calls'
import type { SquareStage } from './scene'
import { useAhead } from './useAhead'

/** What somebody sees of the square: the way in, the crowd on its way, the round itself, or what came of it. */
type Phase = 'door' | 'getting' | 'round' | 'over'

/** Runs rounds on the square of a village: has them written, has whoever is looking for somebody speak, takes everybody who is pressed to
 * the core, and ends the round. Leaving at any time ends it as well, and whoever was found by then has paid. */
export function useSquare({ village, active, present, stage, words, challenge, policy, explanation, explanationVariety, onPaid }: {
  village: VillageView
  active: boolean
  present: Presence
  stage: RefObject<SquareStage | null>
  /** What is said is there to read. */
  words: boolean
  /** How hard it is to be, or null for as long as it follows the learner. */
  challenge: number | null
  policy: SquarePolicy
  explanation: string
  explanationVariety: string | null
  onPaid: (coins: number) => void
}) {
  const settings = useSettingsStore(state => state.settings), still = useReducedMotion()
  const { trouble, setTrouble, insist } = useInsist('Square')
  const [view, setView] = useState<SquareView | null>(null)
  const [phase, setPhase] = useState<Phase>('door')
  const [round, setRound] = useState<SquareRoundView | null>(null)
  const [scene, setScene] = useState<Scene>(NOBODY)
  const [result, setResult] = useState<SquareResultView | null>(null)
  /** Why somebody could not be heard. */
  const [fault, setFault] = useState<unknown>(null)
  const latest = useRef({ onPaid, phase, scene })
  latest.current = { onPaid, phase, scene }

  /** Whoever has gone to another window hears nothing, so for whoever speaks they are not here either. */
  const hearing = useMemo((): Presence => {
    const here = () => present.here() && speechPlaybackPermit() !== null
    return { ...present, here, back: async signal => { while (!here()) await wait(BACK_MS, signal); signal.throwIfAborted() } }
  }, [present])
  const sounds = useSounds({ village, explanation, explanationVariety })
  const loudness = { rate: voiceSpeed(settings, village.languageId), volume: (settings?.master_volume ?? 100) * (settings?.voice_volume ?? 100) / 10000 }
  /** Who speaks in a round now, or is about to. */
  const speaker = useRef<{ begins: () => void; begun: boolean; cut: boolean } | null>(null)
  const { say: speak, stop, of: voiceOf } = useSay({ sounds, present: hearing, loudness, onError: setFault, onSpeak: on => { const { current: now } = speaker; if (on && now) { now.begun = true; now.cut = false; now.begins() } } })
  /** Something else is heard, or nobody is there any more. What was being said is said again. */
  const cut = useCallback(() => { if (speaker.current) speaker.current.cut = true }, [])
  useEffect(() => onSpeechInterrupted(cut), [cut])
  useEffect(() => { if (!active) { cut(); stop() } }, [active, cut, stop])
  const say = useCallback(async ({ text, who }: SquareCallView, varietyId: string, begins: () => void, signal: AbortSignal): Promise<Said> => {
    cut()
    const own = speaker.current = { begins, begun: false, cut: false }
    try {
      const worked = await speak({ text, varietyId, who }, signal)
      signal.throwIfAborted()
      return !worked ? 'mute' : own.begun && !own.cut ? 'whole' : 'cut'
    } finally { if (speaker.current === own) speaker.current = null }
  }, [cut, speak])

  const [clock] = useState(createGameClock)
  useEffect(() => { const timer = setInterval(() => clock.hold(!hearing.here()), BACK_MS); return () => clearInterval(timer) }, [clock, hearing])

  const ahead = useAhead({ village, challenge, explanation, explanationVariety, wanted: phase === 'door' || phase === 'over', sounds })
  const look = useCallback(() => { setTrouble(null); getSquare(village.id).then(setView, (error: unknown) => { noteFault('Square', error); setTrouble({ error, retry: look }) }) }, [village.id, setTrouble])
  useEffect(look, [look])

  const run = useRef<AbortController | null>(null), calls = useRef<Calls | null>(null), open = useRef<string | null>(null)
  /** Everybody who was pressed is told of one after the other. */
  const telling = useRef<Promise<unknown>>(Promise.resolve())
  /** The last call whose words were there to read while somebody could still be pressed for it. */
  const read = useRef<number | null>(null)
  /** The call of which somebody has uncovered a word. */
  const [peeked, setPeeked] = useState<number | null>(null)
  useEffect(() => { if (scene.open && canRead(scene, words)) read.current = scene.call!.nth }, [scene, words])
  useEffect(() => () => run.current?.abort(gone()), [])

  // Another picture takes the place of the one before when somebody wants everything to stand still, and it knows of nothing yet.
  const drawn = useRef(new AbortController())
  useEffect(() => { drawn.current.abort(gone()); drawn.current = new AbortController(); calls.current?.redraw() }, [still])
  useEffect(() => { if (phase === 'door') stage.current?.stroll() }, [phase, stage, still])
  const picture = useMemo((): Tools['picture'] => {
    /** Nobody waits for somebody to arrive in a picture that is no longer there. */
    const walks = (way: Promise<void> | undefined) => orGone(way ?? Promise.resolve(), drawn.current.signal).catch((error: unknown) => { if (!left(error)) throw error })
    return {
      gather: (people, there) => walks(stage.current?.gather(people, there)), arrive: who => walks(stage.current?.arrive(who)), found: (person, comes) => walks(stage.current?.found(person, comes)),
      speak: on => stage.current?.speak(on), wrong: person => stage.current?.wrong(person), clear: () => stage.current?.clear(), wave: person => stage.current?.wave(person),
    }
  }, [stage])

  const begin = useCallback(async () => {
    run.current?.abort(gone())
    const own = new AbortController(), { signal } = own
    run.current = own; open.current = null; calls.current = null; read.current = null; setPeeked(null)
    // Whoever was there has gone, and others come by until it can begin.
    if (latest.current.phase === 'over' && !ahead.ready()) stage.current?.stroll()
    stop(); setPhase('getting'); setResult(null); setScene(NOBODY); setFault(null); setTrouble(null)
    const silence = hearDry()
    try {
      const started = await insist(async () => { const next = await orGone(ahead.take(), signal); await beginSquareRound(worldSession(), next.id); return next }, signal)
      signal.throwIfAborted()
      open.current = started.id
      setRound(started); setPhase('round')
      const playing = under(signal)
      const tell = ({ nth, person, early, seconds }: Press) => {
        const input = { roundId: started.id, nth, person, early, read: read.current === nth, seconds }, pick = () => pickSquarePerson(worldSession(), input)
        telling.current = telling.current.then(async () => {
          try {
            // Whoever leaves right after a press has made it all the same.
            const { coins } = signal.aborted ? await pick() : await insist(pick, signal)
            if (coins > 0 && !signal.aborted) latest.current.onPaid(coins)
          } catch (error) { if (ended(error)) playing.abort(gone()); else if (!left(error)) noteFault('Square', error) }
        })
      }
      const now = calls.current = openCalls(started, policy.waves_after, {
        picture, wait: clock.wait, now: clock.now,
        show: next => { if (!signal.aborted) setScene(next) },
        ready: ({ text, who }) => { sounds.readAloud(text, started.varietyId, who.voice).catch(() => {}) },
        say: (call, begins, until) => say(call, started.varietyId, begins, until),
        pressed: press => { playDry(press.right ? { kind: 'pop', nth: Math.max(0, press.row - 1) } : { kind: 'tok' }); tell(press) },
      }, playing.signal)
      // Where the core has ended it already, what was done by then counts.
      await now.over.catch((error: unknown) => { if (signal.aborted || !left(error)) throw error })
      calls.current = null
      await telling.current
      const done = await insist(() => useWorldStore.getState().elsewhere(id => finishSquareRound(id, started.id)), signal)
      signal.throwIfAborted()
      open.current = null
      stage.current?.cheer(done.atOnce === done.calls)
      setResult(done); setView(done.square); setFault(null); setPhase('over')
    } catch (error) {
      if (signal.aborted) return
      reportFault('Square', error)
      setTrouble({ error, retry: () => void begin() })
    } finally { silence() }
  }, [ahead, clock, insist, picture, policy.waves_after, say, setTrouble, sounds, stage, stop])

  /** Ends the round wherever it is. Whoever leaves does not wait for what it comes to. */
  const leave = useCallback(() => {
    const going = open.current
    open.current = null
    run.current?.abort(gone()); stop()
    if (going) telling.current.then(() => useWorldStore.getState().elsewhere(id => finishSquareRound(id, going))).catch((error: unknown) => reportFault('Square', error))
  }, [stop])
  /** From what a round came to back to where it is chosen how hard the next one is. */
  const choose = useCallback(() => { stop(); setResult(null); setFault(null); setPhase('door') }, [stop])
  const press = useCallback((person: number) => calls.current?.press(person), []), again = useCallback(() => calls.current?.again(), [])
  /** Somebody has looked at one of the words that were only to be heard. */
  const peek = useCallback(() => { const { call } = latest.current.scene; if (call) { read.current = call.nth; setPeeked(call.nth) } }, [])
  /** What is there to be earned for whoever is looked for now, and at most. */
  const pays = useMemo(() => round && { most: stakeOf(policy, round.challenge, NOBODY, false), now: stakeOf(policy, round.challenge, scene, canRead(scene, words) || peeked !== null && peeked === scene.call?.nth) }, [round, scene, policy, words, peeked])

  return { view, phase, round, scene, result, trouble, fault, pays, voiceOf, begin, choose, leave, press, again, peek }
}
