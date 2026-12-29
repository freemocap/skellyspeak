import { memo } from 'react'
import type { CoachControl } from '../../../generated/contracts'
import type { useMessageSpeech } from '../speech/useMessageSpeech'
import type { SpokenTake } from '../speech/useSpokenTake'
import { ConversationErrorScope } from '../reading/ConversationErrorScope'
import type { PendingMessage } from '../session/usePendingMessage'
import { TurnView, type TurnShape } from './TurnView'

type Retained = ReturnType<typeof useMessageSpeech>['retained']

/** What can be done with a message, by its turn. The page keeps these the same for as long as it is there. */
export interface TurnActions {
  startPhrase: (messageId: string, phrase: string) => Promise<void>
  showActivity: (turnId: string | null) => void
  controlReply: (turnId: string, control: 'retry' | 'resume') => Promise<void>
  retryGloss: (operationId: string) => Promise<void>
  askCoach: (question: string) => void
  select: (id: number, side: 'user' | 'assistant') => void
  tap: (id: number) => void
  play: (messageId: string) => void
  seek: (messageId: string, seconds: number) => void
  stop: () => void
  expandRecording: () => void
  addContext: (turnId: string, note: string) => Promise<void>
  retryHelp: (turnId: string) => Promise<void>
  coach: (turnId: string, control: CoachControl) => Promise<void>
  edit: (turn: TurnShape) => void
}

export interface ConversationTurnProps {
  turn: TurnShape
  conversationId: string | undefined
  /** Only this message of the two, as the coach shows it. */
  onlySide?: 'user' | 'assistant'
  /** A visit is no place to branch off into another chat, and its bubbles are narrow. */
  visiting: boolean
  native: boolean
  pendingEdit?: PendingMessage
  editing: boolean
  editable: boolean
  editDisabled: boolean
  reviewing: boolean
  selectedSide?: 'user' | 'assistant'
  focused: boolean
  rtl: boolean
  /** The partner's voice, as far as it is this message's. */
  speechError?: { text: string; details: unknown }
  retained: Retained | null
  time: number
  playing: boolean
  preparing: boolean
  /** Nothing is played while somebody speaks into the microphone. */
  quiet: boolean
  active: boolean
  rate: number
  volume: number
  recording: SpokenTake | null
  act: TurnActions
}

/** One exchange of the conversation. It is drawn again only when something of its own has changed, however often the
 * conversation around it moves on. */
export const ConversationTurn = memo(function ConversationTurn({ turn, conversationId, onlySide, visiting, native, pendingEdit, editing, editable, editDisabled, reviewing, selectedSide, focused, rtl,
  speechError, retained, time, playing, preparing, quiet, active, rate, volume, recording, act }: ConversationTurnProps) {
  const { turnId } = turn, messageId = turn.assistant?.messageId
  const control = turnId ? (selected: TurnShape, control: CoachControl) => {
    if (!selected.turnId) throw new Error('Coaching source is unavailable.')
    return act.coach(selected.turnId, control)
  } : undefined
  return <ConversationErrorScope conversationId={conversationId} turn={turn.execution}><TurnView
    onlySide={onlySide}
    onStartPhrase={visiting ? undefined : act.startPhrase}
    turn={turn}
    pendingEdit={pendingEdit}
    editing={editing}
    onActivity={() => act.showActivity(turnId ?? null)}
    onReplyControl={turnId ? control => act.controlReply(turnId, control) : undefined}
    onRetryGloss={act.retryGloss}
    reviewing={reviewing}
    onAskCoach={act.askCoach}
    onSelectMessage={act.select}
    selectedSide={selectedSide}
    focused={focused}
    ttsReady={native && Boolean(messageId)}
    speaking={playing}
    speechError={speechError}
    onSpeak={() => { if (messageId) act.play(messageId) }}
    partnerSpeech={native && messageId ? {
      retained, time, playing, preparing, enabled: active && !quiet, rate, volume,
      seek: seconds => act.seek(messageId, seconds), stop: act.stop, toggle: () => act.play(messageId),
    } : undefined}
    recording={recording ? { take: recording, rate, volume, enabled: !quiet, onExpand: act.expandRecording } : undefined}
    rtl={rtl}
    onBubbleTap={act.tap}
    onAddContext={turnId && !turn.replacedBy ? note => act.addContext(turnId, note) : undefined}
    onRetryHelp={turnId ? () => act.retryHelp(turnId) : undefined}
    onCoachControl={control && (async (selected, value) => control(selected, value))}
    editDisabled={editDisabled}
    onEditUser={editable ? act.edit : undefined}
  /></ConversationErrorScope>
})
