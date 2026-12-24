import { ShareLogsButton } from '../../components/feedback/ShareLogsButton'
import { useI18n } from '../../components/localization/i18n'
import { DetailDialog } from '../../components/dialogs/DetailDialog'
import { useNavigationStore } from '../../state/navigation/navigation'

/// Secondary destinations, available from the chrome at every window width.
export function MoreDialog() {
  const tr = useI18n()
  const closeOverlay = useNavigationStore((state) => state.closeOverlay)
  const showOverlay = useNavigationStore((state) => state.showOverlay)
  const openProgress = useNavigationStore((state) => state.openProgress)
  const openWorld = useNavigationStore((state) => state.openWorld)
  const open = useNavigationStore((state) => state.overlay === 'more')
  if (!open) return null
  return (
    <DetailDialog title={tr("More")} onClose={closeOverlay}>
      <h2>{tr("More")}</h2>
      <div className="more-actions">
        <ShareLogsButton />
        <button className="btn" onClick={() => openWorld()}>{tr("World")}</button>
        <button className="btn" onClick={() => showOverlay('settings')}>{tr("Settings")}</button>
        <button className="btn" onClick={() => showOverlay('languages')}>{tr("Browse languages")}</button>
        <button className="btn" onClick={() => openProgress('skills')}>{tr("Progress")}</button>
        <button className="btn" onClick={() => showOverlay('activity')}>{tr("AI activity")}</button>
        <button className="btn" onClick={() => window.location.reload()}>{tr("Reload app")}</button>
      </div>
    </DetailDialog>
  )
}
