import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { VoiceMode } from '../../../components/media/VoicePanel'
import { CONTINUOUS_RECORDING_POLICY, type ListeningSettings, type RecordingOwner } from '../../../generated/contracts'
import { useMicRecorder } from '../../../platform/audio/useMicRecorder'
import { BACK_MS, type Presence } from '../going'
import type { Take } from './round'

/** So long the microphone waits for somebody to begin. After that it is off until it is pressed. */
const PATIENCE_MS = 30_000
/** So long it is quiet before it goes on again, so that the end of somebody's voice is not in it. */
const QUIET_MS = 200

/** How a take is to be made. */
export interface Asked {
  itemId: string
  /** So much quiet ends it. */
  pauseMs: number
  /** Whoever says nothing for so long has let it go by. Without this the microphone waits for a press after a while. */
  patienceMs?: number
  /** They are not asked to press anything for it to begin, also if they end it with a press. */
  opens?: boolean
}

/** One take of one card at a time. By itself the microphone goes on when it is somebody's turn and off at the pause after
 * they have spoken, which is as long as they are asked for. Those who would rather press it say so in its settings, as
 * everywhere else. Nobody is recorded while they are somewhere else or read something: it goes off then, and on again once
 * they are back. */
export function useTakes(mode: VoiceMode, present: Presence) {
  const [asked, setAsked] = useState<Asked | null>(null)
  const waiting = useRef<((take: Take | null) => void) | null>(null)
  /** It is to go on as soon as somebody is there, and it has been quiet since then. */
  const resumes = useRef(false), since = useRef(0)
  const before = useRef<{ status: unknown; failure: unknown }>({ status: null, failure: null })
  /** Told as soon as the microphone has all of it, before anybody has understood it. */
  const cut = useRef<(() => void) | null>(null)
  /** A take is only used once: whoever is asked again says it again. */
  const used = useRef(new Set<string>())
  const owner = useMemo<RecordingOwner | null>(() => asked && { kind: 'drillItem', id: asked.itemId }, [asked?.itemId])
  const byItself = mode === 'auto'
  const { pauseOptionsMs: [shortest], longestPauseMs, defaultThresholdDb: thresholdDb, defaultMinTakeMs: minTakeMs } = CONTINUOUS_RECORDING_POLICY
  const listening: ListeningSettings = { pauseMs: Math.round(Math.max(shortest, Math.min(longestPauseMs, asked?.pauseMs ?? 1000))), silenceTimeoutMs: asked?.patienceMs ?? PATIENCE_MS, thresholdDb, minTakeMs }
  const mic = useMicRecorder({ owner, onTranscribe: () => {}, ...(byItself ? { listening, captureMode: 'once' as const } : {}) })
  const now = useRef(mic)
  now.current = mic

  const settle = useCallback((take: Take | null) => {
    const done = waiting.current
    waiting.current = null; cut.current = null
    done?.(take)
  }, [])
  const made = byItself ? mic.listeningStatus?.takes[0]?.recordingId : mic.pendingRecordings.at(-1)?.recordingId
  useEffect(() => { if (made && !used.current.has(made) && waiting.current) { cut.current?.(); cut.current = null } }, [made])
  // Nothing was said for as long as somebody has patience, or it could not be recorded or understood. What is left of the take
  // before says nothing about this one.
  const { listeningStatus: status, failure } = mic, still = !mic.recording && !mic.starting && !mic.transcribing
  useEffect(() => {
    if (asked?.patienceMs === undefined || !waiting.current || !still || resumes.current || !present.here()) return
    const { status: old, failure: trouble } = before.current
    if ((byItself && status !== old && status?.listening === false && status.takes.length === 0) || (failure !== null && failure !== trouble)) settle(null)
  }, [asked, byItself, status, failure, still, present, settle])
  const heard = byItself ? mic.listeningStatus?.takes.find(take => take.state === 'completed') : mic.lastTake
  const id = heard?.recordingId, text = heard?.text ?? ''
  useEffect(() => {
    if (!id || used.current.has(id) || !waiting.current) return
    used.current.add(id)
    settle({ recordingId: id, text })
  }, [id, text, settle])

  // Its turn has come: the microphone goes on, once it belongs to the card.
  useEffect(() => {
    if (!asked || !waiting.current || !(byItself || (asked.opens && mode === 'tap'))) return
    if (present.here()) void now.current.toggleMic(); else resumes.current = true
  }, [asked, byItself, mode, present])
  useEffect(() => {
    if (!asked) return
    const timer = setInterval(() => {
      const { recording, starting, toggleMic, cancel } = now.current
      if (!present.here()) { since.current = performance.now(); if (recording || starting) { resumes.current = mode !== 'hold'; cancel() } return }
      if (!resumes.current || starting || performance.now() - since.current < QUIET_MS) return
      resumes.current = false
      if (waiting.current && !recording) void toggleMic()
    }, BACK_MS)
    return () => clearInterval(timer)
  }, [asked, mode, present])

  /** Waits for a take of a card whose turn it is. Null comes back when somebody goes on without. `onCut` is told when they have
   * said it, which is a moment before it is understood. */
  const take = useCallback((how: Asked, signal: AbortSignal, onCut?: () => void) => new Promise<Take | null>((done, gone) => {
    signal.throwIfAborted()
    const left = () => { waiting.current = null; cut.current = null; now.current.cancel(); setAsked(null); gone(signal.reason) }
    signal.addEventListener('abort', left, { once: true })
    waiting.current = result => { signal.removeEventListener('abort', left); done(result) }
    resumes.current = false
    cut.current = onCut ?? null
    before.current = { status: now.current.listeningStatus, failure: now.current.failure }
    setAsked({ ...how })
  }), [])
  /** They seem to have said all of it, so that less quiet is enough now. */
  const hurry = useCallback((pauseMs: number) => {
    const { listeningStatus: status, recording, tune } = now.current
    if (recording && status?.listening && status.settings.pauseMs > pauseMs) tune({ ...status.settings, pauseMs })
  }, [])
  /** Whether what was said before is still being understood. Nothing new can be recorded until then. */
  const busy = useCallback(() => waiting.current !== null || now.current.transcribing || now.current.recording || now.current.starting, [])
  /** Goes on without a take. */
  const skip = useCallback(() => { now.current.cancel(); settle(null) }, [settle])
  /** Puts the microphone off. What was said already is still understood. */
  const close = useCallback(() => { const { recording, starting, cancel } = now.current; if (recording || starting) cancel() }, [])
  /** Puts it on again after that, as soon as somebody is there. */
  const resume = useCallback(() => { if (waiting.current) { resumes.current = true; since.current = performance.now() } }, [])
  /** Opens the microphone, or ends the take that is being recorded. */
  const press = useCallback(() => { if (waiting.current) void now.current.toggleMic() }, [])
  const waits = useCallback(() => waiting.current !== null, [])
  return { mic, take, hurry, busy, skip, close, resume, press, waits, itemId: asked?.itemId ?? null }
}
