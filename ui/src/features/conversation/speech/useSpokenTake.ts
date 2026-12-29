import { useCallback, useMemo, useRef, useState } from 'react'
import type { TranscriptionInspectionResult, UnderstoodTake } from '../../../generated/contracts'
import { inspectTake } from '../../../platform/ipc/last-take'

export interface SpokenTake {
  recordingId: string
  /** Its sound and the picture of it, once somebody has asked for them. */
  seen: TranscriptionInspectionResult | null
  look: () => Promise<void>
}

/** The last thing that was said in a talk. Its words are here at once. Its sound is fetched when it is to be heard or
 * looked at, and only once. */
export function useSpokenTake(take: UnderstoodTake | null): SpokenTake | null {
  const recordingId = take?.recordingId ?? null
  const [seen, setSeen] = useState<TranscriptionInspectionResult | null>(null)
  const asked = useRef<{ recordingId: string; answer: Promise<void> } | null>(null)
  const look = useCallback(() => {
    if (recordingId === null) return Promise.reject(new Error('Nothing has been recorded.'))
    if (asked.current?.recordingId === recordingId) return asked.current.answer
    const own: { recordingId: string; answer: Promise<void> } = { recordingId, answer: inspectTake(recordingId).then(result => {
      if (result.inspection.recordingId !== recordingId) throw new Error('Recording inspection belongs to a different recording.')
      if (asked.current === own) setSeen(result)
    }).catch((error: unknown) => {
      if (asked.current === own) asked.current = null
      throw error
    }) }
    asked.current = own
    return own.answer
  }, [recordingId])
  return useMemo(() => recordingId === null ? null : { recordingId, seen: seen?.inspection.recordingId === recordingId ? seen : null, look }, [recordingId, seen, look])
}
