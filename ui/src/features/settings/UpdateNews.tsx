import { useI18n } from '../../components/localization/i18n'
import { useUpdateStore } from '../../state/session/update'

/** One thin row about a newer version: that it is there, how far it has come, or that there is none. */
export function UpdateNews() {
  const tr = useI18n()
  const { stage, offer, running, arrived, take, restart, dismiss } = useUpdateStore()
  const version = offer?.version ?? ''
  const says = stage === 'offered' ? tr('Version {version} is available', { version })
    : stage === 'installing' ? `${tr('Downloading ')}${version}${arrived === null ? '…' : ` ${tr.number(Math.round(arrived * 100))}%`}`
    : stage === 'installed' ? `${version}${tr(' is installed. Restart to use it.')}`
    : stage !== 'none' ? null
    : running?.channel === 'development' ? tr('A test build takes no updates')
    : running?.channel === 'app-store' ? tr('Updates come from the App Store')
    : tr('{version} is the newest version', { version: running?.version ?? '' })
  if (says === null) return null
  return <div className="update-news one-row" role="status">
    <b className="row-name">{says}</b>
    {stage === 'offered' && <button type="button" className="btn primary tiny" onClick={() => void take()}>{tr('Update now')}</button>}
    {stage === 'installed' && <button type="button" className="btn primary tiny" onClick={() => void restart()}>{tr('Restart now')}</button>}
    {(stage === 'offered' || stage === 'none') && <button type="button" className="btn tiny" onClick={dismiss}>{stage === 'offered' ? tr('Later') : tr('Dismiss')}</button>}
  </div>
}
