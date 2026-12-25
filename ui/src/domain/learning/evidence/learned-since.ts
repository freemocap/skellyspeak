import type { ConversationSnapshot, TurnView } from '../../../generated/contracts'
import type { Disposition } from '../../../generated/graph-contracts'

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

/** What a conversation has to say about the learner: its messages, and what has come of the steps that learn from
 * them. A conversation changes some forty times over one message, and evidence stays the same through most of
 * it, so whoever shows evidence reads it again when this has changed. */
export function evidenceSources({ conversationId, turns }: Pick<ConversationSnapshot, 'conversationId' | 'turns'>): string {
  return JSON.stringify([conversationId, ...turns.map(turn => [turn.id, turn.state, turn.replacedBy, ...learned(turn)])])
}
