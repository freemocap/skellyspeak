import { useCallback, useMemo, useRef } from 'react'
import type { AudioInspection, GymLineView, SpeechAudio, VillageView } from '../../../generated/contracts'
import { noteFault } from '../../../platform/diagnostics/faults'
import { drillAttemptAudio, drillAttempts, inspectDrillAudio } from '../../../platform/ipc/drill'
import { gymLineVoice } from '../../../platform/ipc/gym'
import { readSelection } from '../../../platform/ipc/reading'
import { left } from '../going'
import { sound } from './pictures'

/** A recording, and what was measured of it. */
export interface Sounded { audio: SpeechAudio; seen: AudioInspection }

/** Somebody's voice, and what the learner has said, with everything that can be seen of either. Each voice is asked for once,
 * unless that has failed. */
export function useSounds({ village, explanation, explanationVariety }: { village: VillageView; explanation: string; explanationVariety: string | null }) {
  const voices = useRef(new Map<string, Promise<SpeechAudio>>()), targets = useRef(new Map<string, Promise<Sounded>>())
  const forever = useRef(new AbortController().signal)

  /** The voice from the talk, and where that is gone, or there never was one, the line read aloud. */
  const voiceOf = useCallback((line: GymLineView): Promise<SpeechAudio> => {
    const known = voices.current.get(line.itemId)
    if (known) return known
    const asked = (async () => {
      const said = await gymLineVoice(line.itemId).catch((error: unknown) => { noteFault('Gym voice', error); return null })
      if (said) return said
      const read = await readSelection({ language: village.languageId, variety: line.varietyId, explanation, explanationVariety, text: line.text, aid: 'speech', ...(line.who ? { voice: line.who.voice } : {}) }, forever.current)
      if (!read.audioBase64) throw new Error('The speech service returned no audio.')
      return { audioBase64: read.audioBase64, alignment: read.audioAlignment }
    })()
    voices.current.set(line.itemId, asked)
    asked.catch(() => voices.current.delete(line.itemId))
    return asked
  }, [explanation, explanationVariety, village.languageId])

  const targetOf = useCallback((line: GymLineView): Promise<Sounded> => {
    const known = targets.current.get(line.itemId)
    if (known) return known
    const asked = voiceOf(line).then(async audio => ({ audio, seen: sound(await inspectDrillAudio(line.itemId, audio.audioBase64, { speechAlignment: audio.alignment })) }))
    targets.current.set(line.itemId, asked)
    asked.catch((error: unknown) => { targets.current.delete(line.itemId); if (!left(error)) noteFault('Gym voice', error) })
    return asked
  }, [voiceOf])

  /** What was said into a recording of a card, or null where that was not kept. */
  const takeOf = useCallback(async (itemId: string, recordingId: string): Promise<Sounded | null> => {
    const { attempts } = await drillAttempts(itemId), attempt = attempts.find(({ transcriptionAttemptId }) => transcriptionAttemptId === recordingId)
    if (!attempt || attempt.audioBytes === null || attempt.audioPrunedAt !== null) return null
    const audioBase64 = await drillAttemptAudio(attempt.id)
    return { audio: { audioBase64, alignment: null }, seen: sound(await inspectDrillAudio(itemId, audioBase64, { attemptId: attempt.id })) }
  }, [])

  return useMemo(() => ({ voiceOf, targetOf, takeOf }), [voiceOf, targetOf, takeOf])
}
