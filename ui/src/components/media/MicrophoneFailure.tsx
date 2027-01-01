import { ErrorNotice } from '../feedback/ErrorNotice'
import { useFriendlyError } from '../feedback/FriendlyError'
import type { RetryAction } from '../feedback/AiRetry'
import { ResponseDetails } from '../feedback/ResponseDetails'
import { useI18n } from '../localization/i18n'
import { errorMessage } from '../../platform/diagnostics/error-details'

/** Why the last recording did not work, beside the recorder, with the one way out that
 * fits: another microphone, signing in again, the same audio once more, or a new take. */
export function MicrophoneFailure({ failure, busy, onRetry, onRecordAgain, onUseDefault, onSignIn }: {
  failure: unknown
  /** Something is being recorded or worked out already. */
  busy: boolean
  /** Sends the same audio again, where a take was kept. */
  onRetry?: RetryAction
  onRecordAgain: () => void
  /** Records with the system's microphone from now on. */
  onUseDefault: () => void
  onSignIn: () => void
}) {
  const tr = useI18n()
  const { kind } = useFriendlyError(failure)
  const [action, run] = kind === 'missing-microphone' ? [tr("Use the system's microphone"), onUseDefault]
    : kind === 'signed-out' ? [tr('Sign in with Google'), onSignIn] : [tr('Record again'), onRecordAgain]
  // Beside a message, what goes for the message is no way to try this again.
  return <ErrorNotice error={failure} onRetry={onRetry ?? null}>
    {errorMessage(failure)}
    <ResponseDetails value={failure} />
    {(!onRetry || kind === 'signed-out') && <button type="button" className="btn" disabled={busy} onClick={run}>{action}</button>}
  </ErrorNotice>
}
