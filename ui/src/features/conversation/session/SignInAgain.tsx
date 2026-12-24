import { useFriendlyError } from '../../../components/feedback/FriendlyError'
import { useI18n } from '../../../components/localization/i18n'
import { useSessionStore } from '../../../state/session/session'

/** The way back in, for whatever did not work because the learner had been signed out. */
export function SignInAgain({ error }: { error: unknown }) {
  const tr = useI18n()
  const { signingIn, startHostedSignIn } = useSessionStore()
  if (useFriendlyError(error).kind !== 'signed-out') return null
  return <button type="button" className="btn primary" disabled={signingIn} onClick={() => void startHostedSignIn()}>
    {signingIn && <span className="activity-spinner" aria-hidden="true" />}{signingIn ? tr('Signing in…') : tr('Sign in with Google')}
  </button>
}
