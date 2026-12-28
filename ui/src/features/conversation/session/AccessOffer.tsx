import { useI18n } from '../../../components/localization/i18n'
import { SourceLink } from '../../../components/controls/SourceLink'
import { FREE_SOFTWARE } from '../../../domain/links'
import { openExternalLink } from '../../../platform/ipc/external-link'
import { useSessionStore } from '../../../state/session/session'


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
    <p>{tr('The AI runs on the SkellySpeak server, partly for free.')}</p>
    <button type="button" className="btn primary" disabled={signingIn} onClick={() => void startHostedSignIn()}>
      {signingIn && <span className="activity-spinner" aria-hidden="true" />}{signingIn ? tr('Signing in…') : tr('Sign in with Google')}
    </button>
    {signingIn
      ? <button type="button" className="access-alternative" onClick={() => void cancelHostedSignIn()}>{tr('Cancel')}</button>
      : <button type="button" className="access-alternative" onClick={onOther}>{tr('Another way to connect')}</button>}
    <details>
      <summary>{tr('What it costs')}</summary>
      <p>{tr('AI costs money. Beyond the free part you pay for it.')}</p>
      <p>{tr('Payments fund the server, the app and the FreeMoCap Foundation.')}</p>
      <p>{tr('SkellySpeak is')} <button type="button" className="md-term" onClick={() => void openExternalLink(FREE_SOFTWARE)}>{tr('free software')}</button>{tr(': use it, study it, change it, share it.')} <SourceLink path="server">{tr('Server code')}</SourceLink></p>
    </details>
  </section>
}
