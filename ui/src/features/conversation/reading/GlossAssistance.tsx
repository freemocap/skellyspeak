import { errorMessage } from '../../../platform/diagnostics/error-details'
import { useI18n } from '../../../components/localization/i18n'
import { useEffect, useRef, useState } from 'react'
import type { GuidedTurnResult } from '../../../types'
import { ActivityIndicator } from '../../../components/feedback/ActivityIndicator'
import { ErrorDetails } from '../../../components/feedback/ErrorDetails'

const PENDING = ['ready', 'running', 'waiting_dependencies'], FAILED = ['failed', 'unknown']
/** Requests that were answered without a single meaning and have been repeated once by themselves. */
const repeated = new Set<string>()

/** What there is to say about word meanings that are missing, and the button that asks for them again. An answer without
 * a single meaning is a slip of the AI, so it is asked once more before anybody is bothered with it. */
export function GlossAssistance({ text, assistant, onRetryGloss }: {
  /** What the meanings are of. */
  text: string
  assistant: Pick<GuidedTurnResult, 'savedGloss' | 'glossState' | 'glossOperationId' | 'glossError'>
  onRetryGloss?: (operationId: string) => Promise<void>
}) {
  const tr = useI18n()
  const [asking, setAsking] = useState(false)
  const [failure, setFailure] = useState<{ error: unknown; operationId: string } | null>(null)
  const locked = useRef(false)
  const { savedGloss, glossError, glossOperationId } = assistant, state = assistant.glossState ?? ''
  const none = Boolean(savedGloss && !savedGloss.segments.some(segment => segment.kind === 'gloss'))
  // A number or an emoji has no meaning to look up, so nothing is missing where only such things are left.
  const partial = savedGloss?.coverage === 'partial' && savedGloss.segments.some(({ kind, start, end }) => kind === 'unresolved' && /\p{L}/u.test(text.slice(start, end)))
  const failed = FAILED.includes(state), missing = state === 'succeeded' && (partial || none)
  const retry = async () => {
    if (!glossOperationId || !onRetryGloss || locked.current) return
    locked.current = true
    setAsking(true)
    setFailure(null)
    try { await onRetryGloss(glossOperationId) }
    catch (error) { setFailure({ error, operationId: glossOperationId }) }
    finally { locked.current = false; setAsking(false) }
  }
  const again = useRef(retry)
  again.current = retry
  const byItself = state === 'succeeded' && none && Boolean(glossOperationId && onRetryGloss) && !repeated.has(savedGloss!.sourceMessageId)
  useEffect(() => {
    if (!byItself || !savedGloss) return
    repeated.add(savedGloss.sourceMessageId)
    void again.current()
  }, [byItself, savedGloss])

  const pending = asking || PENDING.includes(state)
  const waiting = tr(savedGloss ? 'Finishing word meanings…' : 'Word meanings pending')
  // A request that has a newer answer has nothing more to complain about.
  const refused = failure && failure.operationId === glossOperationId ? failure.error : null
  // Work in progress is carried by the Words control; a line appears only for what needs attention.
  if (!(partial || none || failed || state === 'held' || refused != null)) return pending ? <span className="hydrating-announce" role="status">{waiting}</span> : null
  return <div className="trans" dir="auto" aria-label={tr('Word meanings')} onDoubleClick={event => event.stopPropagation()}>
    {pending ? state === 'running' || asking ? <ActivityIndicator compact label={waiting} /> : <span className="hydrating-waiting">{waiting}</span>
      : missing && <span>{tr(none ? "Couldn't load the word meanings" : 'Some word meanings are missing')}</span>}
    {state === 'held' && <span className="hydrating-waiting">{tr('Word meanings held')}</span>}
    {failed && <ErrorDetails onRetry={null} label={tr("Couldn't load the word meanings")} errorKey={`${glossOperationId}:${state}:${glossError}`} cause={glossError ?? undefined}>{glossError ?? tr('Word meanings unavailable')}</ErrorDetails>}
    {(failed || missing) && glossOperationId && onRetryGloss && <button type="button" className="message-translate" disabled={asking} aria-label={tr('Retry word meanings')} onClick={event => { event.stopPropagation(); void retry() }}>{tr('Retry')}</button>}
    {refused != null && <ErrorDetails onRetry={null} label={tr("Couldn't load the word meanings")} errorKey={errorMessage(refused)} cause={refused}>{errorMessage(refused)}</ErrorDetails>}
  </div>
}
