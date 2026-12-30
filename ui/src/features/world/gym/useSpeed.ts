import { useCallback, useRef, useState, type RefObject } from 'react'
import { CONTINUOUS_RECORDING_POLICY, type AudioInspection, type GymBoutView, type GymKind, type GymOutcome, type ListeningTake, type LiveSpectrogram } from '../../../generated/contracts'
import { hearDry, playDry } from '../../../platform/audio/world/world-sound'
import { noteFault } from '../../../platform/diagnostics/faults'
import { enterDrillVisit } from '../../../platform/ipc/drill'
import { hitGymWord } from '../../../platform/ipc/gym'
import { invoke } from '../../../platform/ipc/native'
import { ended, left, wait, type Presence } from '../going'
import { worldSession } from '../session'
import type { Time } from './choices'
import { createEar, type Ear } from './ear'
import type { RingStage } from './ring'
import { candidates, run, type Tools, type Up } from './speed'
import { useFlow } from './useFlow'
import type { useSounds } from '../lines/useSounds'

/** After so long a pause something is over, in seconds. Between the words of a sentence there may be a little more of it. */
const PAUSES: Record<GymKind, number> = { words: 0.22, phrases: 0.36, sentences: 0.55, mixed: 0.45 }
/** How often it is looked whether somebody has said something. */
const LOOK_MS = 25
/** Whoever is in the middle of it when the time is up gets so much more to finish. After that it is taken for noise. */
const GRACE_MS = 2500
/** From here on a word was right, and several of them in a row ring higher and higher. */
const RIGHT = 70

/** What is known of one word of the run. */
export interface Hit {
  target: AudioInspection | null
  own: { recordingId: string; spectrogram: LiveSpectrogram['data']; seconds: number } | null
  score: number | null
  outcomes: readonly GymOutcome[]
  /** Nothing more will come of it. */
  over: boolean
}
const NOTHING: Hit = { target: null, own: null, score: null, outcomes: [], over: false }

/** Runs the speed bag: puts the microphone on for all of it, brings the next word as soon as one has been said, and finds out what
 * became of each of them while the run goes on. It stands still while nobody is there, with the microphone off, and the word that was
 * up waits for them. */
export function useSpeed({ stage, present, sounds, time, insist, onPaid }: {
  stage: RefObject<RingStage | null>
  present: Presence
  sounds: ReturnType<typeof useSounds>
  time: Time
  insist: <T>(work: () => Promise<T>, signal: AbortSignal) => Promise<T>
  onPaid: (coins: number) => void
}) {
  const [count, setCount] = useState<number | null>(null)
  /** Which word is up. Those before it have been said. */
  const [at, setAt] = useState<number | null>(null)
  const [hits, setHits] = useState<readonly Hit[]>([])
  const [fault, setFault] = useState<unknown>(null)
  /** Its time does not run. */
  const [held, setHeld] = useState(false)
  /** They have said nothing for so long that the microphone went off, and it goes on when they want it to. */
  const [rests, setRests] = useState(false)
  /** Words that have come up since the microphone went on, and for each thing that was said which of them was up, among which others. */
  const bout = useRef<{ id: string; words: number; signal: AbortSignal } | null>(null), ups = useRef<Up[]>([]), places = useRef(new Map<string, { place: number; ups: readonly Up[] }>())
  const chain = useRef(0)
  const latest = useRef({ time, onPaid })
  latest.current = { time, onPaid }
  const change = useCallback((place: number, next: Partial<Hit>) => setHits(all => all.map((one, nth) => nth === place ? { ...one, ...next } : one)), [])

  const flow = useFlow({
    onCut: take => {
      const { current: open } = bout, [place] = open ? candidates(ups.current, take.startSeconds, open.words) : []
      if (place === undefined) return
      places.current.set(take.recordingId, { place, ups: ups.current })
      const { recordingId } = flow.now.current.listeningStatus ?? {}
      if (recordingId) invoke<LiveSpectrogram>('mic_listen_spectrogram', { recordingId, takeId: take.recordingId, afterSeconds: null })
        .then(({ data, endSeconds }) => change(place, { own: { recordingId: take.recordingId, spectrogram: data, seconds: endSeconds } }), (error: unknown) => noteFault('Gym picture', error))
    },
    onHeard: take => { void judge(take) },
  })
  const judge = useCallback(async (take: ListeningTake) => {
    const { current: open } = bout, known = places.current.get(take.recordingId)
    if (!open || !known) return
    const { place, ups: were } = known
    if (take.state === 'failed') { setFault(take.failure); change(place, { over: true }); return }
    const up = were.find(one => one.place === place)
    try {
      const hit = await insist(() => hitGymWord(worldSession(), { boutId: open.id, places: candidates(were, take.startSeconds, open.words), recordingId: take.recordingId, seconds: Math.max(0.2, take.endSeconds - (up?.from ?? take.startSeconds)) }), open.signal)
      if (hit.place === null) { change(place, { over: true }); return }
      const right = hit.place
      setHits(all => {
        const own = all[place]?.own
        return all.map((one, nth) => nth !== right || (one.score !== null && one.score > hit.score) ? one : { ...one, own: own ?? one.own, score: hit.score, outcomes: hit.words, over: true })
      })
      chain.current = hit.score >= RIGHT ? chain.current + 1 : 0
      playDry(hit.score >= RIGHT ? { kind: 'pop', nth: chain.current - 1 } : { kind: 'tok' })
      if (hit.coins > 0) latest.current.onPaid(hit.coins)
    } catch (error) { if (!left(error) && !ended(error)) setFault(error) }
  }, [change, insist])

  /** Somebody would rather have the next one, or goes on. */
  const pressed = useRef(false)
  const press = useCallback(() => { pressed.current = true }, [])

  const box = useCallback(async ({ items, itemId, sessionId, id, kind }: GymBoutView, signal: AbortSignal) => {
    bout.current = { id, words: items.length, signal }
    ups.current = []; places.current = new Map(); chain.current = 0
    setHits(items.map(() => NOTHING)); setFault(null); setAt(null); setHeld(false); setRests(false)
    items.forEach((line, place) => sounds.lookOf(line, itemId).then(({ seen }) => { if (!signal.aborted) change(place, { target: seen }) }, (error: unknown) => { if (!left(error)) noteFault('Voice at the speed bag', error) }))
    const { now } = flow, silence = hearDry(), pauseMs = Math.max(CONTINUOUS_RECORDING_POLICY.shortestPauseMs, PAUSES[kind] * 1000)
    let [ear, seen, up]: [Ear, number, number] = [createEar(PAUSES[kind]), 0, 0]
    const open = async (on: AbortSignal) => {
      await insist(() => enterDrillVisit(sessionId, itemId), on)
      await present.back(on)
      await insist(() => flow.start(itemId, pauseMs, on), on)
      ear = createEar(PAUSES[kind]); seen = 0
      stage.current?.speak(true)
    }
    /** Nobody is there, or the microphone went off because it was quiet for so long. What was said before is still understood. */
    const pauses = async (on: AbortSignal) => {
      const alone = present.here()
      setHeld(true); stage.current?.speak(false)
      await flow.stop(on)
      // Whatever is not known by now will not be.
      setHits(all => all.map((one, nth) => nth < up && !one.over ? { ...one, over: true } : one))
      if (alone) { setRests(true); pressed.current = false; while (!pressed.current) await wait(LOOK_MS, on); setRests(false) }
      await open(on)
      // The time of the microphone begins anew, and so does that for the word.
      ups.current = [{ place: up, from: 0 }]; pressed.current = false
      setHeld(false)
    }
    const tools: Tools = {
      count: setCount, tick: () => playDry({ kind: 'tick' }), open,
      wait: async (ms, on) => { await wait(ms, on); await present.back(on) },
      comes: place => { up = place; setAt(place); if (place < items.length) ups.current.push({ place, from: flow.seconds() }) },
      said: async on => {
        const { time: limit } = latest.current, ends = () => limit === 'none' ? Infinity : performance.now() + Number(limit) * 1000
        let until = ends()
        pressed.current = false
        for (;;) {
          await wait(LOOK_MS, on)
          if (!present.here() || !now.current.recording) { await pauses(on); until = ends(); continue }
          const heard = now.current.spectrum.get()
          if (heard) { const many = ear.hear(heard.data); if (many > seen) { seen = many; return true } }
          if (pressed.current) return ear.speaking
          const late = performance.now() - until
          if (late > (ear.speaking ? GRACE_MS : 0)) return ear.speaking
        }
      },
      close: async on => { stage.current?.speak(false); await flow.stop(on) },
      tap: () => { stage.current?.tap(1); playDry({ kind: 'tick' }) },
      miss: () => { if (!pressed.current) playDry({ kind: 'tok' }) },
    }
    try { await run(items.length, tools, signal) } finally { silence() }
    setAt(null)
  }, [change, flow, insist, present, sounds, stage])
  return { count, at, hits, fault, setFault, flow, press, held, rests, box }
}
