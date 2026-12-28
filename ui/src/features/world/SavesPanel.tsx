import { useI18n } from '../../components/localization/i18n'
import { SaveSlots } from '../../components/persistence/SaveSlots'
import { ScenePanel } from './ScenePanel'

/** Title-screen saves manager in the world's wooden frame. */
export function SavesPanel({ onClose }: { onClose: () => void }) {
  const tr = useI18n()
  return <>
    <div className="world-dim" />
    <ScenePanel
      shape="sheet"
      label={tr('Saves')}
      heading={<h2 className="world-heading">{tr('Saves')}</h2>}
      onClose={onClose}
    >
      <SaveSlots variant="world" />
    </ScenePanel>
  </>
}
