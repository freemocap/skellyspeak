import { batchRead } from './batch-read'
import { bindRewardOrigin,captureRewardOrigin,inheritRewardOrigin } from './reward-origin'
import { effortPublished } from './effort-events'
import { errorMessage } from '../diagnostics/error-details'
import { invoke } from './native'
import { anythingWritten } from './changes'
import { followTalk,type Definitions } from '../../domain/conversation/talk-update'
import type { Action,Command,Conversation,ConversationSnapshot,PersonaDetails,Receipt,Snapshot,TalkUpdate,TurnHistoryPage } from '../../generated/contracts'

let known: Snapshot | null = null
/** The read that set out last, with what had been written and reported until then. */
let latest: { written: number; told: number; value: Promise<Snapshot>; revision: number | null } | null = null
let reads = 0
let knownRead = 0
/** The newest revision that anything has reported: the workspace moves on by itself while something is answered. */
let told = 0
let connection = 0

/** Coalesce one synchronous notification burst; subsequent reads always observe
 * fresh state, including invalidations received while a prior read is pending. */
export const readWorkspace = batchRead(async () => {
  const read = ++reads, before = { written: anythingWritten(), told }
  const value = invoke<Snapshot>('get_snapshot')
  latest = { ...before, value, revision: null }
  const own = latest
  value.catch(() => { if (latest === own) latest = null })
  const snapshot = await value
  own.revision = snapshot.revision
  if (read > knownRead) { knownRead = read; known = snapshot }
  return snapshot
})

/** The workspace, read again only if anything may have changed it since: something was written, or a conversation has
 * reported a newer revision. Whoever asks while it is being read shares that read. */
export function currentWorkspace(): Promise<Snapshot> {
  if (latest && latest.written === anythingWritten() && (latest.revision === null ? latest.told === told : latest.revision >= told)) return latest.value
  return readWorkspace()
}
/** The workspace as it was read last, whatever has happened since. */
export const knownWorkspace = (): Snapshot | null => known
const reported = (revision: number) => { if (revision > told) told = revision }
/** The revision of the connection that a conversation was read with last. */
export const connectionTold = (): number => connection

/** Commands carry the native session and a unique delivery identity; never retry automatically. */
export function executeAction(snapshot: Pick<Snapshot, 'sessionId'>, action: Action): Promise<Receipt> {
  const command: Command = { sessionId: snapshot.sessionId, actionId: crypto.randomUUID(), action }
  const origin = captureRewardOrigin()
  return invoke<Receipt>('execute_command', { command }).then(receipt => {
    reported(receipt.revision)
    if (['startConversation', 'sendMessage', 'reviseTurn', 'askCoach', 'requestSuggestions', 'requestExplanations', 'reassessFeedback', 'retryReplyHelp', 'coachControl'].includes(action.kind)) bindRewardOrigin(receipt.entityId, origin)
    if (action.kind === 'startConversation') bindRewardOrigin('steering:' + action.conversationId, origin)
    return receipt
  })
}

/** How often a command is tried when the conversation keeps changing under it. */
const ATTEMPTS = 4

/** Carries out what the core checks against the revision of one conversation. The first attempt goes by what was read last,
 * so that nobody waits for a read before it. Word meanings and feedback are filed while the learner writes. Where one of
 * them has arrived since, the core refuses before anything is recorded. It overwrites nothing, so the command can go again
 * on top of what arrived, as long as it is `wanted`. A refusal without any such change has another reason. */
export async function executeFor(conversationId: string, action: (expectedRevision: number) => Action, wanted: () => boolean = () => true): Promise<Receipt> {
  let workspace = known?.conversations.some(({ id }) => id === conversationId) ? known : await readWorkspace()
  for (let attempt = 1; ; attempt += 1) {
    if (!wanted()) throw new Error('Another conversation was opened first.')
    const { sessionId } = workspace, revision = conversationRevision(workspace, conversationId)
    try { return await executeAction(workspace, action(revision)) }
    catch (error) {
      if (!['conflict', 'session_expired'].includes((error as { code?: string } | null)?.code ?? '') || attempt === ATTEMPTS) throw error
      workspace = await readWorkspace()
      if (workspace.sessionId === sessionId && conversationRevision(workspace, conversationId) === revision) throw error
    }
  }
}

/** Reserve an owned generation before any provider work starts. */
export function beginPersonaGeneration(languageId: string, brief: string): Promise<string> {
  const trimmed = brief.trim()
  const origin = captureRewardOrigin()
  return invoke<string>('begin_persona_generation', { languageId, brief: trimmed ? trimmed : null }).then(id => { bindRewardOrigin('persona:' + id, origin); return id })
}

/** Fill a proposal for review; creating the contact remains an explicit action. */
export async function runPersonaGeneration(generationId: string): Promise<PersonaDetails> {
  const result = await invoke<PersonaDetails>('run_persona_generation', { generationId })
  effortPublished()
  return result
}

export function cancelPersonaGeneration(generationId: string): Promise<void> {
  return invoke<void>('cancel_persona_generation', { generationId })
}


/** The one creation action: a persona, its contact, and their first conversation.
 * Returns the conversation to open. */
export async function createContact(languageId: string, details: PersonaDetails): Promise<string> {
  const snapshot = await readWorkspace()
  const receipt = await executeAction(snapshot, { kind: 'createContact', languageId, details })
  return receipt.entityId
}

const conversationReads = new Map<string, Promise<ConversationSnapshot>>()
/** The last answers about the conversations that were watched last, by the name that the core gave each. The next answer
 * goes on from there, so that a long conversation is not sent as a whole with every step in it. */
const followed = new Map<string, { name: string; talk: ConversationSnapshot }[]>()
const definitions: Definitions = new Map()
const FOLLOWED_CONVERSATIONS = 2, FOLLOWED_ANSWERS = 4

function follow(conversationId: string, update: TalkUpdate): ConversationSnapshot {
  const known = followed.get(conversationId) ?? []
  // Whatever goes wrong here, the next answer begins from nothing.
  followed.delete(conversationId)
  const talk = followTalk(known.find(({ name }) => name === update.since)?.talk ?? null, update, definitions)
  followed.set(conversationId, [...known, { name: update.known, talk }].slice(-FOLLOWED_ANSWERS))
  for (const other of [...followed.keys()].slice(0, -FOLLOWED_CONVERSATIONS)) followed.delete(other)
  return talk
}

/** The newest page of a conversation is followed from answer to answer. An older one is asked for as it is. */
export function watchConversation(conversationId: string, afterRevision = -1, before: number | null = null): Promise<ConversationSnapshot> {
  const key = JSON.stringify([conversationId, afterRevision, before])
  const pending = conversationReads.get(key)
  if (pending) return pending
  const known = before === null ? { known: followed.get(conversationId)?.at(-1)?.name ?? '' } : {}
  const read = invoke<ConversationSnapshot | TalkUpdate>('watch_conversation', { conversationId, afterRevision, before, ...known }).then(answer => {
    const snapshot = 'lists' in answer ? follow(conversationId, answer) : answer
    reported(snapshot.revision)
    connection = snapshot.connection?.revision ?? connection
    for (const turn of snapshot.turns) {
      for (const source of turn.awardSources ?? []) inheritRewardOrigin(source, turn.id)
      if (turn.speech) inheritRewardOrigin(turn.speech.id, turn.id)
    }
    return snapshot
  }).finally(() => conversationReads.delete(key))
  conversationReads.set(key, read)
  return read
}

/** What a command about one conversation is checked against: the conversation's own
 * revision. The workspace's also moves with whatever is still being filed about others. */
function conversationRevision(snapshot: Snapshot, conversationId: string): number {
  const conversation = snapshot.conversations.find(entry => entry.id === conversationId)
  if (!conversation) throw new Error('Conversation is unavailable.')
  return conversation.revision
}

export function selectedConversation(snapshot: Snapshot, languageId?: string): Conversation | null {
  return snapshot.conversations.filter(c => !c.archived && (!languageId || c.languageId === languageId))
    .sort((a, b) => b.lastUsed - a.lastUsed || a.id.localeCompare(b.id))[0] ?? null
}

export function nativeError(error: unknown): string {
  return errorMessage(error)
}

/** Older turns keyed by turn, so history reaches turns that never produced a message. */
export function listTurnHistory(conversationId: string, before: string | null, limit = 40): Promise<TurnHistoryPage> {
  return invoke<TurnHistoryPage>('list_turn_history', { conversationId, before, limit })
}
