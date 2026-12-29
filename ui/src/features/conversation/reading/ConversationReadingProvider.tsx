import { ReadingConversationContext, ReadingScopeContext } from '../../../components/reading/ReadingContext'
import { useContext, useMemo, useRef, type ReactNode } from 'react'
import type { Conversation, ConversationSnapshot } from '../../../generated/contracts'
import { SavedReadingProvider } from '../../../components/reading/SavedReadingProvider'
import { keepSame } from '../../../domain/conversation/keep-same'
import type { SavedGlossSource } from '../../../domain/reading/saved-gloss-index'

/** Project the already-loaded durable conversation annotations for every surface. Every text on the screen looks for its
 * words in them, so they stay the same for as long as no meaning has changed, whatever else goes on in the talk. */
export function ConversationReadingProvider({ snapshot, conversation, children }: { snapshot: ConversationSnapshot | null; conversation: Conversation | null | undefined; children: ReactNode }) {
  const inheritedScope = useContext(ReadingScopeContext)
  const attribution = useMemo(() => conversation ? { id: conversation.id, language: conversation.languageId } : null, [conversation?.id, conversation?.languageId])
  const shown = useRef<SavedGlossSource[]>([])
  const sources = useMemo<SavedGlossSource[]>(() => {
    if (!snapshot || !conversation || snapshot.conversationId !== conversation.id) return keepSame(shown.current, [])
    const scope = { language: conversation.languageId, variety: conversation.settings.varietyId, explanation: conversation.settings.explanationLanguage, explanationVariety: conversation.settings.explanationVarietyId }
    return keepSame(shown.current, [...snapshot.messages, ...snapshot.coachMessages].filter(message => !message.replacedBy).flatMap(message => [
      ...(message.wordGloss ? [{ text: message.text, segments: message.wordGloss.segments, scope: { ...(message.readingScope ?? scope), language: message.wordGloss.targetLanguageId, explanation: message.wordGloss.explanationLanguageId } }] : []),
      ...(message.suggestedReplies ?? []).map(reply => ({ text: reply.text, segments: reply.segments, scope: message.readingScope ?? scope })),
    ]))
  }, [snapshot?.messages, snapshot?.coachMessages, snapshot?.conversationId, conversation?.id, conversation?.languageId, conversation?.settings.varietyId, conversation?.settings.explanationLanguage, conversation?.settings.explanationVarietyId])
  shown.current = sources
  const scope = useMemo(() => conversation ? { language: conversation.languageId, variety: conversation.settings.varietyId, explanation: conversation.settings.explanationLanguage, explanationVariety: conversation.settings.explanationVarietyId } : inheritedScope,
    [conversation?.languageId, conversation?.settings.varietyId, conversation?.settings.explanationLanguage, conversation?.settings.explanationVarietyId, inheritedScope])
  return <ReadingConversationContext value={attribution}><SavedReadingProvider sources={sources}><ReadingScopeContext value={scope}>{children}</ReadingScopeContext></SavedReadingProvider></ReadingConversationContext>
}
