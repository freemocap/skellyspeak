import type { ReactNode } from 'react'
import { useI18n } from '../../../components/localization/i18n'
import { ToolbarIcon } from '../../../components/controls/ToolbarIcon'
import type { MicrophoneHealth } from '../../../domain/audio/microphone-health'
import { Resizable } from '../../../components/layout/Resizable'
import { VoicePanel } from '../../../components/media/VoicePanel'
import type { RecorderLayout } from '../../../components/media/useRecorderLayout'
import { MessageToSay } from '../../../components/reading/MessageToSay'
import type { Shown } from '../../../domain/conversation/answer-ways'
import type { Script } from './ways/PickLines'
import { readOut, type Offered } from './ways/useAnswering'
interface ComposerInputProps {
  /** What could be said. It stands above the recorder, for whoever has asked for it, and never in it. */
  lead?: ReactNode
  /** What the empty recorder says, such as the greeting for a new conversation. */
  prompt?: ReactNode
  /** The row of controls under it, around the recorder's own two. */
  controls?: (own: ReactNode) => ReactNode
  /** A line to read aloud. It stays in sight above the recorder while the microphone listens. */
  offered?: Offered | null
  /** What stands with it, and how it is written. */
  shown?: Shown
  script?: Script
  /** Sends it without its being said. */
  onSendUnsaid?: () => void
  /** Puts it away again. */
  onDropOffered?: () => void
  transcriptionWarning?: string
  /** The live stream, which has the whole face of the recorder while it listens and until what it has heard is written
   * down. At rest there is none: what was said is in its message then. */
  stream?: ReactNode
  settingsOpen?: boolean
  onSettings?: (open: boolean) => void
  micShortcut?: string
  input: string
  available: boolean
  sending: boolean
  starting?: boolean
  health?: MicrophoneHealth | null
  deviceLabel?: string | null
  recording: boolean
  transcribing: boolean
  autoSend: boolean
  onAutoSend?: (enabled: boolean) => void
  mode?: 'tap' | 'hold'
  onMode?: (mode: 'tap' | 'hold') => void
  onHoldStart?: () => void
  onHoldEnd?: () => void
  /** Shared microphone picker, shown in the recording settings. */
  microphoneSelector?: ReactNode
  /** The local check row, in recording settings under the picker. */
  microphoneCheck?: ReactNode
  /** The saved device choice, so the recorder's lamp can say when it is not connected. */
  device?: string | null
  /** The last recording never rose above the floor; the face offers the check. */
  silentTake?: boolean
  onDismissSilentTake?: () => void
  /** The pad's side and the stream's direction, each set in the recording settings. */
  layout?: RecorderLayout
  targetLanguageTag?: string
  targetLanguageName: string
  onInput: (value: string) => void
  onSend: (value: string) => void
  onDiscardRecording: () => void
  onToggleRecording: () => void
}

const NOTHING_SHOWN: Shown = { meanings: false, sounds: false }

/** Lower than this there is no room left for the picture of what is said, in CSS pixels. */
const LEAST = 136

/** Chat's voice panel, which can be dragged higher at its top edge: all of that goes to the picture. A transcript lands over the stream as an editable draft with
 * its own Send; Auto-send skips the draft. Typing has a panel of its own.
 * Recording and request ownership stay with the caller. Chat's Auto (pause to
 * finish each line) needs native work, so it is shown and marked “Coming soon”. */
export function ComposerInput({ lead, prompt, controls = own => own, offered = null, shown = NOTHING_SHOWN, script, onSendUnsaid, onDropOffered, input, available, sending, starting = false, health, deviceLabel, recording, transcribing, autoSend, onAutoSend, mode = 'tap', onMode, onHoldStart, onHoldEnd, microphoneSelector, microphoneCheck, device, silentTake, onDismissSilentTake, layout,
  transcriptionWarning, targetLanguageTag, targetLanguageName, stream, settingsOpen, onSettings, micShortcut, onInput, onSend, onDiscardRecording, onToggleRecording,
}: ComposerInputProps) {
  const tr = useI18n()
  const drafting = !recording && input.length > 0
  const canSend = available && !sending && !starting && !recording && !transcribing && input.trim().length > 0
  const padLabel = recording ? (autoSend ? tr("Stop and send recording") : tr("Stop and transcribe recording")) : tr("Record audio")
  const draft = <form className="voice-draft" onSubmit={event => { event.preventDefault(); if (canSend) onSend(input) }}>
    <textarea
      rows={1}
      aria-label={tr("Message")}
      title={tr("Shift+Enter: new line")}
      onKeyDown={event => {
        if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing && event.keyCode !== 229) {
          event.preventDefault(); event.currentTarget.form?.requestSubmit()
        }
      }}
      className="field composer-input voice-text"
      value={input}
      onChange={(e) => onInput(e.target.value)}
      placeholder={targetLanguageName ? tr("Write in {value0}…", { value0: String(targetLanguageName) }) : tr("Write…")}
      disabled={!available}
      lang={targetLanguageTag}
      dir="auto"
      enterKeyHint="send"
      autoCorrect="off"
      spellCheck={false}
    />
    <button type="button" className="voice-draft-discard" aria-label={tr("Discard")} title={tr("Discard")} disabled={!input.trim() || sending}
      onClick={() => onInput('')}><ToolbarIcon name="trash" size={16} /></button>
    <button type="submit" className="voice-send" aria-label={tr("Send")} title={tr("Enter: send")} disabled={!canSend}><ToolbarIcon name="send" size={18} /></button>
  </form>
  const line = offered && <div className="voice-offered" role="group" aria-label={tr('Read it aloud')}>
    <MessageToSay key={offered.text} text={readOut(offered)} about={offered.about} shown={shown} rtl={script?.dir === 'rtl'} silent={recording || starting}>
      {!recording && onDropOffered && <button type="button" className="message-tools-icon" aria-label={tr('Say something else')} title={tr('Say something else')} onClick={onDropOffered}><ToolbarIcon name="close" /></button>}
      {!recording && offered.whole && <button type="button" className="message-tools-icon" disabled={!available || sending} aria-label={tr('Send it without saying it')} title={tr('Send it without saying it')} onClick={onSendUnsaid}><ToolbarIcon name="send" /></button>}
    </MessageToSay>
  </div>
  return (
    <>
      {!drafting && (line || lead)}
      <Resizable id="chat-voice" label={tr('Resize the answer')} min={LEAST} className="composer-answer"><VoicePanel simple label={tr("Message")} className="composer-voice" health={health} deviceLabel={deviceLabel} starting={starting} phase={starting ? 'preparing' : recording ? 'recording' : transcribing ? 'working' : 'ready'}
        face={stream || drafting ? <>{stream}{drafting && draft}</> : null} prompt={prompt} settingsOpen={settingsOpen} onSettings={onSettings}
        settings={<label className="voice-switch"><input type="checkbox" checked={autoSend} disabled={!onAutoSend}
          onChange={event => onAutoSend?.(event.target.checked)} />{tr("Auto-send")}</label>}
        mode={mode} onMode={next => { if (next !== 'auto') onMode?.(next) }} laterModes={['auto']} modesDisabled={starting || recording || transcribing || !onMode}
        onDiscard={onDiscardRecording}
        pad={{ label: padLabel, title: micShortcut ? `${padLabel} · ${micShortcut}` : padLabel, disabled: !available || sending || transcribing || (starting && mode !== 'hold'),
          action: mode === 'hold' && onHoldStart && onHoldEnd ? { kind: 'hold', onHoldStart, onHoldEnd } : { kind: 'press', onPress: onToggleRecording } }}
        microphoneSelector={microphoneSelector} microphoneCheck={microphoneCheck} device={device} silentTake={silentTake} onDismissSilentTake={onDismissSilentTake} layout={layout}
        controls={controls} /></Resizable>
      {transcriptionWarning && <div className="transcription-warning" role="note">{transcriptionWarning}</div>}
    </>
  )
}
