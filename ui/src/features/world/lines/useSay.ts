import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type Dispatch, type SetStateAction } from 'react'
import type { MessagePlay } from '../../../components/reading/MessageTools'
import type { GymLineView, SpeechAudio } from '../../../generated/contracts'
import { replaySelectionAudio } from '../../../platform/audio/reading-speech'
import { microphoneHeld, onVoices } from '../../../platform/audio/speech'
import { noteFault } from '../../../platform/diagnostics/faults'
import { gone, left, orGone, under, wait, type Presence } from '../going'
import type { useSounds } from './useSounds'

/** A line that can be heard: one that is boxed with or lifted, or one that somebody could still take. */
type Heard = Pick<GymLineView, 'text' | 'varietyId' | 'who'> & { itemId?: string }
const nameOf = ({ itemId, text, varietyId }: Heard) => itemId ?? JSON.stringify([text, varietyId])

/** Says lines in their voices, one at a time: whoever asks for another one ends the one before, and nothing is said into an open
 * microphone. */
export function useSay({ sounds, present, loudness, onError, onSpeak }: {
  sounds: ReturnType<typeof useSounds>
  /** Where a game says something by itself, it waits for somebody to be there. */
  present?: Presence
  loudness: { rate: number; volume: number }
  /** Where it stands that somebody could not be heard. That goes as soon as somebody is heard again. */
  onError: Dispatch<SetStateAction<unknown>>
  onSpeak?: (on: boolean) => void
}) {
  /** What is heard now, and what is on its way. */
  const [speaking, setSpeaking] = useState<string | null>(null)
  const [coming, setComing] = useState<string | null>(null)
  const recording = useSyncExternalStore(onVoices, microphoneHeld, () => false)
  const voice = useRef<AbortController | null>(null), trouble = useRef<unknown>(null)
  const latest = useRef({ loudness, onError, onSpeak })
  latest.current = { loudness, onError, onSpeak }
  const stop = useCallback(() => voice.current?.abort(gone()), [])
  useEffect(() => stop, [stop])

  /** Says a line. False comes back where that did not work, and true also where somebody has gone on. */
  const say = useCallback(async (line: Heard, signal: AbortSignal = new AbortController().signal): Promise<boolean> => {
    voice.current?.abort(gone())
    const own = under(signal), name = nameOf(line)
    voice.current = own
    setComing(name)
    try {
      const audio: SpeechAudio = await orGone(line.itemId ? sounds.voiceOf({ ...line, itemId: line.itemId }) : sounds.readAloud(line.text, line.varietyId, line.who?.voice), own.signal)
      await present?.back(own.signal)
      while (microphoneHeld()) await wait(30, own.signal)
      const { rate, volume } = latest.current.loudness
      await replaySelectionAudio(audio.audioBase64, own.signal, () => {
        setComing(null); setSpeaking(name); latest.current.onSpeak?.(true)
        const { current: old } = trouble
        if (old !== null) { trouble.current = null; latest.current.onError((known: unknown) => known === old ? null : known) }
      }, rate, volume, { sourceText: line.text }, audio.alignment)
      return true
    } catch (error) {
      if (left(error)) return true
      noteFault('Voice in a game', error); trouble.current = error; latest.current.onError(error)
      return false
    } finally {
      own.abort()
      if (voice.current === own) { voice.current = null; setComing(null); setSpeaking(null); latest.current.onSpeak?.(false) }
    }
  }, [present, sounds])

  /** The key for the voice of a line, wherever that stands. */
  const of = useCallback((line: Heard): MessagePlay => {
    const name = nameOf(line), playing = speaking === name, preparing = coming === name
    return { playing, preparing, disabled: recording, onToggle: () => { if (playing || preparing) stop(); else void say(line) } }
  }, [say, stop, speaking, coming, recording])
  return useMemo(() => ({ say, stop, of, speaking }), [say, stop, of, speaking])
}
