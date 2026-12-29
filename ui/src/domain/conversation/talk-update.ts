import type { ConversationSnapshot, TalkUpdate } from '../../generated/contracts'

/** The graphs that turns run, by their identity. Thousands of turns share one of them, and it is sent once. */
export type Definitions = Map<string, TalkUpdate['definitions'][string]>

/** What the entries of each list go by. */
const KEYS: Record<string, string> = { messages: 'id', turns: 'id', coachMessages: 'id', transcriptionAttempts: 'id', revisionSuffixCounts: 'turnId' }

type Entry = Record<string, unknown> & { nativeGraph?: { artifact_id: string; artifact: unknown } }

/** A talk as it is after an update. Whatever has not changed in it stays the very same object, so that nothing has to be
 * drawn again for it. */
export function followTalk(before: ConversationSnapshot | null, update: TalkUpdate, definitions: Definitions): ConversationSnapshot {
  if (update.since !== null && !before) throw new Error('A conversation update goes on from something that is not known here.')
  for (const [id, definition] of Object.entries(update.definitions)) if (!definitions.has(id)) definitions.set(id, definition)
  const old = (update.since === null ? {} : before) as Record<string, unknown>
  const talk: Record<string, unknown> = { ...old, ...update.fields, revision: update.revision }
  for (const name of update.gone) delete talk[name]
  for (const [name, { order, changed }] of Object.entries(update.lists)) {
    const key = KEYS[name]
    if (!key) throw new Error(`A conversation has no list of ${name}.`)
    const known = new Map((old[name] as Entry[] | undefined)?.map(entry => [entry[key], entry]))
    talk[name] = order.map(id => {
      const fresh = Object.hasOwn(changed, id) ? changed[id] as Entry : null, entry = fresh ?? known.get(id)
      if (!entry) throw new Error(`An entry is missing in the ${name} of a conversation.`)
      if (fresh?.nativeGraph) {
        const definition = definitions.get(fresh.nativeGraph.artifact_id)
        if (!definition) throw new Error('The graph of a turn is not known here.')
        fresh.nativeGraph.artifact = definition
      }
      return entry
    })
  }
  return talk as unknown as ConversationSnapshot
}
