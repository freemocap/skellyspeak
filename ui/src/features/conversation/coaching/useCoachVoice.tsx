import { useEffect, useState, type ReactNode } from 'react'
import { useI18n } from '../../../components/localization/i18n'
import { useMicRecorder } from '../../../platform/audio/useMicRecorder'
import { RecordingFailure } from '../speech/RecordingFailure'

/** What is written already, and after it what was said. */
export const withWords = (written: string, words: string): string => written.trim() ? `${written.trimEnd()} ${words}` : words

/** Speaking to the coach about a conversation instead of writing to it. It is heard in the language that the coach explains
 * in, not in the one that is practised. `sure` is false for words out of a recording without any sound, which a recognizer
 * makes up. Nothing is recorded while there is no conversation. */
export function useCoachVoice(conversationId: string | null, onWords: (words: string, sure: boolean) => void): {
  mic: ReturnType<typeof useMicRecorder>
  /** Why there are no words, for the place where the errors of the box stand. */
  trouble: ReactNode
  /** Somebody has gone on to write. */
  forget: () => void
} {
  const tr = useI18n()
  const mic = useMicRecorder({
    owner: conversationId === null ? null : { kind: 'coach', id: conversationId },
    onTranscribe: words => { onWords(words.trim(), mic.silentTake === null) },
  })
  const { lastTake, silentTake, starting, recording, transcribing } = mic
  const wordless = lastTake && !lastTake.text.trim() ? lastTake.recordingId : null
  const [past, setPast] = useState<string | null>(null)
  useEffect(() => { if (starting) setPast(wordless) }, [starting, wordless])
  const unheard = !starting && !recording && !transcribing && (silentTake !== null || (wordless !== null && wordless !== past))
  return {
    mic, forget: () => { setPast(wordless); mic.dismissSilentTake() },
    trouble: <><RecordingFailure mic={mic} />{unheard && <p className="voice-unheard" role="status">{tr('Nothing heard')}</p>}</>,
  }
}
