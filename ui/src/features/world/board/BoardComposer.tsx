import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { SegmentedChoice } from '../../../components/controls/SegmentedChoice'
import { ToolbarIcon } from '../../../components/controls/ToolbarIcon'
import { ErrorNotice } from '../../../components/feedback/ErrorNotice'
import { useI18n } from '../../../components/localization/i18n'
import { useUiDirection } from '../../../components/localization/useUiDirection'
import { LiveRecording } from '../../../components/media/LiveRecording'
import { MicrophoneCheck } from '../../../components/media/MicrophoneCheck'
import { MicrophoneSelector } from '../../../components/media/MicrophoneSelector'
import { VoicePanel } from '../../../components/media/VoicePanel'
import { useRecorderLayout } from '../../../components/media/useRecorderLayout'
import type { RecordingOwner } from '../../../generated/contracts'
import { useMicRecorder } from '../../../platform/audio/useMicRecorder'
import { errorMessage } from '../../../platform/diagnostics/error-details'
import { useSettingsStore } from '../../../state/settings/settings'
import { boardLanguageInfo, type BoardLanguageOption } from '../../../state/world/board'

type InputWay = 'said' | 'typed'

/** Shared voice-first composer for board posts and cross-language relays.
 * Reuses SkellySpeak's real VoicePanel + useMicRecorder pipeline when the selected
 * language has a met-villager conversation, with a 1-tap Say / Type switch. */
export function BoardComposer({
  label,
  language,
  value,
  onChange,
  onSubmit,
  onCancel,
  submitLabel,
  placeholder,
  disabled = false,
  busy = false,
  hint = null,
  header,
  className,
}: {
  label: string
  language: BoardLanguageOption | null
  value: string
  onChange: (value: string) => void
  onSubmit: (body: string) => void
  onCancel: () => void
  submitLabel: string
  placeholder: string
  disabled?: boolean
  busy?: boolean
  hint?: string | null
  header?: ReactNode
  className?: string
}) {
  const tr = useI18n()
  const direction = useUiDirection()
  const settings = useSettingsStore(state => state.settings)
  const layout = useRecorderLayout('chat', direction)

  const canSpeak = Boolean(language?.recordingConversationId)
  const [way, setWay] = useState<InputWay>(canSpeak ? 'said' : 'typed')
  const [voiceMode, setVoiceMode] = useState<'tap' | 'hold'>('tap')

  useEffect(() => {
    if (!canSpeak && way === 'said') setWay('typed')
  }, [canSpeak, way])

  const owner: RecordingOwner | null = language?.recordingConversationId
    ? { kind: 'conversation', id: language.recordingConversationId }
    : null

  const mic = useMicRecorder({
    owner,
    onTranscribe: text => {
      const spoken = text.trim()
      if (!spoken) return
      const current = value.trim()
      onChange(current ? `${current} ${spoken}` : spoken)
    },
  })

  const info = language ? boardLanguageInfo(language.languageId, language.varietyId) : null
  const dir = info?.direction ?? 'auto'
  const working = mic.starting || mic.recording || mic.transcribing
  const blocked = disabled || busy
  const canSend = !blocked && !working && value.trim().length > 0

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (!canSend) return
    onSubmit(value.trim())
  }

  function handleWayChange(next: InputWay) {
    if (next === way || working) return
    if (next === 'said' && !canSpeak) return
    setWay(next)
  }

  const device = settings?.microphone_device_id ?? null
  const micBusy = blocked || working
  const padLabel = mic.recording ? tr('Stop and transcribe recording') : tr('Record audio')
  const phase = mic.starting ? 'preparing' : mic.recording ? 'recording' : mic.transcribing ? 'working' : 'ready'

  const stream = (mic.recording || mic.transcribing) && (
    <LiveRecording source={mic.waveSource} spectrum={mic.spectrum} time={layout.time} active={mic.recording} />
  )
  const drafting = !mic.recording && value.length > 0
  const voiceDraft = (
    <form className="voice-draft" aria-label={label} onSubmit={handleSubmit}>
      <textarea
        rows={2}
        aria-label={label}
        className="field composer-input voice-text"
        dir={dir}
        lang={info?.languageTag}
        value={value}
        disabled={blocked}
        placeholder={placeholder}
        enterKeyHint="send"
        autoCorrect="off"
        spellCheck={false}
        onChange={event => onChange(event.target.value)}
        onKeyDown={event => {
          if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing && event.keyCode !== 229) {
            event.preventDefault()
            event.currentTarget.form?.requestSubmit()
          }
        }}
      />
      <button
        type="button"
        className="voice-draft-discard"
        aria-label={tr('Discard')}
        title={tr('Discard')}
        disabled={!value.trim() || blocked}
        onClick={() => onChange('')}
      >
        <ToolbarIcon name="trash" size={16} />
      </button>
      <button
        type="submit"
        className="voice-send"
        aria-label={submitLabel}
        title={submitLabel}
        disabled={!canSend}
      >
        <ToolbarIcon name="send" size={18} />
      </button>
    </form>
  )

  const waySwitch = canSpeak && (
    <SegmentedChoice
      label={tr('How to answer')}
      value={way}
      disabled={working}
      options={[['said', tr('Say')], ['typed', tr('Type')]]}
      onChange={handleWayChange}
    />
  )

  return <div className={['board-compose-panel', className].filter(Boolean).join(' ')}>
    {(header || waySwitch) && (
      <div className="board-compose-bar">
        <div className="board-compose-meta">{header}</div>
        <div className="board-compose-right">
          {waySwitch}
          <button
            type="button"
            className="board-action"
            disabled={busy}
            onClick={() => { mic.cancel(); onCancel() }}
          >
            {tr('Cancel')}
          </button>
        </div>
      </div>
    )}

    {way === 'said' && canSpeak ? (
      <>
        <VoicePanel
          simple
          label={label}
          className="board-voice"
          layout={layout}
          health={mic.health}
          deviceLabel={mic.deviceLabel}
          device={device}
          starting={mic.starting}
          phase={phase}
          silentTake={Boolean(mic.silentTake)}
          onDismissSilentTake={mic.dismissSilentTake}
          face={stream || drafting ? <>{stream}{drafting && voiceDraft}</> : null}
          mode={voiceMode}
          onMode={next => { if (next !== 'auto') setVoiceMode(next) }}
          laterModes={['auto']}
          modesDisabled={working}
          onDiscard={mic.discardCurrent}
          pad={{
            label: padLabel,
            disabled: blocked || mic.transcribing || (mic.starting && voiceMode !== 'hold'),
            action: voiceMode === 'hold'
              ? { kind: 'hold', onHoldStart: () => { if (!mic.recording) void mic.toggleMic() }, onHoldEnd: () => { void mic.stopMic() } }
              : { kind: 'press', onPress: () => { void mic.toggleMic() } },
          }}
          microphoneSelector={
            <MicrophoneSelector
              value={device}
              disabled={micBusy}
              onChange={microphone_device_id => {
                void useSettingsStore.getState().update(current => ({ ...current, microphone_device_id }), 'Changing microphone')
              }}
            />
          }
          microphoneCheck={<MicrophoneCheck device={device} disabled={micBusy} />}
        />
        {mic.failure !== null && (
          <ErrorNotice as="p" error={mic.failure}>{errorMessage(mic.failure)}</ErrorNotice>
        )}
      </>
    ) : (
      <form className="board-type-form" aria-label={label} onSubmit={handleSubmit}>
        <textarea
          className="field board-input"
          rows={2}
          aria-label={label}
          dir={dir}
          lang={info?.languageTag}
          value={value}
          disabled={blocked}
          placeholder={placeholder}
          enterKeyHint="send"
          autoCorrect="off"
          spellCheck={false}
          onChange={event => onChange(event.target.value)}
          onKeyDown={event => {
            if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing && event.keyCode !== 229) {
              event.preventDefault()
              event.currentTarget.form?.requestSubmit()
            }
          }}
        />
        <div className="board-form-actions">
          <button type="submit" className="world-button primary board-submit" disabled={!canSend}>
            {submitLabel}
          </button>
          {!header && !waySwitch && (
            <button type="button" className="board-action" disabled={busy} onClick={onCancel}>
              {tr('Cancel')}
            </button>
          )}
        </div>
      </form>
    )}

    {hint && <p className="board-hint" role="status">{hint}</p>}
  </div>
}
