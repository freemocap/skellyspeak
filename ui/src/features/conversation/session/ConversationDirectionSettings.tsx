import catalog from '../../../generated/skill-catalogs/catalog.json'
import { ErrorNotice } from '../../../components/feedback/ErrorNotice'
import { useState } from 'react'
import type { ConversationDirection, Snapshot, TopicCard } from '../../../generated/contracts'
import { useI18n } from '../../../components/localization/i18n'
import { TargetText } from '../../../components/reading/TargetText'
import { executeAction, nativeError, readWorkspace } from '../../../platform/ipc/workspace'
import { ConversationPromptCreator } from './ConversationPromptCreator'
import { SKILL_FOCUS_LABELS, TIME_FRAME_LABELS } from './StartChoices'

/** Reopens the same creator for subsequent turns; native applies settings and saved topics together. */
export function ConversationDirectionSettings({ conversationId, topics, direction }: { conversationId: string; topics: TopicCard[]; direction: ConversationDirection }) {
  const tr = useI18n()
  const [workspace, setWorkspace] = useState<Snapshot | null>(null)
  const [error, setError] = useState<string | null>(null)
  const owner = workspace?.conversations.find(item => item.id === conversationId)
  const contact = workspace?.contacts.find(item => item.id === owner?.contactId)
  const persona = workspace?.personas.find(item => item.id === contact?.personaId)
  const language = workspace?.languages.find(item => item.id === owner?.languageId)
  const topic = direction.topic?.kind === 'skill' ? tr(catalog.find(skill => direction.topic?.kind === 'skill' && skill.id === direction.topic.skillId)?.label ?? direction.topic.skillId) : direction.topic?.kind === 'custom' ? direction.topic.text : direction.topic?.kind === 'builtin' ? <TargetText text={topics.find(item => direction.topic?.kind === 'builtin' && item.id === direction.topic.id)?.target ?? ''} /> : direction.topic?.kind === 'coach' ? tr(SKILL_FOCUS_LABELS[direction.topic.mode]) : tr('Partner chooses')
  return <section className="conversation-settings-group" aria-label={tr('Topic')}><h3>{tr('Topic')}</h3><div>
    <p className="prompt-topic-summary">{topic} · {tr(TIME_FRAME_LABELS[direction.timeReference])}</p>
    <button type="button" className="btn" onClick={async () => { setError(null); try { setWorkspace(await readWorkspace()) } catch (reason) { setError(nativeError(reason)) } }}>{tr('Conversation Prompt Creator')}</button>
    {error && <ErrorNotice as="p" error={error}>{error}</ErrorNotice>}
    {workspace && owner && persona && language && <ConversationPromptCreator conversationId={conversationId} initial={{ difficulty: owner.settings.difficulty, varietyId: owner.settings.varietyId, direction: owner.settings.direction }} topics={topics} savedTopics={workspace.savedTopics} language={language} persona={persona.details} onClose={() => setWorkspace(null)} onApply={async (configuration, additions, deletions) => {
      await executeAction(workspace, { kind: 'updateConversationPrompt', conversationId, configuration, additions, deletions, expectedRevision: workspace.revision, expectedSettingsRevision: owner.settingsRevision })
    }} />}
  </div></section>
}
