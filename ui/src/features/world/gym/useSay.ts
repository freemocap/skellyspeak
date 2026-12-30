import { useCallback, useEffect, useRef, useState } from 'react'
import type { GymLineView } from '../../../generated/contracts'
import { replaySelectionAudio } from '../../../platform/audio/reading-speech'
import { microphoneHeld } from '../../../platform/audio/speech'
import { noteFault } from '../../../platform/diagnostics/faults'
import { gone, left, under, wait } from '../going'
import type { useSounds } from './useSounds'

/** Says lines in their voices, one at a time: whoever asks for another one ends the one before. */
export function useSay({ sounds, loudness, onError, onSpeak }: {
  sounds: ReturnType<typeof useSounds>
  loudness: { rate: number; volume: number }
  onError: (error: unknown) => void
  onSpeak?: (on: boolean) => void
}) {
  /** Whose turn it is to be heard, by the card of the line. */
  const [speaking, setSpeaking] = useState<string | null>(null)
  const voice = useRef<AbortController | null>(null)
  const latest = useRef({ loudness, onError, onSpeak })
  latest.current = { loudness, onError, onSpeak }
  const stop = useCallback(() => voice.current?.abort(gone()), [])
  useEffect(() => stop, [stop])
  const say = useCallback(async (line: GymLineView, signal: AbortSignal = new AbortController().signal) => {
    voice.current?.abort(gone())
    const own = under(signal)
    voice.current = own
    try {
      const audio = await sounds.voiceOf(line)
      own.signal.throwIfAborted()
      while (microphoneHeld()) await wait(30, own.signal)
      const { rate, volume } = latest.current.loudness
      await replaySelectionAudio(audio.audioBase64, own.signal, () => { setSpeaking(line.itemId); latest.current.onSpeak?.(true) }, rate, volume, { sourceText: line.text }, audio.alignment)
    } catch (error) { if (!left(error)) { noteFault('Gym voice', error); latest.current.onError(error) } } finally {
      own.abort()
      if (voice.current === own) { voice.current = null; setSpeaking(null); latest.current.onSpeak?.(false) }
    }
  }, [sounds])
  return { say, stop, speaking, voice }
}
