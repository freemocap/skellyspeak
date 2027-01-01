import { useContext, useEffect, useRef, useState } from 'react'
import { useI18n } from '../../../components/localization/i18n'
import { InfoTip } from '../../../components/controls/InfoTip'
import { ErrorNotice } from '../../../components/feedback/ErrorNotice'
import { VoiceField } from '../../../components/media/VoiceField'
import { nativeError } from '../../../platform/ipc/workspace'
import { PracticeContext } from '../session/PracticeContext'
import { useCoachVoice, withWords } from './useCoachVoice'

/** What a message was meant to say, written or said, so that the coach looks at it again. */
export function FeedbackContextForm({ saved, reviewing, onSubmit }: { saved?: string; reviewing: boolean; onSubmit: (note: string) => Promise<void> }) {
  const tr = useI18n()
  const [note, setNote] = useState(saved ?? '')
  const [focused, setFocused] = useState(false)
  const [pending, setPending] = useState(false)
  const busy = useRef(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => { setNote(saved ?? '') }, [saved])
  const voice = useCoachVoice(useContext(PracticeContext)?.chatId ?? null, words => setNote(note => withWords(note, words)))
  const speaking = voice.mic.starting || voice.mic.recording || voice.mic.transcribing
  return <form className="feedback-context" onSubmit={async event => {
      event.preventDefault()
      if (busy.current || reviewing || speaking || !note.trim()) return
      busy.current = true; setPending(true); setError(null)
      try { await onSubmit(note.trim()) }
      catch (reason) { setError(nativeError(reason)) }
      finally { busy.current = false; setPending(false) }
    }}>
      <VoiceField mic={voice.mic} label={tr('Say what you meant')} disabled={pending}>
        <textarea aria-label={tr('Add context')} placeholder={tr('Add context')} className="field" rows={focused || note ? 3 : 1} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} value={note} maxLength={2000} disabled={pending} onChange={event => { setNote(event.target.value); voice.forget() }} />
      </VoiceField>
      {voice.trouble}
      <div className="detail-actions"><button className="btn" type="submit" disabled={pending || reviewing || speaking || !note.trim()}>{tr('Reassess with context')}</button><InfoTip>{tr('Say what you meant. The message is checked again.')}</InfoTip></div>
      {(pending || reviewing) && <p role="status">{tr('The coach is reviewing this message.')}</p>}
      {error && <ErrorNotice as="p" className="turn-errors" dismissible={false} error={error}>{error}</ErrorNotice>}
  </form>
}
