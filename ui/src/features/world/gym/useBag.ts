import { useCallback, useRef, useState, type RefObject } from 'react'
import type { GymBoutView, GymKind, ReadingInput } from '../../../generated/contracts'
import { microphoneLevel } from '../../../platform/audio/microphone-level'
import { replaySelectionAudio } from '../../../platform/audio/reading-speech'
import { microphoneHeld } from '../../../platform/audio/speech'
import { hearDry, playDry, playEffect } from '../../../platform/audio/world/world-sound'
import { noteFault } from '../../../platform/diagnostics/faults'
import { enterDrillVisit } from '../../../platform/ipc/drill'
import { landGymCombo, throwGymCombo } from '../../../platform/ipc/gym'
import { gone, left, orGone, under, wait, type Presence } from '../going'
import { worldSession } from '../session'
import { bout, type Bagged, type Thrown, type Tools } from './bout'
import { createCalls } from './calls'
import type { Choices } from './choices'
import { PUNCHES } from './Corner'
import { createEar } from './ear'
import { createHands } from './hands'
import type { Punch, RingStage } from './ring'
import type { Take } from './round'
import type { useSounds } from '../lines/useSounds'
import type { useTakes } from './useTakes'
import { called } from './wav'

/** After so long a pause one line is over and the next one begins, in seconds. */
const BETWEEN: Record<GymKind, number> = { words: 0.2, phrases: 0.34, sentences: 0.5, mixed: 0.42 }
/** So much quiet is enough once all of the lines have been said, in milliseconds. */
const ENOUGH: Record<GymKind, number> = { words: 600, phrases: 750, sentences: 950, mixed: 850 }
/** Whoever says nothing for so many times their thinking time has let a combination go by, but not sooner than after so long. */
const PATIENCE = { times: 3, least: 5000, most: 15_000 }
const [LOOK_MS, PAUSE_S] = [25, 0.09]
/** Where nobody can call the numbers out, each of them stands there for so long. */
const SILENT_MS = 480
/** So long there is to see that other lines are there. */
const DEALS_MS = 520
/** Whoever has said a line this well before knows it, and nobody has to say it to them first. */
const KNOWN = 80

/** Runs a bout at the bag: calls the combinations out, listens, throws a punch for each line that has been said, and holds what
 * came of every combination as soon as that is known. */
export function useBag({ stage, present, takes, sounds, choices, trained, loudness, scope, insist, onPaid, onVoice }: {
  stage: RefObject<RingStage | null>
  present: Presence
  takes: ReturnType<typeof useTakes>
  sounds: ReturnType<typeof useSounds>
  choices: Choices
  /** The combinations that are trained in boxing, as numbers from 1 on. */
  trained: readonly string[]
  loudness: { rate: number; volume: number }
  scope: Pick<ReadingInput, 'variety'>
  insist: <T>(work: () => Promise<T>, signal: AbortSignal) => Promise<T>
  onPaid: (coins: number) => void
  /** Who is heard now, and whoever wants to can end that. */
  onVoice: (voice: AbortController | null) => void
}) {
  const [scene, setScene] = useState<Bagged | null>(null)
  /** Every combination that something was said to, the newest last. */
  const [thrown, setThrown] = useState<readonly Thrown[]>([])
  const [fault, setFault] = useState<unknown>(null)
  /** They have said nothing for a while, and it waits for them. */
  const [rests, setRests] = useState(false)
  const awake = useRef<(() => void) | null>(null)
  const latest = useRef({ takes, choices, loudness, onPaid, onVoice })
  latest.current = { takes, choices, loudness, onPaid, onVoice }

  const run = useCallback(async ({ items, numbers, calls, sessionId, id, kind }: GymBoutView, signal: AbortSignal) => {
    setThrown([]); setFault(null); setScene(null); setRests(false)
    /** What a punch is called. It is asked for once, and whatever is asked for first is there first. */
    const variety = scope.variety ?? '', counted = (punch: number) => sounds.readAloud(numbers[punch], variety), get = (asked: Promise<unknown>) => { asked.catch(() => {}) }
    const paid = new Set<number>(), all = trained.map(call => call.split(' ').map(number => Number(number) - 1)).filter(call => call.every(punch => punch < Math.min(items.length, PUNCHES.length))), repertoire = all.length > 0 ? all : calls
    let visited = false

    /** The numbers, and the lines that are new, close after one another as one voice. Whoever has gone away in the middle of it hears all of it
     * once they are back. */
    async function callOut(punches: readonly number[], order: readonly number[], fresh: ReadonlySet<number>, next: (count: number) => void, on: AbortSignal): Promise<void> {
      while (!await speaks(punches, order, fresh, next, on)) { next(0); await present.back(on) }
      next(order.length)
    }
    /** False comes back if they went away. */
    async function speaks(punches: readonly number[], order: readonly number[], fresh: ReadonlySet<number>, next: (count: number) => void, on: AbortSignal): Promise<boolean> {
      const own = under(on), met = new Set<number>()
      latest.current.onVoice(own)
      try {
        await present.back(own.signal)
        stage.current?.listen(true)
        const parts = await orGone(Promise.all(order.flatMap((item, place) => {
          const number = counted(punches[place]).then(({ audioBase64 }) => ({ audioBase64, counts: true })), first = fresh.has(item) && !met.has(item) && latest.current.choices.first === 'heard' && (items[item].best ?? 0) < KNOWN
          met.add(item)
          return first ? [number, sounds.voiceOf(items[item]).then(({ audioBase64 }) => ({ audioBase64, counts: false }))] : [number]
        })), own.signal)
        while (microphoneHeld()) await wait(LOOK_MS, own.signal)
        const { audioBase64, starts } = called(parts.map(part => part.audioBase64), PAUSE_S), counts = starts.filter((_, nth) => parts[nth].counts), { rate, volume } = latest.current.loudness
        await replaySelectionAudio(audioBase64, own.signal, () => next(1), rate, volume, { onTime: seconds => next(Math.max(1, counts.filter(start => start <= seconds + 0.03).length)) })
      } catch (error) {
        on.throwIfAborted()
        // Whoever is in a hurry has seen the numbers already.
        if (left(error)) return present.here()
        noteFault('Gym voice', error)
        for (let nth = 1; nth <= order.length; nth += 1) { next(nth); await wait(SILENT_MS, on) }
      } finally { own.abort(gone()); latest.current.onVoice(null); stage.current?.listen(false) }
      return true
    }
    /** Nothing goes on where nobody is. */
    const pauses = async (ms: number, on: AbortSignal) => { await wait(ms, on); await present.back(on) }

    const tools: Tools = {
      show: setScene, wait: pauses, call: callOut,
      deal: async ({ punches, order }, hand, ahead, on) => {
        // Voices are got for what is there and for what comes after it, and not for all of the bout at once. What is called now comes first.
        // What they look like can wait: there is no card for a line before it has come up.
        order.forEach((item, place) => { get(counted(punches[place])); get(sounds.voiceOf(items[item])) })
        for (const item of hand) get(sounds.voiceOf(items[item]))
        numbers.forEach((_, punch) => get(counted(punch)))
        for (const item of ahead) get(sounds.voiceOf(items[item]))
        playEffect({ kind: 'turn' })
        await pauses(DEALS_MS, on)
      },
      prepare: (order, again, on) => insist(() => throwGymCombo(worldSession(), { boutId: id, order: [...order], again: again?.nth ?? null }), on),
      listen: async (combo, lines, said, on) => {
        const { takes: mic, choices: { mode, pause } } = latest.current
        // What was said before may still be on its way.
        while (latest.current.takes.busy()) await wait(LOOK_MS, on)
        await present.back(on)
        if (!visited) { await insist(() => enterDrillVisit(sessionId, combo.itemId), on); visited = true }
        const own = under(on), thinks = Number(pause) * 1000
        let hears = createEar(BETWEEN[kind])
        const patienceMs = Math.min(PATIENCE.most, Math.max(PATIENCE.least, thinks * PATIENCE.times))
        let understood: Promise<Take | null> = Promise.resolve(null)
        const cut = new Promise<boolean>((done, end) => {
          understood = mic.take({ itemId: combo.itemId, pauseMs: thinks, opens: true, patienceMs }, on, () => done(true))
          understood.then(take => done(take !== null), end)
        })
        let [ear, before]: [number, number] = [0, 0]
        const listening = (async () => {
          for (;;) {
            await wait(LOOK_MS, own.signal)
            const { mic: now, hurry } = latest.current.takes, spectrum = now.recording ? now.spectrum.get() : null
            if (!spectrum) continue
            // The microphone was off in between, for whoever has looked something up. They say it from the beginning.
            if (spectrum.endSeconds < before) { hears = createEar(BETWEEN[kind]); ear = 0; said(0) }
            before = spectrum.endSeconds
            const heard = Math.min(lines, hears.hear(spectrum.data))
            while (ear < heard) { ear += 1; said(ear) }
            if (ear === lines && mode === 'auto') hurry(ENOUGH[kind])
          }
        })()
        listening.catch(() => {})
        try { return await cut ? { understood } : null } finally { own.abort(gone()) }
      },
      land: (combo, take) => insist(() => landGymCombo(worldSession(), { boutId: id, nth: combo.nth, recordingId: take.recordingId, seconds: null }), signal),
      punch: punch => {
        const power = Math.min(1, 0.55 + microphoneLevel() * 0.6)
        // The microphone hears it as well, and must not take it for the next line.
        void stage.current?.punch((punch + 1) as Punch, power).then(() => { if (microphoneHeld()) playDry({ kind: 'knock', power }); else playEffect({ kind: 'punch', power }) })
      },
      know: known => {
        setThrown(all => all.some(({ turn }) => turn === known.turn) ? all.map(one => one.turn === known.turn ? known : one) : [...all, known])
        if (known.landed && known.landed.coins > 0 && !paid.has(known.combo.nth)) { paid.add(known.combo.nth); latest.current.onPaid(known.landed.coins) }
      },
      rest: on => new Promise<void>((done, end) => {
        const over = () => { setRests(false); awake.current = null; on.removeEventListener('abort', stop) }, stop = () => { over(); end(on.reason) }
        awake.current = () => { over(); done() }
        on.addEventListener('abort', stop, { once: true })
        setRests(true)
      }),
    }
    playEffect({ kind: 'bell' })
    const silence = hearDry()
    try { await wait(450, signal); await bout(calls.length, createCalls(repertoire, Math.random), createHands(items.map(({ words }) => words.length), PUNCHES.length, latest.current.choices.hands === 'change'), tools, signal) } finally { silence() }
    playEffect({ kind: 'bell' })
    setScene(null)
  }, [insist, present, scope.variety, sounds, stage, trained])
  const wake = useCallback(() => awake.current?.(), [])
  return { scene, thrown, fault, setFault, rests, wake, run }
}
