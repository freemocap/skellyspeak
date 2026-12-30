import type { VoiceMode } from '../../../components/media/VoicePanel'
import { useI18n } from '../../../components/localization/i18n'
import { useUiDirection } from '../../../components/localization/useUiDirection'
import type { ReactNode } from 'react'
import { LiveRecording } from '../../../components/media/LiveRecording'
import { MicrophoneCheck } from '../../../components/media/MicrophoneCheck'
import { MicrophoneSelector } from '../../../components/media/MicrophoneSelector'
import { useHeard } from '../../../components/media/useHeard'
import { useRecorderLayout } from '../../../components/media/useRecorderLayout'
import { VoicePanel } from '../../../components/media/VoicePanel'
import { useSettingsStore } from '../../../state/settings/settings'
import type { useTakes } from './useTakes'

/** The recorder of the gym, which is the one of every talk. While it is not one's own turn a press on it goes on. */
export function GymRecorder({ takes, mode, onMode, turn, keys, settings: more, onGoOn }: {
  takes: ReturnType<typeof useTakes>
  mode: VoiceMode
  onMode: (mode: VoiceMode) => void
  /** It is the learner's turn. */
  turn: boolean
  /** What else can be done now, in the row under the picture. */
  keys?: ReactNode
  /** What else can be chosen, beside the microphone. */
  settings?: ReactNode
  onGoOn: () => void
}) {
  const tr = useI18n()
  const { mic, press } = takes
  const settings = useSettingsStore(state => state.settings)
  const layout = useRecorderLayout('chat', useUiDirection())
  const device = settings?.microphone_device_id ?? null
  const heard = useHeard(mic.spectrum)
  const phase = mic.starting ? 'preparing' : mic.recording ? 'recording' : mic.transcribing ? 'working' : 'ready'
  const busy = phase !== 'ready'
  const label = !turn ? tr('Go on') : mic.recording ? tr('Stop recording') : tr('Say it')
  return <VoicePanel simple label={tr('Say the line')} className="gym-voice" layout={layout} health={mic.health} deviceLabel={mic.deviceLabel} device={device}
    starting={mic.starting} phase={phase} silentTake={mic.silentTake !== null} onDismissSilentTake={mic.dismissSilentTake}
    // What was said stays in sight until the next line is said.
    face={mic.recording || heard ? <LiveRecording source={mic.waveSource} spectrum={mic.spectrum} time={layout.time} active={mic.recording} takes={mic.listeningStatus?.takes ?? []} /> : null}
    mode={mode} onMode={onMode} modesDisabled={busy}
    pad={{ label, goesOn: !turn, disabled: turn && (mic.transcribing || (mic.starting && mode !== 'hold')),
      action: turn && mode === 'hold' ? { kind: 'hold', onHoldStart: () => { if (!mic.recording) press() }, onHoldEnd: () => { void mic.stopMic() } } : { kind: 'press', onPress: turn ? press : onGoOn } }}
    controls={keys && <span className="gym-keys">{keys}</span>} settings={more}
    microphoneSelector={<MicrophoneSelector value={device} disabled={!settings || busy}
      onChange={microphone_device_id => { void useSettingsStore.getState().update(current => ({ ...current, microphone_device_id }), 'Changing microphone') }} />}
    microphoneCheck={<MicrophoneCheck device={device} disabled={!settings || busy} />} />
}
