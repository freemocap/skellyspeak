import type { ToolbarIconName } from '../../../../components/controls/ToolbarIcon'
import type { AnswerWay } from '../../../../generated/contracts'
import { messageKey } from '../../../../domain/localization'

/** What the ways to answer are called, what each of them is, and its sign. */
export const WAY_NAMES: Record<AnswerWay, { name: string; short: string; about: string; icon: ToolbarIconName }> = {
  said: { name: messageKey('Say it'), short: messageKey('Say'), about: messageKey('Aloud, in your own words'), icon: 'mic' },
  typed: { name: messageKey('Type it'), short: messageKey('Type'), about: messageKey('In your own words, on the keyboard'), icon: 'keyboard' },
  built: { name: messageKey('Build it'), short: messageKey('Build'), about: messageKey('Choose words, turn them to the form you need, and put them in order'), icon: 'blocks' },
  picked: { name: messageKey('Pick it'), short: messageKey('Pick'), about: messageKey('Find a line that answers'), icon: 'choices' },
}
