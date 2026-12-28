import { useState } from 'react'
import { useI18n } from '../../../components/localization/i18n'
import { ReadingLanguageScope } from '../../../components/reading/ReadingLanguageScope'
import { TargetMessage } from '../../../components/reading/TargetMessage'
import {
  boardLanguageInfo,
  boardLanguageName,
  type BoardLanguageOption,
  type BoardThreadView,
  type MediateBoardThreadInput,
  type MediateBoardThreadResult,
} from '../../../state/world/board'
import { BoardComposer } from './BoardComposer'

const INITIAL_REPLIES = 2

/** Renders any board post, reply, or mediation through SkellySpeak's shared reading scope and message tools. */
function BoardText({ languageId, varietyId, text, side = 'bot', segmentsKey }: {
  languageId: string
  varietyId: string
  text: string
  side?: 'me' | 'bot'
  segmentsKey: string
}) {
  const info = boardLanguageInfo(languageId, varietyId)
  const dir = info?.direction ?? 'auto'
  const rtl = info?.direction === 'rtl'
  return <div className="board-message" dir={dir}>
    <ReadingLanguageScope language={languageId} variety={varietyId || null}>
      <TargetMessage
        layout="compact"
        side={side}
        text={text}
        segments={[]}
        segmentsKey={segmentsKey}
        translation={null}
        romanization={null}
        pronunciation={null}
        translateLabel={null}
        segmentsPending={false}
        lookupWords
        readAloud
        addToDrill
        provenance={null}
        status={null}
        annotation={null}
        speech={null}
        analysis={null}
        focused={false}
        rtl={rtl}
      />
    </ReadingLanguageScope>
  </div>
}

export function BoardThread({ rank, thread, languages, busy, onMediate }: {
  rank: number
  thread: BoardThreadView
  languages: readonly BoardLanguageOption[]
  busy: boolean
  onMediate: (input: MediateBoardThreadInput) => Promise<MediateBoardThreadResult | null>
}) {
  const tr = useI18n()
  const [repliesHidden, setRepliesHidden] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const [bridgeOpen, setBridgeOpen] = useState(false)
  const [selectedLangId, setSelectedLangId] = useState<string>('')
  const [draft, setDraft] = useState('')
  const [hint, setHint] = useState<string | null>(null)
  const [checking, setChecking] = useState(false)

  const bridgedIds = new Set(thread.mediations.map(item => item.targetLanguageId))
  const bridgeTargets = languages.filter((option, index, list) =>
    option.languageId !== thread.languageId
    && !bridgedIds.has(option.languageId)
    && list.findIndex(other => other.languageId === option.languageId) === index)

  const bridgeTarget: BoardLanguageOption | null = bridgeTargets.length === 0
    ? null
    : (bridgeTargets.find(option => option.languageId === selectedLangId) ?? bridgeTargets[0])

  const visibleReplies = repliesHidden ? [] : (expanded ? thread.replies : thread.replies.slice(0, INITIAL_REPLIES))
  const hiddenCount = thread.replies.length - visibleReplies.length
  const authorLabel = thread.authorName || (thread.authorKind === 'learner' ? tr('You') : '')
  const sourceLanguage = boardLanguageName(tr.locale, thread.languageId, thread.varietyId)
  const targetLabel = bridgeTarget ? boardLanguageName(tr.locale, bridgeTarget.languageId, bridgeTarget.varietyId) : ''

  const singleTargetLabel = bridgeTargets.length === 1
    ? boardLanguageName(tr.locale, bridgeTargets[0].languageId, bridgeTargets[0].varietyId)
    : null

  function toggleBridge() {
    if (bridgeOpen) {
      setBridgeOpen(false)
      setHint(null)
      return
    }
    if (bridgeTargets.length > 0 && !bridgeTargets.some(t => t.languageId === selectedLangId)) {
      setSelectedLangId(bridgeTargets[0].languageId)
    }
    setBridgeOpen(true)
    setDraft('')
    setHint(null)
  }

  async function submitMediation(body: string) {
    if (!bridgeTarget || checking || busy) return
    setChecking(true)
    setHint(null)
    const result = await onMediate({
      threadId: thread.id,
      targetLanguageId: bridgeTarget.languageId,
      targetVarietyId: bridgeTarget.varietyId,
      body,
    })
    setChecking(false)
    if (!result) return
    if (result.quality === 'missed') {
      setHint(result.hint)
      return
    }
    setDraft('')
    setHint(null)
    setBridgeOpen(false)
  }

  return <article className="board-thread" aria-label={tr('Thread')}>
    <span className="board-rank" aria-hidden="true">{tr.number(rank)}</span>

    <div className="board-thread-body">
      <div className="board-meta">
        {thread.topicTag && <span className="board-tag" dir="auto">{thread.topicTag}</span>}
        <strong className="board-author" data-learner={thread.authorKind === 'learner' ? '' : undefined} dir="auto">{authorLabel}</strong>
        {thread.villageName && <><span className="board-sep" aria-hidden="true">·</span><span dir="auto">{thread.villageName}</span></>}
        <span className="board-sep" aria-hidden="true">·</span>
        <span>{sourceLanguage}</span>
        <span className="board-sep" aria-hidden="true">·</span>
        <span>{tr('Day {day}', { day: thread.createdDay })}</span>
      </div>

      <BoardText
        languageId={thread.languageId}
        varietyId={thread.varietyId}
        text={thread.body}
        side={thread.authorKind === 'learner' ? 'me' : 'bot'}
        segmentsKey={`thread:${thread.id}`}
      />

      {(bridgeTargets.length > 0 || thread.replies.length > 0) && <div className="board-actions">
        {thread.replies.length > 0 && <button
          type="button"
          className="board-action"
          aria-expanded={!repliesHidden}
          onClick={() => setRepliesHidden(value => !value)}
        >
          {repliesHidden ? tr('Show {count} replies', { count: thread.replies.length }) : tr('Hide replies')}
        </button>}
        {bridgeTargets.length > 0 && <button
          type="button"
          className="board-action"
          aria-expanded={bridgeOpen}
          onClick={toggleBridge}
        >
          {bridgeOpen
            ? tr('Hide bridge')
            : singleTargetLabel
              ? tr('Bridge to {language}', { language: singleTargetLabel })
              : tr('Bridge')}
        </button>}
      </div>}

      {bridgeOpen && bridgeTarget && (
        <BoardComposer
          className="board-mediate"
          label={tr('Bridge in {language}', { language: targetLabel })}
          language={bridgeTarget}
          value={draft}
          onChange={setDraft}
          onSubmit={body => { void submitMediation(body) }}
          onCancel={() => { setBridgeOpen(false); setHint(null) }}
          submitLabel={checking ? tr('Checking…') : tr('Send relay')}
          placeholder={tr('Write the relay in {language}…', { language: targetLabel })}
          busy={checking || busy}
          hint={hint}
          header={
            bridgeTargets.length > 1 ? (
              <select
                className="board-filter"
                aria-label={tr('Language')}
                value={bridgeTarget.languageId}
                onChange={event => { setSelectedLangId(event.target.value); setHint(null) }}
              >
                {bridgeTargets.map(option => (
                  <option key={option.languageId} value={option.languageId}>
                    {boardLanguageName(tr.locale, option.languageId, option.varietyId)}
                  </option>
                ))}
              </select>
            ) : (
              <span className="board-mediate-label">
                {tr('Bridge in {language}', { language: targetLabel })}
              </span>
            )
          }
        />
      )}

      {thread.mediations.length > 0 && <div className="board-children" role="list" aria-label={tr('Bridges')}>
        {thread.mediations.map(mediation => {
          const language = boardLanguageName(tr.locale, mediation.targetLanguageId, mediation.targetVarietyId)
          return <div key={mediation.id} className="board-child board-mediation" role="listitem">
            <div className="board-meta">
              <span>{tr('Bridged to {language}', { language })}</span>
              <span className="board-sep" aria-hidden="true">·</span>
              <span dir="auto">{tr('by {name}', { name: mediation.mediatorName })}</span>
              {mediation.quality === 'partial' && <><span className="board-sep" aria-hidden="true">·</span><span className="board-tag">{tr('Partial')}</span></>}
            </div>
            <BoardText
              languageId={mediation.targetLanguageId}
              varietyId={mediation.targetVarietyId}
              text={mediation.body}
              side={mediation.mediatedBy === 'learner' ? 'me' : 'bot'}
              segmentsKey={`mediation:${mediation.id}`}
            />
          </div>
        })}
      </div>}

      {!repliesHidden && visibleReplies.length > 0 && <div className="board-children" role="list" aria-label={tr('Replies')}>
        {visibleReplies.map(reply => {
          const replyAuthor = reply.authorName || (reply.authorKind === 'learner' ? tr('You') : '')
          const replyLanguage = boardLanguageName(tr.locale, reply.languageId, reply.varietyId)
          return <div key={reply.id} className="board-child board-reply" role="listitem">
            <div className="board-meta">
              <strong className="board-author" data-learner={reply.authorKind === 'learner' ? '' : undefined} dir="auto">{replyAuthor}</strong>
              {reply.villageName && <><span className="board-sep" aria-hidden="true">·</span><span dir="auto">{reply.villageName}</span></>}
              <span className="board-sep" aria-hidden="true">·</span>
              <span>{replyLanguage}</span>
            </div>
            <BoardText
              languageId={reply.languageId}
              varietyId={reply.varietyId}
              text={reply.body}
              side={reply.authorKind === 'learner' ? 'me' : 'bot'}
              segmentsKey={`reply:${reply.id}`}
            />
          </div>
        })}
        {hiddenCount > 0 && <button type="button" className="board-action board-more-replies" onClick={() => setExpanded(true)}>
          {tr('Show {count} more', { count: hiddenCount })}
        </button>}
      </div>}
    </div>
  </article>
}
