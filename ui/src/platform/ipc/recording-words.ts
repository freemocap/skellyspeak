import { isTauri } from './tauri'

/** The core says what was said as soon as it knows it. What `mic_transcribe` returns has the whole sound in it and a picture
 * of it, and comes a moment later. */
export async function onRecordingUnderstood(tell: (recordingId: string, text: string) => void): Promise<() => void> {
  if (!isTauri) return () => {}
  const { listen } = await import('@tauri-apps/api/event')
  return listen<{ recordingId: string; text: string }>('take-understood', ({ payload }) => tell(payload.recordingId, payload.text))
}
