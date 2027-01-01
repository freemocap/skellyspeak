import { useEffect, useRef, useSyncExternalStore, type ReactNode } from 'react'
import { microphoneHeld, onVoices } from '../../platform/audio/speech'
import type { useMicRecorder } from '../../platform/audio/useMicRecorder'
import { ToolbarIcon } from '../controls/ToolbarIcon'
import { ActivityIndicator } from '../feedback/ActivityIndicator'
import { useI18n } from '../localization/i18n'
import { useUiDirection } from '../localization/useUiDirection'
import { LiveRecording } from './LiveRecording'
import { useRecorderLayout } from './useRecorderLayout'
import { VoiceFace } from './VoiceFace'

/** A box to write in that can be spoken into, with the microphone beside it, on the side that was chosen for it. While
 * somebody speaks, and until the words are there, the picture of it stands in the place of the box. Who it is said to, and
 * so in which language it is heard, is the owner that the recorder was given; what becomes of the words is up to whoever
 * gave it. */
export function VoiceField({ mic, label, sends = false, disabled = false, children }: {
  mic: Pick<ReturnType<typeof useMicRecorder>, 'starting' | 'recording' | 'transcribing' | 'waveSource' | 'spectrum' | 'health' | 'toggleMic' | 'cancel'>
  /** What the microphone is for here. */
  label: string
  /** What is said is sent as soon as it is understood. */
  sends?: boolean
  disabled?: boolean
  /** The box, and the key that sends it if there is one. They keep what they have while they are out of sight. */
  children: ReactNode
}) {
  const tr = useI18n()
  const reading = useUiDirection()
  const { time, padSide } = useRecorderLayout('chat', reading)
  const box = useRef<HTMLDivElement>(null)
  const wrote = useRef(false)
  const held = useSyncExternalStore(onVoices, microphoneHeld, () => false)
  const { starting, recording, transcribing } = mic, waits = starting || transcribing, speaks = waits || recording
  const quiet = mic.health?.signal === 'quiet'
  // Whoever began to speak out of the box goes on writing in it.
  useEffect(() => {
    if (speaks || !wrote.current) return
    wrote.current = false
    box.current?.querySelector<HTMLElement>('textarea, input')?.focus({ preventScroll: true })
  }, [speaks])
  const phase = starting ? tr('Starting…') : transcribing ? tr('Transcribing…') : ''
  const name = phase || (!recording ? label : sends ? tr('Stop and send recording') : tr('Stop and transcribe recording'))
  return <div className="voice-field" data-phase={starting ? 'preparing' : recording ? 'recording' : transcribing ? 'working' : 'ready'} data-pad={(padSide === 'right') === (reading === 'ltr') ? 'end' : 'start'} data-time={time}>
    <div ref={box} className="voice-written" hidden={speaks}>{children}</div>
    {speaks && <VoiceFace recording={recording} quiet={quiet} onDiscard={mic.cancel}>
      <LiveRecording active={recording} source={mic.waveSource} spectrum={mic.spectrum} time={time} />
    </VoiceFace>}
    {/* One recording at a time in the whole app: another recorder keeps this one waiting. */}
    <button type="button" className="voice-key" data-live={recording} aria-pressed={recording} aria-busy={waits} aria-label={name} title={name}
      disabled={waits || (!recording && (disabled || held))}
      onClick={() => { wrote.current ||= box.current!.contains(document.activeElement); void mic.toggleMic() }}>
      {waits ? <ActivityIndicator label={phase} compact announce={false} /> : <ToolbarIcon name="mic" size={18} />}
    </button>
    <p className="voice-status" role="status">{phase || (recording && quiet ? tr('No sound: check mute, or move closer') : '')}</p>
  </div>
}

/** The shortcut of the microphone is for the box that is being spoken into, or else for the one that is being written in.
 * Says whether there was one. */
export function pressVoiceKey(from: Element | null): boolean {
  const field = document.querySelector('.voice-field:not([data-phase="ready"])') ?? from?.closest('.voice-field')
  const key = field?.querySelector<HTMLButtonElement>('.voice-key')
  key?.click()
  return Boolean(key)
}
