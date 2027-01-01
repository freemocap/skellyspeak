import { MicrophoneFailure } from '../../../components/media/MicrophoneFailure'
import type { useMicRecorder } from '../../../platform/audio/useMicRecorder'
import { useSessionStore } from '../../../state/session/session'
import { useSettingsStore } from '../../../state/settings/settings'

/** Why the last recording came to nothing, beside whichever recorder it was, with everything that can be done about it in
 * a conversation: the same audio once more, another try, the system's microphone, or signing in again. */
export function RecordingFailure({ mic, onRecord = () => void mic.toggleMic() }: {
  mic: Pick<ReturnType<typeof useMicRecorder>, 'failure' | 'pendingRecordings' | 'recording' | 'transcribing' | 'retry' | 'toggleMic'>
  onRecord?: () => void
}) {
  const signingIn = useSessionStore(state => state.signingIn)
  if (mic.failure == null) return null
  const take = mic.pendingRecordings.at(-1)
  return <MicrophoneFailure failure={mic.failure} busy={mic.recording || mic.transcribing || signingIn}
    onRetry={take?.state === 'failed' ? () => mic.retry(take.recordingId) : undefined} onRecordAgain={onRecord}
    onSignIn={() => void useSessionStore.getState().startHostedSignIn()}
    onUseDefault={() => void useSettingsStore.getState().update(current => ({ ...current, microphone_device_id: null }), 'Changing microphone').then(onRecord)} />
}
