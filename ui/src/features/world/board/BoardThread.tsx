import { useMemo, useState, type ReactNode } from 'react'
import { useI18n } from '../../../components/localization/i18n'
import { ReadingLanguageScope } from '../../../components/reading/ReadingLanguageScope'
import { TargetMessage } from '../../../components/reading/TargetMessage'
import {
  boardLanguageInfo,
  boardLanguageName,
  type BoardLanguageOption,
  type BoardReplyView,
  type BoardThreadView,
  type MediateBoardThreadInput,
  type MediateBoardThreadResult,
  type ReplyToBoardThreadInput,
  type SkellyNetNodeView,
} from '../../../state/world/board'
import { BoardComposer } from './BoardComposer'

interface ReplyNode {
  reply: BoardReplyView
  replyToName: string
  children: ReplyNode[]
}

const depthSlot = (depth: number): 1 | 2 | 3 | 4 => (((depth - 1) % 4) + 1) as 1 | 2 | 3 | 4

function buildReplyTree(thread: BoardThreadView, rootLabel: string): ReplyNode[] {
  const byId = new Map<string, ReplyNode>()
  const nameById = new Map<string, string>()
  for (const r of thread.replies) {
    nameById.set(r.id, r.authorName || 'Skelly')
  }
  const roots: ReplyNode[] = []
  for (const reply of thread.replies) {
    const parentId = reply.parentReplyId && byId.has(reply.parentReplyId) ? reply.parentReplyId : null
    const node: ReplyNode = {
      reply,
      replyToName: parentId ? (nameById.get(parentId) ?? rootLabel) : rootLabel,
      children: [],
    }
    byId.set(reply.id, node)
    if (parentId) {
      byId.get(parentId)!.children.push(node)
    } else {
      roots.push(node)
    }
  }
  return roots
}

function countSubtree(nodes: readonly ReplyNode[]): number {
  return nodes.reduce((sum, n) => sum + 1 + countSubtree(n.children), 0)
}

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
  const safeVariety = info
    ? (info.varieties.some(item => item.id === varietyId) ? varietyId : info.defaultVariety)
    : null
  const message = (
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
  )
  return <div className="board-message" dir={dir}>
    {info ? (
      <ReadingLanguageScope language={languageId} variety={safeVariety}>
        {message}
      </ReadingLanguageScope>
    ) : message}
  </div>
}

export function BoardThread({ rank, thread, languages, busy, onMediate, onReply, onSelectPlace, placeByVillageId, nodeByVillageId }: {
  rank: number
  thread: BoardThreadView
  languages: readonly BoardLanguageOption[]
  busy: boolean
  onMediate: (input: MediateBoardThreadInput) => Promise<MediateBoardThreadResult | null>
  onReply?: (input: ReplyToBoardThreadInput) => Promise<boolean>
  onSelectPlace?: (placeId: string) => void
  placeByVillageId?: ReadonlyMap<string, string>
  nodeByVillageId?: ReadonlyMap<string, SkellyNetNodeView>
}) {
  const tr = useI18n()
  const [repliesHidden, setRepliesHidden] = useState(false)
  const [folded, setFolded] = useState<ReadonlySet<string>>(() => new Set())
  const [bridgeOpen, setBridgeOpen] = useState(false)
  const [replyTarget, setReplyTarget] = useState<{ parentReplyId: string | null; toName: string } | null>(null)
  const [replyDraft, setReplyDraft] = useState('')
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

  const threadLangOption: BoardLanguageOption = useMemo(
    () => languages.find(item => item.languageId === thread.languageId) ?? {
      languageId: thread.languageId,
      varietyId: thread.varietyId,
      recordingConversationId: null,
    },
    [languages, thread.languageId, thread.varietyId],
  )

  const authorLabel = thread.authorName || (thread.authorKind === 'learner' ? tr('You') : '')
  const sourceLanguage = boardLanguageName(tr.locale, thread.languageId, thread.varietyId)
  const targetLabel = bridgeTarget ? boardLanguageName(tr.locale, bridgeTarget.languageId, bridgeTarget.varietyId) : ''
  const singleTargetLabel = bridgeTargets.length === 1
    ? boardLanguageName(tr.locale, bridgeTargets[0].languageId, bridgeTargets[0].varietyId)
    : null

  const tree = useMemo(() => buildReplyTree(thread, authorLabel), [thread, authorLabel])

  function toggleFold(id: string) {
    setFolded(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function toggleBridge() {
    if (bridgeOpen) {
      setBridgeOpen(false)
      setHint(null)
      return
    }
    if (bridgeTargets.length > 0 && !bridgeTargets.some(t => t.languageId === selectedLangId)) {
      setSelectedLangId(bridgeTargets[0].languageId)
    }
    setReplyTarget(null)
    setBridgeOpen(true)
    setDraft('')
    setHint(null)
  }

  function openReply(parentReplyId: string | null, toName: string) {
    if (replyTarget && replyTarget.parentReplyId === parentReplyId) {
      setReplyTarget(null)
      return
    }
    setBridgeOpen(false)
    setReplyTarget({ parentReplyId, toName })
    setReplyDraft('')
  }

  async function submitReply(body: string) {
    if (!onReply || !replyTarget || busy) return
    const ok = await onReply({
      threadId: thread.id,
      parentReplyId: replyTarget.parentReplyId,
      body,
    })
    if (ok) {
      setReplyDraft('')
      setReplyTarget(null)
      setRepliesHidden(false)
    }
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

  function renderPlace(villageId: string | null, villageName: string) {
    if (!villageName) return null
    const placeId = villageId ? placeByVillageId?.get(villageId) : undefined
    if (placeId && onSelectPlace) {
      return <>
        <span className="board-sep" aria-hidden="true">·</span>
        <button type="button" className="board-place-link" dir="auto" onClick={() => onSelectPlace(placeId)}>
          {villageName}
        </button>
      </>
    }
    return <><span className="board-sep" aria-hidden="true">·</span><span dir="auto">{villageName}</span></>
  }

  function renderBranch(nodes: readonly ReplyNode[], ancestorHasMore: readonly boolean[], depth: number): ReactNode {
    const slot = depthSlot(depth)
    return nodes.map((node, index) => {
      const isLast = index === nodes.length - 1
      const { reply, replyToName, children } = node
      const replyAuthor = reply.authorName || (reply.authorKind === 'learner' ? tr('You') : '')
      const replyLanguage = boardLanguageName(tr.locale, reply.languageId, reply.varietyId)
      const isFolded = folded.has(reply.id)
      const hiddenKids = countSubtree(children)

      return <div key={reply.id} className="board-tree-group" role="listitem">
        <div className="board-tree-row">
          {ancestorHasMore.map((hasMore, colIdx) => (
            <span
              key={colIdx}
              className="board-tree-col"
              data-trunk={hasMore ? '' : undefined}
              data-depth={depthSlot(colIdx + 1)}
              aria-hidden="true"
            />
          ))}
          <span
            className="board-tree-elbow"
            data-last={isLast ? '' : undefined}
            data-depth={slot}
            aria-hidden="true"
          >
            <svg className="board-tree-svg" viewBox="0 0 34 22">
              <path d="M 11 0 L 11 9 Q 11 14 16 14 L 26 14" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
              <polygon points="24,9 33,14 24,19" fill="currentColor" />
            </svg>
          </span>

          <div className="board-tree-card" data-depth={slot} data-learner={reply.authorKind === 'learner' ? '' : undefined}>
            <div className="board-meta">
              {children.length > 0 && <button
                type="button"
                className="board-fold-btn"
                aria-expanded={!isFolded}
                onClick={() => toggleFold(reply.id)}
              >
                {isFolded ? `[+${tr.number(hiddenKids)}]` : '[−]'}
              </button>}
              <strong className="board-author" data-learner={reply.authorKind === 'learner' ? '' : undefined} dir="auto">{replyAuthor}</strong>
              {renderPlace(reply.villageId, reply.villageName)}
              <span className="board-sep" aria-hidden="true">·</span>
              <span>{replyLanguage}</span>
              <span className="board-reply-to" data-depth={slot}>↳ {replyToName}</span>
            </div>
            <BoardText
              languageId={reply.languageId}
              varietyId={reply.varietyId}
              text={reply.body}
              side={reply.authorKind === 'learner' ? 'me' : 'bot'}
              segmentsKey={`reply:${reply.id}`}
            />
            {onReply && <div className="board-actions">
              <button
                type="button"
                className="board-action"
                onClick={() => openReply(reply.id, replyAuthor)}
              >
                {tr('Reply')}
              </button>
            </div>}
          </div>
        </div>
        {!isFolded && children.length > 0 && renderBranch(children, [...ancestorHasMore, !isLast], depth + 1)}
      </div>
    })
  }

  const threadNode = thread.villageId ? nodeByVillageId?.get(thread.villageId) ?? null : null
  const hopLabel = threadNode
    ? threadNode.hops === 0
      ? tr('Here')
      : threadNode.hops !== null
        ? tr('{hops} hops', { hops: threadNode.hops })
        : tr('Unlinked')
    : null

  return <article className="board-thread" aria-label={tr('Thread')}>
    <span className="board-rank" aria-hidden="true">{tr.number(rank)}</span>

    <div className="board-thread-body">
      <div className="board-meta">
        {thread.topicTag && <span className="board-tag" dir="auto">{thread.topicTag}</span>}
        <strong className="board-author" data-learner={thread.authorKind === 'learner' ? '' : undefined} dir="auto">{authorLabel}</strong>
        {renderPlace(thread.villageId, thread.villageName)}
        <span className="board-sep" aria-hidden="true">·</span>
        <span>{sourceLanguage}</span>
        <span className="board-sep" aria-hidden="true">·</span>
        <span>{tr('Day {day}', { day: thread.createdDay })}</span>
        {hopLabel && (
          <span className="board-hop-badge" data-here={threadNode?.hops === 0 ? '' : undefined}>
            {hopLabel}
          </span>
        )}
      </div>

      <BoardText
        languageId={thread.languageId}
        varietyId={thread.varietyId}
        text={thread.body}
        side={thread.authorKind === 'learner' ? 'me' : 'bot'}
        segmentsKey={`thread:${thread.id}`}
      />

      {(onReply || bridgeTargets.length > 0 || thread.replies.length > 0) && <div className="board-actions">
        {onReply && <button
          type="button"
          className="board-action"
          aria-expanded={replyTarget !== null && replyTarget.parentReplyId === null}
          onClick={() => openReply(null, authorLabel)}
        >
          {tr('Reply')}
        </button>}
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

      {replyTarget && onReply && (
        <BoardComposer
          className="board-mediate"
          label={tr('Reply to {name}', { name: replyTarget.toName })}
          language={threadLangOption}
          value={replyDraft}
          onChange={setReplyDraft}
          onSubmit={body => { void submitReply(body) }}
          onCancel={() => setReplyTarget(null)}
          submitLabel={tr('Reply')}
          placeholder={tr('Write a short reply…')}
          busy={busy}
          header={<span className="board-mediate-label">{tr('Reply to {name}', { name: replyTarget.toName })}</span>}
        />
      )}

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

      {!repliesHidden && tree.length > 0 && (
        <div className="board-tree" role="list" aria-label={tr('Replies')}>
          {renderBranch(tree, [], 1)}
        </div>
      )}
    </div>
  </article>
}
