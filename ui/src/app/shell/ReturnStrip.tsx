import { ToolbarIcon } from '../../components/controls/ToolbarIcon'
import { useI18n } from '../../components/localization/i18n'
import { useNavigationStore } from '../../state/navigation/navigation'

/** The ways back from a destination (Practice, Progress): home to the world, or to
 * the conversation, which stays mounted underneath, so returning restores its draft,
 * scroll position and coach panel. */
export function ReturnStrip() {
  const tr = useI18n()
  const openWorld = useNavigationStore(state => state.openWorld)
  const openConversation = useNavigationStore(state => state.openConversation)
  return <div className="return-strip">
    <button type="button" className="btn" onClick={() => openWorld()}>
      <ToolbarIcon name="globe" /><span>{tr('Back to world')}</span>
    </button>
    <button type="button" className="btn return-to-conversation" onClick={() => openConversation()}>
      <ToolbarIcon name="back" /><span>{tr('Back to conversation')}</span>
    </button>
  </div>
}
