import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { useI18n } from '../../../components/localization/i18n'
import { useReadingLookup, useReadingScope } from '../../../components/reading/ReadingContext'
import { ReadingLanguageScope } from '../../../components/reading/ReadingLanguageScope'
import { TargetMessage } from '../../../components/reading/TargetMessage'
import { TargetText } from '../../../components/reading/TargetText'
import type { Globe } from '../../../domain/world/globe-grid'
import {
  boardLanguageInfo,
  boardLanguageName,
  findTranslatorForPair,
  type BoardAuthorProfileView,
  type BoardBridgeEdge,
  type BoardLanguageOption,
  type BoardReplyView,
  type BoardThreadView,
  type BoardTranslatorView,
  type ClaimBoardGiftResult,
  type MediateBoardThreadInput,
  type MediateBoardThreadResult,
  type ReplyToBoardThreadInput,
  type SkellyNetNodeView,
  type SkellyNetSnapshot,
  type ToggleBoardVoteInput,
  type ToggleBoardVoteResult,
  type TranslatorMediateBoardThreadInput,
} from '../../../state/world/board'
import { Glyph } from '../PixelArt'
import { gameSign, isGame, placeNames } from '../town-range'
import { BoardComposer } from './BoardComposer'
import { NeighborAvatar } from './NeighborMiniCard'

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

function formatAge(tr: ReturnType<typeof useI18n>, iso: string): string {
  const ms = Date.parse(iso)
  if (!Number.isFinite(ms)) return tr('Today')
  const diffMin = Math.max(0, Math.floor((Date.now() - ms) / 60_000))
  if (diffMin < 2) return tr('Now')
  if (diffMin < 60) return tr('{count}m ago', { count: diffMin })
  const diffHr = Math.floor(diffMin / 60)
  if (diffHr < 24) return tr('{count}h ago', { count: diffHr })
  const diffDays = Math.floor(diffHr / 24)
  if (diffDays === 1) return tr('Yesterday')
  return tr('{count}d ago', { count: diffDays })
}

/** Renders a scannable headline inside ReadingLanguageScope and fetches its translation when Translate all is on. */
function BoardHeadline({ text, dir, translateAll }: {
  text: string
  dir: 'ltr' | 'rtl' | 'auto'
  translateAll: boolean | null
}) {
  const scope = useReadingScope()
  const lookup = useReadingLookup()
  const [translated, setTranslated] = useState<{ source: string; text: string } | null>(null)
  const sourceKey = scope ? `${scope.language}:${scope.variety ?? ''}:${scope.explanation}:${text}` : null

  useEffect(() => {
    if (translateAll !== true || !scope || !lookup || !sourceKey) return
    if (scope.language === scope.explanation) return
    if (translated?.source === sourceKey) return
    const controller = new AbortController()
    void lookup({ ...scope, text, aid: 'translation' }, controller.signal).then(result => {
      if (!controller.signal.aborted && result.translation) {
        setTranslated({ source: sourceKey, text: result.translation })
      }
    }).catch(() => {})
    return () => { controller.abort() }
  }, [translateAll, scope, lookup, sourceKey, text, translated?.source])

  const shownTranslation = translateAll === true && translated?.source === sourceKey ? translated.text : null
  return <>
    <h3 className="board-headline-text" dir={dir}>
      <TargetText text={text} />
    </h3>
    {shownTranslation && <div className="board-headline-trans" dir="auto">{shownTranslation}</div>}
  </>
}

/** Renders any board headline, post, reply, or mediation through SkellySpeak's shared reading scope and message tools. */
function BoardText({ languageId, varietyId, text, side = 'bot', segmentsKey, headline = false, translateAll = null }: {
  languageId: string
  varietyId: string
  text: string
  side?: 'me' | 'bot'
  segmentsKey: string
  headline?: boolean
  translateAll?: boolean | null
}) {
  const info = boardLanguageInfo(languageId, varietyId)
  const dir = info?.direction ?? 'auto'
  const rtl = info?.direction === 'rtl'
  const safeVariety = info
    ? (info.varieties.some(item => item.id === varietyId) ? varietyId : info.defaultVariety)
    : null
  const bulkReading = translateAll === null ? undefined : { translations: translateAll, phonetics: null }
  const content = headline ? (
    <BoardHeadline text={text} dir={dir} translateAll={translateAll} />
  ) : (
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
      bulkReading={bulkReading}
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
  return <div className={headline ? 'board-message board-headline' : 'board-message'} dir={dir}>
    {info ? (
      <ReadingLanguageScope language={languageId} variety={safeVariety}>
        {content}
      </ReadingLanguageScope>
    ) : content}
  </div>
}

export function BoardThread({
  thread,
  languages,
  translators = [],
  bridges = [],
  coins = 0,
  busy,
  collapsed = false,
  hidden = false,
  globe = null,
  network = null,
  authorById,
  onMediate,
  onTranslatorMediate,
  onReply,
  onToggleVote,
  onClaimGift,
  onToggleCollapse,
  onHide,
  onUnhide,
  onDeleteThread,
  onDeleteReply,
  onSelectPlace,
  onFilterVillage,
  onFilterTopic,
  onHoverVillage,
  placeByVillageId,
  nodeByVillageId,
  translateAll = null,
}: {
  rank?: number
  thread: BoardThreadView
  languages: readonly BoardLanguageOption[]
  translators?: readonly BoardTranslatorView[]
  bridges?: readonly BoardBridgeEdge[]
  coins?: number
  busy: boolean
  collapsed?: boolean
  hidden?: boolean
  globe?: Globe | null
  network?: SkellyNetSnapshot | null
  authorById?: ReadonlyMap<string, BoardAuthorProfileView>
  onMediate: (input: MediateBoardThreadInput) => Promise<MediateBoardThreadResult | null>
  onTranslatorMediate?: (input: TranslatorMediateBoardThreadInput) => Promise<boolean>
  onReply?: (input: ReplyToBoardThreadInput) => Promise<boolean>
  onToggleVote?: (input: ToggleBoardVoteInput) => Promise<ToggleBoardVoteResult | null>
  onClaimGift?: (threadId: string) => Promise<ClaimBoardGiftResult | null>
  onToggleCollapse?: () => void
  onHide?: (threadId: string) => void
  onUnhide?: (threadId: string) => void
  onDeleteThread?: (threadId: string) => Promise<boolean>
  onDeleteReply?: (replyId: string) => Promise<boolean>
  onSelectPlace?: (placeId: string) => void
  onFilterVillage?: (villageId: string) => void
  onFilterTopic?: (kind: string, label: string) => void
  onHoverVillage?: (villageId: string | null) => void
  placeByVillageId?: ReadonlyMap<string, string>
  nodeByVillageId?: ReadonlyMap<string, SkellyNetNodeView>
  translateAll?: boolean | null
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
  const [confirmDeleteThread, setConfirmDeleteThread] = useState(false)
  const [confirmDeleteReplyId, setConfirmDeleteReplyId] = useState<string | null>(null)

  const bridgedIds = new Set(thread.mediations.map(item => item.targetLanguageId))
  const bridgeTargets = languages.filter((option, index, list) =>
    option.languageId !== thread.languageId
    && !bridgedIds.has(option.languageId)
    && list.findIndex(other => other.languageId === option.languageId) === index)

  const bridgeTarget: BoardLanguageOption | null = bridgeTargets.length === 0
    ? null
    : (bridgeTargets.find(option => option.languageId === selectedLangId) ?? bridgeTargets[0])
  const availableTranslator = useMemo(
    () => bridgeTarget ? findTranslatorForPair(translators, bridges, thread.languageId, bridgeTarget.languageId) : null,
    [bridgeTarget, translators, bridges, thread.languageId],
  )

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
  const rootProfile = thread.authorNpcId ? authorById?.get(thread.authorNpcId) ?? null : null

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
      const replyProfile = reply.authorNpcId ? authorById?.get(reply.authorNpcId) ?? null : null
      const isFolded = folded.has(reply.id)
      const hiddenKids = countSubtree(children)
      const replyScore = reply.score ?? 1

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

          <div
            className="board-tree-card"
            data-depth={slot}
            data-learner={reply.authorKind === 'learner' ? '' : undefined}
            data-new={reply.isNew ? '' : undefined}
            onMouseEnter={() => { if (reply.villageId) onHoverVillage?.(reply.villageId) }}
          >
            <div className="board-meta">
              {children.length > 0 && <button
                type="button"
                className="board-fold-btn"
                aria-expanded={!isFolded}
                onClick={() => toggleFold(reply.id)}
              >
                {isFolded ? `[+${tr.number(hiddenKids)}]` : '[−]'}
              </button>}
              <NeighborAvatar
                profile={replyProfile}
                isLearner={reply.authorKind === 'learner'}
                size="sm"
                globe={globe}
                network={network}
                onSelectPlace={onSelectPlace}
                onFilterVillage={onFilterVillage}
              />
              <strong className="board-author" data-learner={reply.authorKind === 'learner' ? '' : undefined} dir="auto">{replyAuthor}</strong>
              {renderPlace(reply.villageId, reply.villageName)}
              <span className="board-sep" aria-hidden="true">·</span>
              <span>{replyLanguage}</span>
              <span className="board-reply-to" data-depth={slot}>↳ {replyToName}</span>
              <span className="board-sep" aria-hidden="true">·</span>
              <span className="board-age">{formatAge(tr, reply.createdAt)}</span>
              {reply.isNew && <span className="board-new-pill">{tr('New')}</span>}
            </div>
            <BoardText
              languageId={reply.languageId}
              varietyId={reply.varietyId}
              text={reply.body}
              side={reply.authorKind === 'learner' ? 'me' : 'bot'}
              segmentsKey={`reply:${reply.id}`}
              translateAll={translateAll}
            />
            <div className="board-actions">
              {onToggleVote && (
                <button
                  type="button"
                  className="board-reply-vote"
                  aria-pressed={Boolean(reply.learnerUpvoted)}
                  aria-label={tr('Upvote')}
                  onClick={() => void onToggleVote({ targetKind: 'reply', targetId: reply.id })}
                >
                  <span aria-hidden="true">▲</span>
                  <span>{tr.number(replyScore)}</span>
                </button>
              )}
              {onReply && <button
                type="button"
                className="board-action"
                onClick={() => openReply(reply.id, replyAuthor)}
              >
                {tr('Reply')}
              </button>}
              {onDeleteReply && (
                confirmDeleteReplyId === reply.id ? (
                  <>
                    <button
                      type="button"
                      className="board-action board-action-danger"
                      disabled={busy}
                      onClick={() => {
                        setConfirmDeleteReplyId(null)
                        void onDeleteReply(reply.id)
                      }}
                    >
                      {tr('Confirm delete')}
                    </button>
                    <button
                      type="button"
                      className="board-action"
                      onClick={() => setConfirmDeleteReplyId(null)}
                    >
                      {tr('Cancel')}
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    className="board-action board-action-muted"
                    disabled={busy}
                    onClick={() => setConfirmDeleteReplyId(reply.id)}
                  >
                    {tr('Delete')}
                  </button>
                )
              )}
            </div>
          </div>
        </div>
        {!isFolded && children.length > 0 && renderBranch(children, [...ancestorHasMore, !isLast], depth + 1)}
      </div>
    })
  }

  const threadNode = thread.villageId ? nodeByVillageId?.get(thread.villageId) ?? null : null
  const isHere = threadNode?.hops === 0
  const hopLabel = threadNode
    ? isHere
      ? tr('Here')
      : threadNode.hops !== null
        ? tr('{count} towns away', { count: threadNode.hops })
        : tr('Unlinked')
    : null
  const score = thread.score ?? 1
  const ageLabel = formatAge(tr, thread.lastActivityAt || thread.createdAt)
  const isGiftLead = thread.leadKind === 'gift'
  const hasLead = isGiftLead
    ? Boolean(thread.leadItemLabel || thread.leadItemId)
    : Boolean(thread.leadKind && thread.leadPlaceId)
  const leadText = isGiftLead
    ? (thread.leadItemLabel || thread.leadItemId || '')
    : thread.leadKind === 'rescue'
      ? tr('Help {name}', { name: thread.leadNpcName })
      : tr('Visit {place}', { place: thread.leadNpcName })
  const topicKind = thread.contextKind || thread.topicTag || ''
  const topicLabel = thread.contextLabel || thread.topicTag || ''

  return (
    <article
      className="board-thread"
      data-here={isHere ? '' : undefined}
      data-new={thread.isNew ? '' : undefined}
      data-collapsed={collapsed ? '' : undefined}
      aria-label={tr('Thread')}
      onMouseEnter={() => onHoverVillage?.(thread.villageId)}
      onMouseLeave={() => onHoverVillage?.(null)}
      onFocus={() => onHoverVillage?.(thread.villageId)}
    >
      <div className="board-vote-rail">
        <button
          type="button"
          className="board-vote-btn"
          aria-pressed={Boolean(thread.learnerUpvoted)}
          aria-label={tr('Upvote')}
          title={tr('Upvote')}
          disabled={!onToggleVote}
          onClick={() => { if (onToggleVote) void onToggleVote({ targetKind: 'thread', targetId: thread.id }) }}
        >
          <span className="board-vote-arrow" aria-hidden="true">▲</span>
          <span className="board-vote-score">{tr.number(score)}</span>
        </button>
        {!collapsed && (
          <NeighborAvatar
            profile={rootProfile}
            isLearner={thread.authorKind === 'learner'}
            size="md"
            globe={globe}
            network={network}
            onSelectPlace={onSelectPlace}
            onFilterVillage={onFilterVillage}
          />
        )}
      </div>

      <div className="board-thread-body">
        <div className="board-meta">
          {onToggleCollapse && (
            <button
              type="button"
              className="board-fold-btn"
              aria-expanded={!collapsed}
              aria-label={collapsed ? tr('Expand thread') : tr('Collapse thread')}
              title={collapsed ? tr('Expand thread') : tr('Collapse thread')}
              onClick={onToggleCollapse}
            >
              {collapsed ? '[+]' : '[−]'}
            </button>
          )}
          {thread.isNew && <span className="board-new-pill">{tr('New')}</span>}
          {topicLabel ? (
            onFilterTopic && topicKind ? (
              <button
                type="button"
                className="board-context-chip board-context-btn"
                data-kind={thread.contextKind || 'local'}
                title={isGame(thread.contextKind) ? placeNames(tr)[thread.contextKind] : undefined}
                dir="auto"
                onClick={() => onFilterTopic(topicKind, topicLabel)}
              >
                {isGame(thread.contextKind) && <Glyph name={gameSign(thread.contextKind)} scale={1} />}{topicLabel}
              </button>
            ) : thread.contextLabel ? (
              <span className="board-context-chip" data-kind={thread.contextKind || 'local'} title={isGame(thread.contextKind) ? placeNames(tr)[thread.contextKind] : undefined} dir="auto">
                {isGame(thread.contextKind) && <Glyph name={gameSign(thread.contextKind)} scale={1} />}{thread.contextLabel}
              </span>
            ) : (
              <span className="board-tag" dir="auto">{thread.topicTag}</span>
            )
          ) : null}
          <strong className="board-author" data-learner={thread.authorKind === 'learner' ? '' : undefined} dir="auto">{authorLabel}</strong>
          {renderPlace(thread.villageId, thread.villageName)}
          <span className="board-sep" aria-hidden="true">·</span>
          <span>{sourceLanguage}</span>
          <span className="board-sep" aria-hidden="true">·</span>
          <span className="board-age">{ageLabel}</span>
          {hopLabel && (
            <span className="board-hop-badge" data-here={isHere ? '' : undefined}>
              {hopLabel}
            </span>
          )}
          {collapsed && thread.replies.length > 0 && (
            <span className="board-tag">{tr('{count} replies', { count: thread.replies.length })}</span>
          )}
        </div>

        {thread.title && (
          <BoardText
            languageId={thread.languageId}
            varietyId={thread.varietyId}
            text={thread.title}
            side={thread.authorKind === 'learner' ? 'me' : 'bot'}
            segmentsKey={`title:${thread.id}`}
            headline
            translateAll={translateAll}
          />
        )}

        {!collapsed && <>
        <BoardText
          languageId={thread.languageId}
          varietyId={thread.varietyId}
          text={thread.body}
          side={thread.authorKind === 'learner' ? 'me' : 'bot'}
          segmentsKey={`thread:${thread.id}`}
          translateAll={translateAll}
        />

        {hasLead && (
          <div className="board-lead-bar" data-kind={thread.leadKind} data-resolved={thread.leadResolved ? '' : undefined}>
            <Glyph name={isGiftLead ? 'bag' : thread.leadKind === 'rescue' ? 'thorn' : 'map'} scale={1.15} />
            <span className="board-lead-text" dir="auto">{leadText}</span>
            {thread.leadResolved ? (
              <span className="board-lead-done">{isGiftLead ? tr('Claimed') : tr('Done')}</span>
            ) : isGiftLead ? (
              onClaimGift && (
                <button
                  type="button"
                  className="world-button primary board-lead-go"
                  disabled={busy}
                  onClick={() => void onClaimGift(thread.id)}
                >
                  {tr('Claim')}
                </button>
              )
            ) : (
              <>
                {thread.leadRewardCoins > 0 && (
                  <span className="board-lead-reward">
                    <Glyph name="coin" scale={1} />
                    <span>+{tr.number(thread.leadRewardCoins)}</span>
                  </span>
                )}
                {onSelectPlace && thread.leadPlaceId && (
                  <button
                    type="button"
                    className="world-button board-lead-go"
                    onClick={() => onSelectPlace(thread.leadPlaceId!)}
                  >
                    {tr('Go')}
                  </button>
                )}
              </>
            )}
          </div>
        )}

        {(onReply || bridgeTargets.length > 0 || thread.replies.length > 0 || onHide || onUnhide || onDeleteThread) && <div className="board-actions">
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
            title={tr('Translate this post yourself')}
            onClick={toggleBridge}
          >
            {bridgeOpen
              ? tr('Hide bridge')
              : singleTargetLabel
                ? tr('Bridge to {language}', { language: singleTargetLabel })
                : tr('Bridge')}
          </button>}
          {bridgeTarget && availableTranslator && onTranslatorMediate && (
            <button
              type="button"
              className="board-action board-translator-action"
              disabled={busy || coins < availableTranslator.feePerTranslation}
              title={tr('Pay {name} to translate this post', { name: availableTranslator.npcName })}
              onClick={() => void onTranslatorMediate({
                threadId: thread.id,
                targetLanguageId: bridgeTarget.languageId,
                targetVarietyId: bridgeTarget.varietyId,
              })}
            >
              <span>{tr('Ask {name}', { name: availableTranslator.npcName })}</span>
              <Glyph name="coin" scale={1} />
              <span className="board-cost">{tr.number(availableTranslator.feePerTranslation)}</span>
            </button>
          )}
          {hidden && onUnhide ? (
            <button
              type="button"
              className="board-action"
              onClick={() => onUnhide(thread.id)}
            >
              {tr('Restore')}
            </button>
          ) : onHide ? (
            <button
              type="button"
              className="board-action board-action-muted"
              onClick={() => onHide(thread.id)}
            >
              {tr('Hide')}
            </button>
          ) : null}
          {onDeleteThread && (
            confirmDeleteThread ? (
              <>
                <button
                  type="button"
                  className="board-action board-action-danger"
                  disabled={busy}
                  onClick={() => {
                    setConfirmDeleteThread(false)
                    void onDeleteThread(thread.id)
                  }}
                >
                  {tr('Confirm delete')}
                </button>
                <button
                  type="button"
                  className="board-action"
                  onClick={() => setConfirmDeleteThread(false)}
                >
                  {tr('Cancel')}
                </button>
              </>
            ) : (
              <button
                type="button"
                className="board-action board-action-muted"
                disabled={busy}
                onClick={() => setConfirmDeleteThread(true)}
              >
                {tr('Delete')}
              </button>
            )
          )}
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
                translateAll={translateAll}
              />
            </div>
          })}
        </div>}

        {!repliesHidden && tree.length > 0 && (
          <div className="board-tree" role="list" aria-label={tr('Replies')}>
            {renderBranch(tree, [], 1)}
          </div>
        )}
        </>}
      </div>
    </article>
  )
}
