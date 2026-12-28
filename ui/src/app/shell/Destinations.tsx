import { useI18n } from '../../components/localization/i18n'
import { ToolbarIcon } from '../../components/controls/ToolbarIcon'
import { useNavigationStore } from '../../state/navigation/navigation'

/** World, Chat, Practice and Progress: everywhere to go, side by side in the top bar, so that no page needs a way back
 * of its own. Each icon carries the colour of its place; the open one reads as a pressed control. Labels fold away
 * only in the narrow layout. */
export function Destinations() {
  const tr = useI18n()
  const current = useNavigationStore(state =>
    state.page === 'skills'
      ? 'skills'
      : state.page === 'guided' && state.practiceView === 'drill'
        ? 'practice'
        : state.page === 'guided'
          ? 'chat'
          : 'world',
  )
  const openWorld = useNavigationStore(state => state.openWorld)
  const openConversation = useNavigationStore(state => state.openConversation)
  const setPracticeView = useNavigationStore(state => state.setPracticeView)
  const openProgress = useNavigationStore(state => state.openProgress)
  const progressTab = useNavigationStore(state => state.progressTab)
  return <nav className="destinations" aria-label={tr('Main navigation')}>
    <button type="button" className="destination" data-place="world" aria-current={current === 'world' ? 'page' : undefined} onClick={() => openWorld()}>
      <ToolbarIcon name="globe" /><span>{tr('World')}</span>
    </button>
    <button type="button" className="destination" data-place="chat" aria-current={current === 'chat' ? 'page' : undefined} onClick={() => openConversation()}>
      <ToolbarIcon name="chat" /><span>{tr('Chat')}</span>
    </button>
    <button type="button" className="destination" data-place="practice" aria-current={current === 'practice' ? 'page' : undefined} onClick={() => setPracticeView('drill')}>
      <ToolbarIcon name="practice" /><span>{tr('Practice')}</span>
    </button>
    <button type="button" className="destination" data-place="skills" aria-current={current === 'skills' ? 'page' : undefined} onClick={() => openProgress(progressTab)}>
      <ToolbarIcon name="skills" /><span>{tr('Progress')}</span>
    </button>
  </nav>
}
