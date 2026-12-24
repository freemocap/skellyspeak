import { useI18n } from '../../components/localization/i18n'
import { ToolbarIcon } from '../../components/controls/ToolbarIcon'
import { useNavigationStore } from '../../state/navigation/navigation'

/** Chat, Practice and Progress: the places to go from the world, at the end of the
 * top bar. The world is home and has no button of its own; the wordmark leads back to
 * it. Each destination's icon carries its identity colour; the open one reads as a
 * pressed control. Labels fold away only in the narrow layout. */
export function Destinations() {
  const tr = useI18n()
  const current = useNavigationStore(state =>
    state.page === 'skills'
      ? 'skills'
      : state.page === 'guided' && state.practiceView === 'drill'
        ? 'practice'
        : state.page === 'guided'
          ? 'chat'
          : null,
  )
  const openConversation = useNavigationStore(state => state.openConversation)
  const setPracticeView = useNavigationStore(state => state.setPracticeView)
  const openProgress = useNavigationStore(state => state.openProgress)
  const progressTab = useNavigationStore(state => state.progressTab)
  return <nav className="destinations" aria-label={tr('Main navigation')}>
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
