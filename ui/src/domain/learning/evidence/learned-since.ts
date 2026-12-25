import type { ConversationSnapshot, TurnView } from '../../../generated/contracts'
import type { Disposition } from '../../../generated/graph-contracts'

type Seen = Pick<ConversationSnapshot, 'conversationId' | 'turns' | 'revision' | 'contentRevision'>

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

/** What a conversation has to say about the learner: its messages, and what has come of the steps that learn from them. */
const sources = ({ conversationId, turns }: Seen) =>
  JSON.stringify([conversationId, ...turns.map(turn => [turn.id, turn.state, turn.replacedBy, ...learned(turn)])])

/** How far the conversation has come, whatever it was doing. */
const steps = ({ turns }: Seen) => JSON.stringify(turns.map(turn => turn.nativeGraph?.revision))

/** Whether there can be anything new to say about the learner. A conversation changes some forty times over one
 * message, mostly by steps of its own that have nothing to do with that. Whatever has changed without such a step was
 * done elsewhere, and may be what another conversation has found out. */
export function learnedSince(before: Seen | null, now: Seen): boolean {
  if (!before || sources(before) !== sources(now)) return true
  return now.revision !== before.revision && now.contentRevision !== before.contentRevision && steps(before) === steps(now)
}
