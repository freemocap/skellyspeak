import type { ConversationSnapshot, TurnView } from '../../../generated/contracts'
import type { Disposition } from '../../../generated/graph-contracts'

type Seen = Pick<ConversationSnapshot, 'conversationId' | 'turns' | 'revision' | 'contentRevision'> & Partial<Pick<ConversationSnapshot, 'transcriptionAttempts'>>

/** Steps that say something about the learner, by the area their operation belongs to. */
const LEARNING = /^\d+:learning\./
/** What a step can still come out of. */
const OPEN: ReadonlySet<Disposition> = new Set(['Waiting', 'Ready', 'Paused', 'Held', 'Prepared', 'Running', 'Available'])

function learned({ nativeGraph: graph }: TurnView): string[] {
  if (!graph) return []
  return Object.entries(graph.nodes)
    .filter(([node, state]) => !OPEN.has(state) && LEARNING.test(graph.artifact.definition.nodes[node]?.operation ?? ''))
    .map(([node, state]) => `${node}:${state}`)
}

/** What a conversation has to say about the learner: what has come of its messages, and of the steps that learn from them.
 * A message that is only on its way says nothing yet. */
const sources = ({ turns }: Seen) =>
  JSON.stringify(turns.flatMap(turn => {
    const done = turn.state === 'pending' ? [] : [turn.state, turn.replacedBy], known = learned(turn)
    return done.length + known.length ? [[turn.id, ...done, ...known]] : []
  }))

/** Whether anything about the learner may still come out of it. */
const busy = ({ turns }: Seen) => turns.some(turn => turn.state === 'pending'
  || Object.entries(turn.nativeGraph?.nodes ?? {}).some(([node, state]) => OPEN.has(state) && LEARNING.test(turn.nativeGraph!.artifact.definition.nodes[node]?.operation ?? '')))

/** How far the conversation has come, whatever it was doing. */
const steps = ({ turns }: Seen) => JSON.stringify(turns.map(turn => turn.nativeGraph?.revision))
/** What was said into the microphone. That moves a conversation on before anything is known of what it says. */
const heard = ({ transcriptionAttempts }: Seen) => JSON.stringify(transcriptionAttempts?.map(({ id, state }) => [id, state]))

/** Whether there can be anything new to say about the learner. A conversation changes some forty times over one
 * message, mostly by steps of its own that have nothing to do with that. Whatever has changed without such a step was
 * done elsewhere, and may be what another conversation has found out. Opening a conversation teaches nothing, unless the
 * one before it was not done yet. */
export function learnedSince(before: Seen | null, now: Seen): boolean {
  if (!before) return false
  if (before.conversationId !== now.conversationId) return busy(before)
  if (sources(before) !== sources(now)) return true
  return now.revision !== before.revision && now.contentRevision !== before.contentRevision && steps(before) === steps(now) && heard(before) === heard(now)
}
