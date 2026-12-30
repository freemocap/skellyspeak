import { useCallback, useMemo, useRef } from 'react'
import type { AudioInspection, GymLineView, SpeechAudio, VillageView } from '../../../generated/contracts'
import { noteFault } from '../../../platform/diagnostics/faults'
import { friendlyError } from '../../../platform/diagnostics/friendly-error'
import { drillAttemptAudio, drillAttempts, inspectDrillAudio } from '../../../platform/ipc/drill'
import { gymLineVoice } from '../../../platform/ipc/gym'
import { readSelection } from '../../../platform/ipc/reading'
import { left, queue, wait } from '../going'
import { sound } from '../gym/pictures'

/** The service that reads aloud answers three at a time and refuses a fourth, and one place is left for what is wanted at once. */
const aloud = queue(2)
/** So many takes of a card are looked through for one of them. In a long bout all of them belong to the same card. */
const TAKES = 100
/** Whoever is too busy to read something aloud is asked once more after so long. Nothing was made the first time, so nothing is paid twice. */
const BUSY_MS = 1200

/** A recording, and what was measured of it. */
export interface Sounded { audio: SpeechAudio; seen: AudioInspection }

/** Somebody's voice, and what the learner has said, with everything that can be seen of either. Each voice is asked for once,
 * unless that has failed. */
export function useSounds({ village, explanation, explanationVariety }: { village: VillageView; explanation: string; explanationVariety: string | null }) {
  const voices = useRef(new Map<string, Promise<SpeechAudio>>()), targets = useRef(new Map<string, Promise<Sounded>>()), texts = useRef(new Map<string, Promise<SpeechAudio>>())
  const forever = useRef(new AbortController().signal)

  /** Any text read aloud, in the voice of whoever has said it or in the app's own. It is asked for once. */
  const readAloud = useCallback((text: string, variety: string, voice?: string): Promise<SpeechAudio> => {
    const name = JSON.stringify([text, variety, voice]), known = texts.current.get(name)
    if (known) return known
    const asked = aloud(async () => {
      const reads = () => readSelection({ language: village.languageId, variety, explanation, explanationVariety, text, aid: 'speech', ...(voice ? { voice } : {}) }, forever.current)
      const read = await reads().catch(async (error: unknown) => {
        if (friendlyError(error, Date.now()).kind !== 'busy') throw error
        await wait(BUSY_MS, forever.current)
        return await reads()
      })
      if (!read.audioBase64) throw new Error('The speech service returned no audio.')
      return { audioBase64: read.audioBase64, alignment: read.audioAlignment }
    })
    texts.current.set(name, asked)
    asked.catch(() => texts.current.delete(name))
    return asked
  }, [explanation, explanationVariety, village.languageId])

  /** The voice from the talk, and where that is gone, or there never was one, the line read aloud. */
  const voiceOf = useCallback((line: Pick<GymLineView, 'itemId' | 'text' | 'varietyId' | 'who'>): Promise<SpeechAudio> => {
    const known = voices.current.get(line.itemId)
    if (known) return known
    const asked = (async () => {
      const said = await gymLineVoice(line.itemId).catch((error: unknown) => { noteFault('Voice in a game', error); return null })
      return said ?? await readAloud(line.text, line.varietyId, line.who?.voice)
    })()
    voices.current.set(line.itemId, asked)
    asked.catch(() => voices.current.delete(line.itemId))
    return asked
  }, [readAloud])

  const targetOf = useCallback((line: GymLineView): Promise<Sounded> => {
    const known = targets.current.get(line.itemId)
    if (known) return known
    const asked = voiceOf(line).then(async audio => ({ audio, seen: sound(await inspectDrillAudio(line.itemId, audio.audioBase64, { speechAlignment: audio.alignment })) }))
    targets.current.set(line.itemId, asked)
    asked.catch((error: unknown) => { targets.current.delete(line.itemId); if (!left(error)) noteFault('Voice in a game', error) })
    return asked
  }, [voiceOf])

  /** What a voice looks like for a line that has no card yet, as nobody has said it so far. `itemId` is the card that it belongs to
   * meanwhile. */
  const lookOf = useCallback(async (line: GymLineView, itemId: string): Promise<Sounded> => { const audio = await voiceOf(line); return { audio, seen: sound(await inspectDrillAudio(itemId, audio.audioBase64)) } }, [voiceOf])

  /** What was said into a recording of a card, or null where that was not kept. */
  const takeOf = useCallback(async (itemId: string, recordingId: string): Promise<Sounded | null> => {
    const { attempts } = await drillAttempts(itemId, null, TAKES), attempt = attempts.find(({ transcriptionAttemptId }) => transcriptionAttemptId === recordingId)
    if (!attempt || attempt.audioBytes === null || attempt.audioPrunedAt !== null) return null
    const audioBase64 = await drillAttemptAudio(attempt.id)
    return { audio: { audioBase64, alignment: null }, seen: sound(await inspectDrillAudio(itemId, audioBase64, { attemptId: attempt.id })) }
  }, [])

  return useMemo(() => ({ readAloud, voiceOf, targetOf, lookOf, takeOf }), [readAloud, voiceOf, targetOf, lookOf, takeOf])
}
