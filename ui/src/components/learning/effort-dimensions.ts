import type { ToolbarIconName } from '../controls/ToolbarIcon'
import type { EffortDimension, EffortProgress } from '../../generated/contracts'
export type EffortField = keyof Pick<EffortProgress, 'partnerUnderstood' | 'revisionsSent' | 'practiceAttempts' | 'explorations' | 'bot'>
/** Conversation-scoped units: practice happens in Practice, never in a chat. */
export const conversationUnits: readonly EffortField[] = ['partnerUnderstood', 'revisionsSent', 'explorations', 'bot']
/** The action kinds, each with what earns one (native: learning/effort). One
 * source earns at most one of each kind; deleting the source keeps the count. */
export const effortDimensions: { field: EffortField; dimension: EffortDimension; icon: ToolbarIconName; label: string; description: string }[] = [
  { field: 'partnerUnderstood', dimension: 'partner_understood', icon: 'smile', label: 'Understood',
    description: 'A message that your partner understood' },
  { field: 'revisionsSent', dimension: 'revisions_sent', icon: 'fixes', label: 'Fixes',
    description: 'A message you edited and sent again with different wording.' },
  { field: 'practiceAttempts', dimension: 'practice_attempts', icon: 'practice', label: 'Practice',
    description: 'A recording with at least a third of the phrase' },
  { field: 'bot', dimension: 'bot', icon: 'bot', label: 'Bot',
    description: 'Making a partner, topic or prompt, or opening an AI request' },
  { field: 'explorations', dimension: 'explorations', icon: 'telescope', label: 'Explore',
    description: 'Asking for a translation, meanings, grammar, reply help or cards' },
]
