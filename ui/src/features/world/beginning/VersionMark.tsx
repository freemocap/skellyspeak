import { useEffect } from 'react'
import { useI18n } from '../../../components/localization/i18n'
import { versionName } from '../../../platform/updates/updater'
import { useUpdateStore } from '../../../state/session/update'

/** Which version this is, small, where the app begins. A press asks for a newer one. */
export function VersionMark() {
  const tr = useI18n()
  const { running, read, check } = useUpdateStore()
  useEffect(() => { void read() }, [read])
  return running && <button type="button" className="md-term version-mark" title={tr('Check for updates')} onClick={() => void check(true)}>{versionName(running)}</button>
}
