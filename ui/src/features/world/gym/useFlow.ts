import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { CONTINUOUS_RECORDING_POLICY, type ListeningMode, type ListeningSettings, type ListeningTake, type RecordingOwner } from '../../../generated/contracts'
import { useMicRecorder } from '../../../platform/audio/useMicRecorder'
import { wait } from '../going'

/** Several things are said one after the other, and the microphone stays on for all of them. Each of them is told as soon as it is
 * over, and once more when it was understood, which may be in another order. The app itself says nothing meanwhile, or the
 * microphone would hear it. */

export interface Flowing {
  /** Something was said, from here to there, in seconds since the microphone went on. */
  onCut: (take: ListeningTake) => void
  /** It was understood as this, or not at all. */
  onHeard: (take: ListeningTake) => void
}

const FLOW = 'flow' satisfies ListeningMode
const LOOK_MS = 25
/** So long whatever was said last has to be understood, once the microphone is off. */
const LAST_MS = 6000
/** A microphone that has said nothing for so long will not go on any more. */
const STARTS_MS = 12_000
/** Somebody who thinks for so long is not gone yet. */
const PATIENCE_MS = 60_000

export function useFlow(flowing: Flowing) {
  const [asked, setAsked] = useState<{ itemId: string; pauseMs: number } | null>(null)
  const owner = useMemo<RecordingOwner | null>(() => asked && { kind: 'drillItem', id: asked.itemId }, [asked?.itemId]) // eslint-disable-line react-hooks/exhaustive-deps
  const { defaultThresholdDb: thresholdDb, minTakeOptionsMs: [minTakeMs] } = CONTINUOUS_RECORDING_POLICY
  const listening: ListeningSettings = { pauseMs: asked?.pauseMs ?? 400, silenceTimeoutMs: PATIENCE_MS, thresholdDb, minTakeMs }
  const mic = useMicRecorder({ owner, onTranscribe: () => {}, listening, captureMode: FLOW })
  /** Whose recording it would be by now. The recorder has to know that first, or it takes it for somebody else's and lets go of it. */
  const now = useRef(mic), latest = useRef(flowing), belongs = useRef(asked)
  now.current = mic; latest.current = flowing
  useEffect(() => { belongs.current = asked }, [asked])
  const told = useRef(new Map<string, 'cut' | 'heard'>())
  const takes = mic.listeningStatus?.takes
  useEffect(() => {
    for (const take of takes ?? []) {
      const known = told.current.get(take.recordingId)
      if (!known) { told.current.set(take.recordingId, 'cut'); latest.current.onCut(take) }
      if (known !== 'heard' && (take.state === 'completed' || take.state === 'failed')) { told.current.set(take.recordingId, 'heard'); latest.current.onHeard(take) }
    }
  }, [takes])

  /** Puts the microphone on for a card, and is done when it hears. */
  const start = useCallback(async (itemId: string, pauseMs: number, signal: AbortSignal) => {
    told.current = new Map()
    const wanted = { itemId, pauseMs }, until = performance.now() + STARTS_MS
    setAsked(wanted)
    // That can take a while where a lot is going on, and whatever went on before has to be over.
    while (belongs.current !== wanted || now.current.starting || now.current.recording) await wait(LOOK_MS, signal)
    const before = now.current.failure
    void now.current.toggleMic()
    signal.addEventListener('abort', () => now.current.cancel(), { once: true })
    for (;;) {
      await wait(LOOK_MS, signal)
      const { recording, failure } = now.current
      if (recording) return
      if (failure !== null && failure !== before) throw failure
      if (performance.now() > until) { now.current.cancel(); throw new Error('The microphone did not start.') }
    }
  }, [])
  /** Puts it off, and is done when all that was said is understood, as far as it will be. */
  const stop = useCallback(async (signal: AbortSignal) => {
    if (now.current.recording) await now.current.stopMic()
    for (const until = performance.now() + LAST_MS; performance.now() < until;) {
      await wait(LOOK_MS * 2, signal)
      const { recording, transcribing } = now.current
      if (!recording && !transcribing) return
    }
    // Whatever is not understood by now is not waited for, and must not hold up what is said next.
    now.current.cancel()
  }, [])
  /** For how long it has been on, in seconds. */
  const seconds = useCallback(() => now.current.spectrum.get()?.endSeconds ?? 0, [])
  return useMemo(() => ({ mic, start, stop, seconds, now }), [mic, start, stop, seconds])
}
