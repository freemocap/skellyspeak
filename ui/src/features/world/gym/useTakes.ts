import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { VoiceMode } from '../../../components/media/VoicePanel'
import { CONTINUOUS_RECORDING_POLICY, type ListeningSettings, type RecordingOwner } from '../../../generated/contracts'
import { useMicRecorder } from '../../../platform/audio/useMicRecorder'
import type { Take } from './round'

/** So long the microphone waits for somebody to begin. After that it is off until it is pressed. */
const PATIENCE_MS = 30_000

/** One take of one card at a time. By itself the microphone goes on when it is somebody's turn and off at the pause after
 * they have spoken, which is as long as they are asked for. Those who would rather press it say so in its settings, as
 * everywhere else. */
export function useTakes(mode: VoiceMode) {
  const [asked, setAsked] = useState<{ itemId: string; pauseMs: number } | null>(null)
  const waiting = useRef<((take: Take | null) => void) | null>(null)
  /** A take is only used once: whoever is asked again says it again. */
  const used = useRef(new Set<string>())
  const owner = useMemo<RecordingOwner | null>(() => asked && { kind: 'drillItem', id: asked.itemId }, [asked?.itemId])
  const byItself = mode === 'auto'
  const { pauseOptionsMs: [shortest], longestPauseMs, defaultThresholdDb: thresholdDb, defaultMinTakeMs: minTakeMs } = CONTINUOUS_RECORDING_POLICY
  const listening: ListeningSettings = { pauseMs: Math.round(Math.max(shortest, Math.min(longestPauseMs, asked?.pauseMs ?? 1000))), silenceTimeoutMs: PATIENCE_MS, thresholdDb, minTakeMs }
  const mic = useMicRecorder({ owner, onTranscribe: () => {}, ...(byItself ? { listening, captureMode: 'once' as const } : {}) })
  const now = useRef(mic)
  now.current = mic

  const settle = useCallback((take: Take | null) => {
    const done = waiting.current
    waiting.current = null
    done?.(take)
  }, [])
  const heard = byItself ? mic.listeningStatus?.takes.find(take => take.state === 'completed') : mic.lastTake
  const id = heard?.recordingId, text = heard?.text ?? ''
  useEffect(() => {
    if (!id || used.current.has(id) || !waiting.current) return
    used.current.add(id)
    settle({ recordingId: id, text })
  }, [id, text, settle])

  // Its turn has come: the microphone goes on, once it belongs to the card.
  useEffect(() => { if (asked && byItself && waiting.current) void now.current.toggleMic() }, [asked, byItself])

  /** Waits for a take of a card whose turn it is, with so much time to think. Null comes back when somebody goes on without. */
  const take = useCallback((itemId: string, pauseMs: number, signal: AbortSignal) => new Promise<Take | null>((done, gone) => {
    signal.throwIfAborted()
    const left = () => { waiting.current = null; now.current.cancel(); setAsked(null); gone(signal.reason) }
    signal.addEventListener('abort', left, { once: true })
    waiting.current = result => { signal.removeEventListener('abort', left); done(result) }
    setAsked({ itemId, pauseMs })
  }), [])
  /** Goes on without a take. */
  const skip = useCallback(() => { now.current.cancel(); settle(null) }, [settle])
  const close = useCallback(() => now.current.cancel(), [])
  /** Opens the microphone, or ends the take that is being recorded. */
  const press = useCallback(() => { if (waiting.current) void now.current.toggleMic() }, [])
  const waits = useCallback(() => waiting.current !== null, [])
  return { mic, take, skip, close, press, waits, itemId: asked?.itemId ?? null }
}
