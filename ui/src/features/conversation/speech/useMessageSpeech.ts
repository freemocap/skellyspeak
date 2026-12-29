import { logDiagnostic } from '../../../platform/diagnostics/log'
import { errorDetails, errorMessage } from '../../../platform/diagnostics/error-details'
import { useCallback, useEffect, useRef, useState } from 'react'
import { readMessageAudio } from '../../../platform/ipc/message-speech'
import type { ConversationSnapshot, SpeechAudioState, TalkAnswered } from '../../../generated/contracts'
import { noteAnswerMoments, type AnswerMoments } from '../../../platform/ipc/answer-moments'
import { onTalkAnswered } from '../../../platform/ipc/talk-answered'
import { executeAction } from '../../../platform/ipc/workspace'
import { noteFault, reportFault } from '../../../platform/diagnostics/faults'
import { interruptSpeech, speechPlaybackPermit } from '../../../platform/audio/speech'
import { createSpeechStreamPlayer, type SpeechStreamPlayer } from '../../../platform/audio/speech-stream-player'
import { playSpeechAudio, type PlaybackHandle } from '../../../platform/audio/speech-player'

/** The core answers as soon as there is something new, or after a while with nothing. */
const rest = () => new Promise(resolve => setTimeout(resolve, 80))

export interface MessageAudio {
  sessionId: string
  audio: Extract<SpeechAudioState, { status: 'ready' }>
}

/** What was told of an answer before the talk itself brought it. */
interface Told { text?: string; turnId?: string; received: number }

/** Snapshot observation reads audio only; generation is exclusive to explicit replay. An answer is told before the talk
 * brings it, and its voice is asked for right then. Whoever is `nearby` when their talk closes finishes speaking. */
export function useMessageSpeech(snapshot: ConversationSnapshot | null, conversationId: string | null, enabled: boolean, active: boolean, rate = 1, volume = 1, suspended = false, nearby = false) {
  const playback = useRef({ rate, volume }); playback.current = { rate, volume }
  const latest = useRef(snapshot); latest.current = snapshot
  const generation = useRef(0)
  const current = useRef<{ messageId: string; operationId: string | null; sessionId: string; complete?: boolean; stop?: () => void } | null>(null)
  const [messageId, setMessageId] = useState<string | null>(null)
  const [phase, setPhase] = useState<'idle' | 'preparing' | 'buffering' | 'playing'>('idle')
  const [retained, setRetained] = useState<MessageAudio | null>(null)
  const [time, setTime] = useState(0)
  const playerRef = useRef<PlaybackHandle | null>(null)
  const duration = useRef(0)
  const [failure, setFailure] = useState<{ messageId: string; text: string; details: unknown } | null>(null)
  const near = active || nearby
  const baseline = useRef<{ conversation: string; messages: Set<string>; eligible: Set<string>; operations: Set<string> } | null>(null)
  const moments = useRef<AnswerMoments | null>(null)

  const noteMoments = useCallback((playing: number | null) => {
    if (moments.current) noteAnswerMoments(moments.current, playing)
    moments.current = null
  }, [])
  const cancelOperation = useCallback((sessionId: string, operationId: string) => {
    void executeAction({ sessionId }, { kind: 'cancelMessageSpeech', operationId })
      .catch(error => reportFault('Stopping speech', error))
  }, [])
  const stop = useCallback(() => {
    generation.current++
    noteMoments(null)
    const previous = current.current
    current.current = null
    previous?.stop?.()
    playerRef.current = null
    if (previous?.operationId && !previous.complete) cancelOperation(previous.sessionId, previous.operationId)
    baseline.current?.eligible.clear()
    setMessageId(null)
    setPhase('idle')
  }, [cancelOperation, noteMoments])

  useEffect(() => {
    baseline.current = null
    setFailure(null)
    setRetained(null); setTime(0)
  }, [conversationId, active])
  useEffect(() => stop, [conversationId, stop])
  useEffect(() => { if (!near) stop() }, [near, stop])

  useEffect(() => { if (!enabled || suspended) stop() }, [enabled, suspended, stop])
  useEffect(() => { playerRef.current?.setRate(rate) }, [rate])
  useEffect(() => { playerRef.current?.setVolume(volume) }, [volume])

  const consume = useCallback(async (scope: number, permit: object, sessionId: string, operationId: string, sourceId: string, startSeconds = 0, text?: string) => {
    let stream: SpeechStreamPlayer | null = null
    let streamPlaying = false
    let cursor: { sampleOffset: number; executionId: string } | undefined
    const finish = () => {
      if (scope === generation.current) {
        void logDiagnostic('speech', null, undefined, 'ui_event', 'info', { eventName: 'speech_finished' })
        noteMoments(null)
        const previous = current.current
        generation.current++
        current.current = null; playerRef.current = null; setMessageId(null); setPhase('idle')
        if (previous?.operationId && !previous.complete) cancelOperation(previous.sessionId, previous.operationId)
      }
    }
    const failed = (error: unknown) => {
      if (scope === generation.current) { setFailure({ messageId: sourceId, text: errorMessage(error), details: errorDetails(error) }); noteFault('Speech playback', error); finish() }
    }
    const observer = {
      sourceText: text ?? latest.current?.messages.find(message => message.id === sourceId)?.text,
      startSeconds,
      onReady: (handle: PlaybackHandle | null) => { if (scope === generation.current) playerRef.current = handle },
      onPlaying: (playing: boolean) => { if (playing && !streamPlaying && scope === generation.current) { void logDiagnostic('speech', null, undefined, 'ui_event', 'info', { eventName: 'speech_playing' }); noteMoments(performance.now()) } streamPlaying = playing; if (scope === generation.current && current.current?.messageId === sourceId) setPhase(playing ? 'playing' : stream ? 'buffering' : 'preparing') },
      onTime: (seconds: number, total: number) => { if (scope === generation.current) { duration.current = total; setTime(seconds) } },
    }
    while (scope === generation.current) {
      const audio = await readMessageAudio(sessionId, operationId, cursor)
      if (scope !== generation.current) return
      if (speechPlaybackPermit() !== permit) { void logDiagnostic('speech', null, undefined, 'ui_event', 'info', { eventName: 'speech_suppressed' }); stop(); return }
      if (audio.operationId !== operationId || audio.messageId !== sourceId) throw new Error('Speech does not belong to this reply.')
      if (audio.status === 'streaming') {
        if (cursor && cursor.executionId !== audio.executionId) throw new Error('Speech execution changed during playback.')
        if (audio.sampleOffset !== (cursor?.sampleOffset ?? 0)) throw new Error('Speech stream arrived out of order.')
        if (!stream) {
          stream = createSpeechStreamPlayer(finish, failed, playback.current.rate, playback.current.volume, observer)
          current.current = { messageId: sourceId, operationId, sessionId, stop: stream.stop }
          await stream.play()
          if (scope !== generation.current) { stream.stop(); return }
        }
        const hasSamples = audio.audioBase64.length > 0
        cursor = { sampleOffset: hasSamples ? stream.append(audio.audioBase64, audio.sampleOffset, audio.alignment, audio.delivery) : audio.sampleOffset, executionId: audio.executionId }
        if (hasSamples && !streamPlaying) setPhase('buffering')
        if (!hasSamples) await rest()
        continue
      }
      if (audio.status === 'pending') { await rest(); continue }
      if (audio.status === 'unavailable') {
        if (current.current) current.current.complete = true
        throw { message: audio.message, code: audio.reason, diagnostics: { ...audio.diagnostics as object, operationId, attemptId: audio.attemptId } }
      }
      setRetained({ sessionId, audio })
      if (current.current) current.current.complete = true
      if (stream) { stream.finish(audio); return }
      setTime(startSeconds)
      const player = playSpeechAudio(audio, finish, failed, playback.current.rate, playback.current.volume, observer)
      current.current = { messageId: sourceId, operationId, sessionId, complete: true, stop: player.stop }
      await player.play()
      return
    }
  }, [stop, cancelOperation, noteMoments])

  const start = useCallback(async (sourceId: string, operationId?: string, startSeconds = 0, told?: Told) => {
    const state = latest.current
    const permit = interruptSpeech()
    if (!permit || !state || state.conversationId !== conversationId || !near) {
      void logDiagnostic('speech', null, undefined, 'ui_event', 'info', { eventName: 'speech_suppressed' })
      return
    }
    void logDiagnostic('speech', null, undefined, 'ui_event', 'info', { eventName: 'speech_requested' })
    stop()
    const scope = generation.current
    moments.current = told?.turnId ? { turnId: told.turnId, received: told.received, asked: performance.now() } : null
    current.current = { messageId: sourceId, operationId: operationId ?? null, sessionId: state.sessionId }
    setMessageId(sourceId); setPhase('preparing'); setFailure(null)
    try {
      if (!operationId) {
        const receipt = await executeAction(state, { kind: 'requestMessageSpeech', messageId: sourceId })
        if (!receipt.entityId) throw new Error('Speech operation was not returned.')
        operationId = receipt.entityId
        if (scope !== generation.current) { cancelOperation(state.sessionId, operationId); return }
        current.current = { messageId: sourceId, operationId, sessionId: state.sessionId }
      }
      if (speechPlaybackPermit() !== permit) { void logDiagnostic('speech', null, undefined, 'ui_event', 'info', { eventName: 'speech_suppressed' }); stop(); return }
      await consume(scope, permit, state.sessionId, operationId, sourceId, startSeconds, told?.text)
    } catch (error) {
      if (scope === generation.current) { stop(); setFailure({ messageId: sourceId, text: errorMessage(error), details: errorDetails(error) }); noteFault('Speech', error) }
    }
  }, [near, conversationId, stop, consume, cancelOperation])

  const hear = useRef<(answer: TalkAnswered) => void>(() => {})
  hear.current = ({ sessionId, conversationId: talk, turnId, messageId: answer, text, speechOperationId: operation }) => {
    const seen = baseline.current
    // Whatever cannot be said right now waits for the talk to bring it.
    if (!seen || seen.conversation !== talk || talk !== conversationId || latest.current?.sessionId !== sessionId || !enabled || !near || suspended) return
    if (!operation || seen.messages.has(answer) || seen.operations.has(operation)) return
    seen.messages.add(answer); seen.operations.add(operation)
    void start(answer, operation, 0, { text, turnId, received: performance.now() })
  }
  useEffect(() => {
    let gone = false, unlisten: (() => void) | undefined
    void onTalkAnswered(answer => hear.current(answer)).then(ends => { if (gone) ends(); else unlisten = ends }, error => reportFault('Speech', error))
    return () => { gone = true; unlisten?.() }
  }, [])

  useEffect(() => {
    if (!snapshot || snapshot.conversationId !== conversationId) return
    const messages = snapshot.messages.filter(item => item.role === 'assistant' && !item.replacedBy)
    if (current.current && snapshot.messages.some(item => item.id === current.current?.messageId && item.replacedBy)) stop()
    const operations = snapshot.turns.filter(turn => !turn.replacedBy).flatMap(turn => turn.speech ? [{ ...turn.speech, turnId: turn.id }] : [])
    if (!baseline.current || baseline.current.conversation !== conversationId) {
      baseline.current = { conversation: conversationId, messages: new Set(messages.map(item => item.id)), eligible: new Set(), operations: new Set(operations.filter(item => item.sourceMessageId).map(item => item.id)) }
      return
    }
    const seen = baseline.current
    for (const item of messages) {
      if (!seen.messages.has(item.id) && enabled && near) seen.eligible.add(item.id)
      seen.messages.add(item.id)
    }
    if (!enabled || !near) seen.eligible.clear()
    // Keep newly arriving replies eligible while capture/transcription blocks playback.
    // Disabling Read aloud or leaving still discards them; resuming does not replay history.
    if (suspended) return
    for (const operation of operations) {
      if (seen.operations.has(operation.id) || !operation.sourceMessageId) continue
      seen.operations.add(operation.id)
      if (!seen.eligible.delete(operation.sourceMessageId) || current.current?.messageId === operation.sourceMessageId) continue
      void start(operation.sourceMessageId, operation.id, 0, { turnId: operation.turnId, received: performance.now() })
    }
  }, [snapshot, conversationId, enabled, active, near, suspended, start, stop])

  const toggle = useCallback((sourceId: string) => {
    if (current.current?.messageId === sourceId) stop()
    else void start(sourceId)
  }, [start, stop])
  const seek = (sourceId: string, seconds: number) => {
    if (retained?.audio.messageId !== sourceId || !Number.isFinite(seconds)) return
    setTime(seconds)
    if (current.current?.messageId === sourceId) playerRef.current?.seek(seconds)
  }
  const resume = (sourceId: string) => {
    if (current.current?.messageId === sourceId) stop()
    else if (retained?.audio.messageId === sourceId) void start(sourceId, retained.audio.operationId, time < duration.current ? time : 0)
    else void start(sourceId)
  }
  return { messageId, phase, failure, stop, toggle, retained, time, seek, resume }
}
