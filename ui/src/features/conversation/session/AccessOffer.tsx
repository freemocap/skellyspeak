import { useI18n } from '../../../components/localization/i18n'
import { openExternalLink } from '../../../platform/ipc/external-link'
import { useSessionStore } from '../../../state/session/session'

const FREE_SOFTWARE_URL = 'https://www.gnu.org/philosophy/free-sw.html'

/** What a conversation needs before anybody can answer in it, asked for where it is needed: AI to talk
 * with. What signing in brings and what it costs is said right here. */
export function AccessOffer({ title, onOther }: {
  title: string
  /** Opens the settings for a server or a provider of the learner's own. */
  onOther: () => void
}) {
  const tr = useI18n()
  const { signingIn, startHostedSignIn, cancelHostedSignIn } = useSessionStore()
  return <section className="access-start" aria-label={title}>
    <h2>{title}</h2>
    <p>{tr('Conversations, feedback and speech use AI models on the SkellySpeak server. Signing in includes a free daily allowance.')}</p>
    <button type="button" className="btn primary" disabled={signingIn} onClick={() => void startHostedSignIn()}>
      {signingIn && <span className="activity-spinner" aria-hidden="true" />}{signingIn ? tr('Signing in…') : tr('Sign in with Google')}
    </button>
    {signingIn
      ? <button type="button" className="access-alternative" onClick={() => void cancelHostedSignIn()}>{tr('Cancel')}</button>
      : <button type="button" className="access-alternative" onClick={onOther}>{tr('Or set up AI access in another way')}</button>}
    <details>
      <summary>{tr('What it costs')}</summary>
      <p>{tr('Each AI request costs money; the server charges for use beyond the free daily allowance.')}</p>
      <p>{tr('Payments pay for the server and fund development and the FreeMoCap Foundation.')}</p>
      <p>{tr('SkellySpeak is')} <button type="button" className="md-term" onClick={() => void openExternalLink(FREE_SOFTWARE_URL)}>{tr('free software')}</button>{tr(': you can use, study, change and share it, and run your own server.')}</p>
    </details>
  </section>
}
