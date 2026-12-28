import type { GuideAction } from '../../../components/learning/GuideActions'
import { useSkillEvidenceStore } from '../../../state/learning/skill-evidence'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ChatSummary, Settings, StoredTurn } from '../../../types'
import type { ConversationSnapshot, Snapshot } from '../../../generated/contracts'
import { conversationTurns } from '../../../domain/conversation/conversation-view'
import { keepList, keepSame } from '../../../domain/conversation/keep-same'
import { replyState } from '../../../domain/conversation/reply-state'
import { currentWorkspace, executeAction, executeFor, knownWorkspace, nativeError, readWorkspace, selectedConversation } from '../../../platform/ipc/workspace'
import { unreportedInput, type InputEvidence } from '../../../domain/learning/evidence/skills'
import { learnedSince } from '../../../domain/learning/evidence/learned-since'
import { reportFault } from '../../../platform/diagnostics/faults'
import { useConversationSnapshot } from './useConversationSnapshot'

/** What was learned comes in steps. It is read once, when none has come for so long. */
const LEARNED_REST_MS = 700

export type Turn = StoredTurn & { pendingText: string }
interface Options {
  settings: Settings | null
  setHistoryOpen: (open: boolean) => void
  resetView: () => void
  active?: boolean
}

/** Native snapshots own messages. Mounting observes; only explicit commands create work. */
export function useConversation({ settings, setHistoryOpen, resetView, active = true }: Options) {
  const [chats, setChats] = useState<ChatSummary[]>([])
  const [currentChatId, setCurrentChatId] = useState<string | null>(null)
  const [openingFailed, setOpeningFailed] = useState(false)
  const observation = useConversationSnapshot(currentChatId, active)
  const { snapshot } = observation
  const shownTurns = useRef<Turn[]>([])
  const turns = useMemo(() => {
    const before = new Map(shownTurns.current.map(turn => [turn.turnId, turn]))
    return keepList(shownTurns.current, snapshot ? conversationTurns(snapshot).map(turn => keepSame(before.get(turn.turnId), { ...turn, pendingText: '' })) : [])
  }, [snapshot?.messages, snapshot?.turns, snapshot?.connection])
  shownTurns.current = turns
  const seen = useRef<ConversationSnapshot | null>(null)
  const learned = useRef(false)
  useEffect(() => {
    if (!snapshot) return
    learned.current ||= learnedSince(seen.current, snapshot)
    seen.current = snapshot
    // As long as somebody waits for an answer the core has better things to do than to go through all that is known.
    if (!learned.current || snapshot.turns.some(turn => turn.state === 'pending')) return
    const timer = setTimeout(() => { learned.current = false; useSkillEvidenceStore.getState().reload() }, LEARNED_REST_MS)
    return () => clearTimeout(timer)
  }, [snapshot])
  const turnsRef = useRef<Turn[]>([])
  turnsRef.current = turns
  const chatIdRef = useRef<{ target: string; native: string; id: string } | null>(null)
  const directoryRef = useRef<Snapshot | null>(null)
  const actionPending = useRef(false)
  const resetRef = useRef(resetView)
  resetRef.current = resetView
  const target = settings?.target_language
  const native = settings?.native_language

  const refresh = useCallback(async (read = currentWorkspace) => {
    const directory = await read()
    directoryRef.current = directory
    setChats(directory.conversations.filter(c => !c.archived && (!target || c.languageId === target))
      .sort((a, b) => b.lastUsed - a.lastUsed)
      .map(c => ({ id: c.id, title: c.title, updated_at: Math.floor(c.lastUsed / 1000) })))
    return directory
  }, [target])

  useEffect(() => {
    // Opening a chat in another language brings the settings along afterwards. When
    // they arrive the right chat is already on screen; only the list is out of date.
    const open = chatIdRef.current
    if (open && open.target === target && open.native === native) {
      void refresh().catch(error => reportFault('Loading conversations', nativeError(error)))
      return
    }
    let disposed = false
    chatIdRef.current = null
    setCurrentChatId(null)
    if (!target || !native) return
    void refresh().then(directory => {
      // A chat opened during this read is the learner's own choice.
      if (disposed || chatIdRef.current) return
      const selected = selectedConversation(directory, target)
      if (!selected) throw new Error('No conversation exists for this language. Start a new conversation.')
      chatIdRef.current = { id: selected.id, target, native }
      setCurrentChatId(selected.id)
      setOpeningFailed(false)
    }).catch(error => {
      if (!disposed) { setOpeningFailed(true); reportFault('Opening conversation', nativeError(error)) }
    })
    return () => { disposed = true }
  }, [target, native, refresh])

  const openChat = useCallback(async (id: string) => {
    // Somebody met before is opened by what is known of them. The list of all the others is read when they are there.
    const here = (directory: Snapshot | null) => directory?.conversations.find(c => c.id === id && !c.archived)
    const known = knownWorkspace(), met = here(known)
    const directory = met ? known! : await refresh(readWorkspace), conversation = met ?? here(directory)
    if (!conversation) throw new Error('Conversation is unavailable.')
    await executeAction(directory, { kind: 'openConversation', conversationId: id })
    if (met) void refresh().catch(error => reportFault('Loading conversations', nativeError(error)))
    resetRef.current()
    chatIdRef.current = { id, target: conversation.languageId, native: conversation.settings.explanationLanguage }
    setCurrentChatId(id)
    setHistoryOpen(false)
  }, [refresh, setHistoryOpen])

  const startNew = useCallback(async () => {
    if (actionPending.current) return
    actionPending.current = true
    try {
      const directory = await refresh(readWorkspace)
      const owner = directory.conversations.find(c => c.id === chatIdRef.current?.id)
      const receipt = await executeAction(directory, owner
        ? { kind: 'createConversation', contactId: owner.contactId, title: 'Conversation' }
        : { kind: 'startChat', languageId: target ?? 'spanish' })
      if (!receipt.entityId) throw new Error('No new conversation identity was returned.')
      await openChat(receipt.entityId)
      await refresh()
    } catch (error) { reportFault('Starting conversation', nativeError(error)) }
    finally { actionPending.current = false }
  }, [openChat, refresh, target])

  const startFromPhrase = useCallback(async (sourceMessageId: string, phrase: string) => {
    if (actionPending.current) return
    actionPending.current = true
    const owner = chatIdRef.current
    try {
      const directory = await refresh(readWorkspace)
      if (!owner || chatIdRef.current?.id !== owner.id) throw new Error('The conversation changed before starting.')
      const conversation = directory.conversations.find(c => c.id === owner.id)
      if (!conversation) throw new Error('Conversation is unavailable.')
      const receipt = await executeAction(directory, { kind: 'startPhraseConversation', sourceMessageId, phrase, contactId: conversation.contactId, expectedRevision: directory.revision })
      if (chatIdRef.current?.id === owner.id) await openChat(receipt.entityId)
      await refresh()
    } finally { actionPending.current = false }
  }, [openChat, refresh])

  const startFromSkill = useCallback(async (language: string, variety: string, skillId: string, subskillId: string | null = null) => {
    if (actionPending.current) throw new Error('A conversation is already being started.')
    actionPending.current = true
    const owner = chatIdRef.current
    try {
      const directory = await refresh(readWorkspace)
      if (!owner || chatIdRef.current?.id !== owner.id) throw new Error('The conversation changed before starting.')
      const receipt = await executeAction(directory, { kind: 'startSkillConversation', sourceConversationId: owner.id, language, variety, skillId, subskillId, expectedRevision: directory.revision })
      if (chatIdRef.current?.id === owner.id) await openChat(receipt.entityId)
      await refresh()
    } finally { actionPending.current = false }
  }, [openChat, refresh])

  const runGuideAction = useCallback(async (action: GuideAction) => {
    if (actionPending.current) throw new Error('A conversation action is already running.')
    actionPending.current = true
    const owner = chatIdRef.current
    try {
      const directory = await refresh(readWorkspace)
      if (!owner || chatIdRef.current?.id !== owner.id) throw new Error('The conversation changed before continuing.')
      const conversation = directory.conversations.find(c => c.id === owner.id)
      if (!conversation) throw new Error('Conversation is unavailable.')
      const receipt = await executeAction(directory, action.kind === 'coach'
        ? { kind: 'askGuideCoach', conversationId: owner.id, text: action.text, guide: action.guide, focus: action.focus, expectedRevision: conversation.revision }
         : action.kind === 'skill'
          ? { kind: 'startSkillConversation', sourceConversationId: owner.id, language: action.guide.language, variety: action.guide.variety, skillId: action.guide.skillId, subskillId: action.subskillId, expectedRevision: directory.revision }
          : { kind: 'startGuideConversation', sourceConversationId: owner.id, guide: action.guide, example: action.example, phrase: action.phrase, expectedRevision: directory.revision })
      if (action.kind !== 'coach' && chatIdRef.current?.id === owner.id) await openChat(receipt.entityId)
      await refresh()
    } finally { actionPending.current = false }
  }, [openChat, refresh])

  const removeChat = useCallback(async (id: string) => {
    const directory = await refresh(readWorkspace)
    const conversation = directory.conversations.find(c => c.id === id)
    if (!conversation) throw new Error('Conversation is unavailable.')
    await executeAction(directory, { kind: 'deleteConversation', conversationId: id, expectedRevision: conversation.revision })
    const next = await refresh()
    if (currentChatId === id) {
      chatIdRef.current = null
      setCurrentChatId(null)
      resetRef.current()
      const selected = selectedConversation(next, target)
      if (selected) await openChat(selected.id)
    }
  }, [currentChatId, openChat, refresh, target])

  const sendMessage = useCallback(async (text: string, expectedConversationId?: string | null, input: InputEvidence = unreportedInput()) => {
    const owner = chatIdRef.current
    if (!owner) throw new Error('No conversation is open.')
    if (expectedConversationId !== undefined && owner.id !== expectedConversationId) throw new Error('The conversation changed before sending.')
    return executeFor(owner.id, expectedRevision => ({ kind: 'sendMessage', conversationId: owner.id, expectedRevision, text, input }))
  }, [])

  return { ...observation, turns, turnsRef, chats, currentChatId, openingFailed, chatIdRef, openChat, startNew, startFromPhrase, startFromSkill, runGuideAction, removeChat, sendMessage,
    snapshot: snapshot?.conversationId === currentChatId ? snapshot : null,
    snapshotRevision: snapshot?.revision ?? -1,
    pendingReply: snapshot?.turns.some(t => t.state === 'pending') ?? false,
    replyActive: snapshot?.turns.some(turn => replyState(turn, snapshot).state === 'pending') ?? false,
    flush: async () => { if (!chatIdRef.current) throw new Error('No conversation is open.') },
  }
}
