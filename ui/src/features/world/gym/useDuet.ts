import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useAudibleScrub } from '../../../components/media/useAudibleScrub'
import { replaySelectionAudio } from '../../../platform/audio/reading-speech'
import type { SpeechAudio } from '../../../generated/contracts'
import { left, under, wait } from '../going'

/** Two recordings of the same words: the one to come near to, and one's own. */
export type Side = 'target' | 'take'
/** A part of one of them, in its own seconds, to its end if no other is said. */
export interface Stretch { side: Side; from?: number; to?: number }

/** So long it is quiet between two of them. */
const BETWEEN_MS = 160
const ENDED = () => new DOMException('That was the part.', 'AbortError')

/** Plays them one after the other, whole or in part, or as far as somebody drags along them. Never both at once, and never while
 * the microphone is on. */
export function useDuet({ target, take, rate, volume, enabled, onError }: {
  target: SpeechAudio | null
  take: SpeechAudio | null
  rate: number
  volume: number
  enabled: boolean
  onError: (error: unknown) => void
}) {
  const [playing, setPlaying] = useState<Side | null>(null)
  const [times, setTimes] = useState<Record<Side, number>>({ target: 0, take: 0 })
  const run = useRef<AbortController | null>(null)
  const latest = useRef({ target, take, rate, volume, onError })
  latest.current = { target, take, rate, volume, onError }
  const at = useCallback((side: Side, seconds: number) => setTimes(known => ({ ...known, [side]: seconds })), [])
  const stop = useCallback(() => { run.current?.abort(ENDED()) }, [])
  useEffect(() => { if (!enabled) stop() }, [enabled, stop])
  useEffect(() => stop, [stop])
  // Another recording begins at its beginning.
  useEffect(() => { at('target', 0) }, [target, at])
  useEffect(() => { at('take', 0) }, [take, at])

  const play = useCallback(async (parts: readonly Stretch[]) => {
    run.current?.abort(ENDED())
    const own = new AbortController()
    run.current = own
    try {
      for (const [nth, { side, from = 0, to }] of parts.entries()) {
        const { [side]: recording, rate: speed, volume: loud } = latest.current
        if (!recording) continue
        if (nth > 0) await wait(BETWEEN_MS, own.signal)
        own.signal.throwIfAborted()
        const part = under(own.signal)
        setPlaying(side)
        await replaySelectionAudio(recording.audioBase64, part.signal, () => {}, speed, loud, {
          startSeconds: from,
          onTime: seconds => {
            if (own.signal.aborted || part.signal.aborted) return
            at(side, seconds)
            if (to !== undefined && seconds >= to) part.abort(ENDED())
          },
        }, recording.alignment).catch((error: unknown) => { if (!part.signal.aborted || own.signal.aborted) throw error })
        part.abort(ENDED())
        if (to === undefined) at(side, 0)
      }
    } catch (error) { if (!left(error)) latest.current.onError(error) } finally { if (run.current === own) { run.current = null; setPlaying(null) } }
  }, [at])
  /** Plays one of them from where it stands, or stops it. */
  const toggle = useCallback((side: Side) => { if (playing === side) stop(); else void play([{ side, from: times[side] }]) }, [play, playing, stop, times])

  const failed = useCallback((error: unknown) => latest.current.onError(error), [])
  const scrubs = {
    target: useAudibleScrub(target?.audioBase64 ?? null, enabled, playing === 'target', volume, failed, stop),
    take: useAudibleScrub(take?.audioBase64 ?? null, enabled, playing === 'take', volume, failed, stop),
  }
  return useMemo(() => ({ playing, times, at, play, toggle, stop, scrubs }), [playing, times, at, play, toggle, stop]) // eslint-disable-line react-hooks/exhaustive-deps
}
