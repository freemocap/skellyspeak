import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { ToolbarIcon } from '../../../components/controls/ToolbarIcon'
import { DetailDialog } from '../../../components/dialogs/DetailDialog'
import { ResizeHandle, useStoredSize } from '../../../components/layout/ResizeHandle'
import { useWidthTier } from '../../../components/layout/useWidthTier'
import { useI18n } from '../../../components/localization/i18n'
import type { Globe } from '../../../domain/world/globe-grid'
import {
  boardLanguageName,
  rankBoardThreads,
  threadNeedsBridge,
  useBoardStore,
  type BoardAuthorProfileView,
  type BoardLanguageOption,
  type BoardViewTab,
  type SkellyNetNodeView,
} from '../../../state/world/board'
import { Glyph } from '../PixelArt'
import { townNames } from './net'
import { BoardComposer } from './BoardComposer'
import { BoardNetwork } from './BoardNetwork'
import { BoardOriginMap } from './BoardOriginMap'
import { BoardThread } from './BoardThread'
import { BoardTranslators } from './BoardTranslators'

/** SkellyNet Town Message Board dialog: HN/Old-Reddit ranked feed with upvotes,
 * pixel-art neighbor faces & hover mini-maps, actionable leads, voice-first replies/bridging,
 * SkellyNet hub/cable/heartbeat upgrades, regional clusters, and bilingual translators. */
export function BoardScreen({ globe = null, onSelectPlace }: { globe?: Globe | null; onSelectPlace?: (placeId: string) => void }) {
  const open = useBoardStore(state => state.open)
  return open && <Opened globe={globe} onSelectPlace={onSelectPlace} />
}

function Opened({ globe, onSelectPlace }: { globe: Globe | null; onSelectPlace?: (placeId: string) => void }) {
  const tr = useI18n()
  const widthTier = useWidthTier()
  const {
    snapshot,
    initialView,
    focusHubId,
    sortMode,
    scopeMode,
    collapsedIds,
    hiddenThreadIds,
    loading,
    waving,
    busy,
    error,
    hide,
    setSortMode,
    setScopeMode,
    toggleCollapse,
    hideThread,
    unhideThread,
    unhideAllThreads,
    triggerWave,
    createPost,
    replyToThread,
    deleteThread,
    deleteReply,
    toggleVote,
    claimGift,
    markSeen,
    mediateThread,
    translatorMediate,
    hireTranslator,
    upgradeModerator,
    upgradeNode,
    layCable,
    upgradeHeartbeat,
  } = useBoardStore()

  const [view, setView] = useState<BoardViewTab>(initialView)
  useEffect(() => { setView(initialView) }, [initialView])
  const [networkFocusHubId, setNetworkFocusHubId] = useState<string | null>(focusHubId)
  useEffect(() => { setNetworkFocusHubId(focusHubId) }, [focusHubId])
  const [villageFilter, setVillageFilter] = useState<string | null>(null)
  const [hoveredVillageId, setHoveredVillageId] = useState<string | null>(null)
  const [mapOpen, setMapOpen] = useState(false)
  const [topicFilter, setTopicFilter] = useState<{ kind: string; label: string } | null>(null)
  const [translateAll, setTranslateAll] = useState<boolean | null>(null)
  const [languageFilter, setLanguageFilter] = useState('all')
  const [clusterFilter, setClusterFilter] = useState('all')
  const [composerOpen, setComposerOpen] = useState(false)
  const [moreOpen, setMoreOpen] = useState(false)
  const [postLangKey, setPostLangKey] = useState('')
  const [postBody, setPostBody] = useState('')
  const [mapWidth, setMapWidth] = useStoredSize('board_map_width')
  const [dialogHeight, setDialogHeight] = useStoredSize('board_dialog_height')
  const mapPaneRef = useRef<HTMLDivElement>(null)
  const bodyRef = useRef<HTMLDivElement>(null)

  const languages = useMemo(() => snapshot?.languages ?? [], [snapshot?.languages])
  const clusters = useMemo(() => snapshot?.network?.clusters ?? [], [snapshot?.network?.clusters])
  const nodeByVillageId = useMemo(() => {
    const map = new Map<string, SkellyNetNodeView>()
    for (const node of snapshot?.network?.nodes ?? []) {
      map.set(node.villageId, node)
    }
    return map
  }, [snapshot?.network?.nodes])
  const placeByVillageId = useMemo(() => {
    const map = new Map<string, string>()
    for (const [villageId, node] of nodeByVillageId) {
      map.set(villageId, node.placeId)
    }
    return map
  }, [nodeByVillageId])
  const authorById = useMemo(() => {
    const map = new Map<string, BoardAuthorProfileView>()
    for (const profile of snapshot?.authorProfiles ?? []) {
      map.set(profile.npcId, profile)
    }
    return map
  }, [snapshot?.authorProfiles])

  const uniqueLanguages = useMemo(
    () => languages.filter((item, index, list) => list.findIndex(other => other.languageId === item.languageId) === index),
    [languages],
  )

  const selectedLanguage: BoardLanguageOption | null = useMemo(() => {
    if (languages.length === 0) return null
    const chosen = languages.find(item => `${item.languageId}/${item.varietyId}` === postLangKey)
    if (chosen) return chosen
    if (languageFilter !== 'all') {
      const matched = languages.find(item => item.languageId === languageFilter)
      if (matched) return matched
    }
    return languages[0]
  }, [languages, postLangKey, languageFilter])

  useEffect(() => {
    if (languageFilter !== 'all' && uniqueLanguages.length > 0 && !uniqueLanguages.some(item => item.languageId === languageFilter)) {
      setLanguageFilter('all')
    }
  }, [languageFilter, uniqueLanguages])

  useEffect(() => {
    if (clusterFilter !== 'all' && clusters.length > 0 && !clusters.some(item => item.id === clusterFilter)) {
      setClusterFilter('all')
    }
  }, [clusterFilter, clusters])

  const activeVillageId = snapshot?.network.activeVillageId ?? null

  const allMatchingThreads = useMemo(() => {
    let list = snapshot?.threads ?? []
    if (languageFilter !== 'all') {
      list = list.filter(thread => thread.languageId === languageFilter)
    }
    if (clusterFilter !== 'all') {
      const cluster = clusters.find(c => c.id === clusterFilter)
      if (cluster) {
        const allowed = new Set(cluster.villageIds)
        list = list.filter(thread => !thread.villageId || allowed.has(thread.villageId))
      }
    }
    return list
  }, [snapshot?.threads, languageFilter, clusterFilter, clusters])

  const baseThreads = useMemo(
    () => allMatchingThreads.filter(thread => !hiddenThreadIds.has(thread.id)),
    [allMatchingThreads, hiddenThreadIds],
  )
  const hiddenThreads = useMemo(
    () => allMatchingThreads.filter(thread => hiddenThreadIds.has(thread.id)),
    [allMatchingThreads, hiddenThreadIds],
  )

  const matchesHere = (thread: { villageId: string | null }) => {
    if (activeVillageId && thread.villageId === activeVillageId) return true
    const node = thread.villageId ? nodeByVillageId.get(thread.villageId) : null
    return node?.hops === 0
  }

  const matchesConnected = (thread: { authorKind: string; villageId: string | null }) => {
    if (thread.authorKind === 'learner' && !thread.villageId) return true
    if (activeVillageId && thread.villageId === activeVillageId) return true
    const node = thread.villageId ? nodeByVillageId.get(thread.villageId) : null
    return Boolean(node && node.hops !== null)
  }

  const scopeCounts = useMemo(() => ({
    all: baseThreads.length,
    unread: baseThreads.filter(t => t.isNew).length,
    connected: baseThreads.filter(matchesConnected).length,
    here: baseThreads.filter(matchesHere).length,
    hidden: hiddenThreads.length,
  }), [baseThreads, hiddenThreads, activeVillageId, nodeByVillageId])

  const bridgeCount = useMemo(() => {
    if (uniqueLanguages.length < 2) return 0
    return baseThreads.filter(t => threadNeedsBridge(t, uniqueLanguages)).length
  }, [baseThreads, uniqueLanguages])

  const unlinkedNodes = useMemo(
    () => (snapshot?.network?.nodes ?? []).filter(n => n.hops === null && n.villageId !== activeVillageId),
    [snapshot?.network?.nodes, activeVillageId],
  )
  const unlinkedThreadsCount = useMemo(
    () => (snapshot?.threads ?? []).filter(t => !hiddenThreadIds.has(t.id) && !matchesConnected(t)).length,
    [snapshot?.threads, hiddenThreadIds, activeVillageId, nodeByVillageId],
  )

  const filteredThreads = useMemo(() => {
    let list = scopeMode === 'hidden' ? hiddenThreads : baseThreads
    if (topicFilter) {
      list = list.filter(thread =>
        (thread.contextKind && thread.contextKind === topicFilter.kind)
        || thread.topicTag === topicFilter.kind)
    }
    if (villageFilter) {
      list = list.filter(thread =>
        thread.villageId === villageFilter || thread.replies.some(r => r.villageId === villageFilter))
    } else if (scopeMode === 'hidden') {
      // Viewing hidden posts explicitly.
    } else if (clusterFilter !== 'all' || languageFilter !== 'all') {
      // Explicit cluster or language filter lets the learner inspect that subset directly.
      if (scopeMode === 'unread') list = list.filter(thread => thread.isNew)
      else if (scopeMode === 'here') list = list.filter(matchesHere)
    } else if (scopeMode === 'unread') {
      list = list.filter(thread => thread.isNew)
    } else if (scopeMode === 'here') {
      list = list.filter(matchesHere)
    } else if (scopeMode === 'connected') {
      list = list.filter(matchesConnected)
    }
    if (sortMode === 'bridge') {
      list = list.filter(thread => threadNeedsBridge(thread, uniqueLanguages))
    }
    return rankBoardThreads(list, sortMode, nodeByVillageId)
  }, [baseThreads, hiddenThreads, topicFilter, villageFilter, clusterFilter, languageFilter, scopeMode, sortMode, activeVillageId, nodeByVillageId, uniqueLanguages])

  const hasOriginMap = Boolean(snapshot?.unlocked && view === 'feed' && (snapshot.network?.nodes?.length ?? 0) > 0)
  const showCutoffNotice = !villageFilter
    && clusterFilter === 'all'
    && languageFilter === 'all'
    && (scopeMode === 'connected' || scopeMode === 'here')
    && (unlinkedThreadsCount > 0 || unlinkedNodes.length > 0)

  function openNetworkFor(hubId?: string | null) {
    setComposerOpen(false)
    setNetworkFocusHubId(hubId ?? null)
    setView('network')
  }

  const title = view === 'translators' ? tr('Translators') : view === 'network' ? tr('SkellyNet') : tr('SkellyNet Message Board')
  const canMail = Boolean(snapshot && snapshot.unlocked && snapshot.paidRefreshesRemaining > 0)
  const mailDisabled = !snapshot || busy || waving || snapshot.coins < snapshot.paidRefreshCost
  const narrow = widthTier === 'narrow'
  const unreadCount = snapshot?.unreadCount ?? 0
  const villageFilterName = villageFilter ? (nodeByVillageId.get(villageFilter)?.name ?? villageFilter) : null

  function handleSelectPlace(placeId: string) {
    if (!onSelectPlace) return
    hide()
    onSelectPlace(placeId)
  }

  async function submitPost(body: string) {
    if (!selectedLanguage || !snapshot || busy || snapshot.learnerPostsRemaining <= 0) return
    const ok = await createPost({
      languageId: selectedLanguage.languageId,
      varietyId: selectedLanguage.varietyId,
      body,
    })
    if (ok) {
      setPostBody('')
      setComposerOpen(false)
    }
  }

  const dialogClass = [
    'board-dialog world-frame',
    hasOriginMap && 'has-origin-map',
    dialogHeight !== null && 'has-custom-height',
  ].filter(Boolean).join(' ')
  const dialogStyle: CSSProperties | undefined = dialogHeight === null
    ? undefined
    : { '--panel-height': `${Math.round(dialogHeight)}px` } as CSSProperties

  return <DetailDialog title={title} size="wide" className={dialogClass} style={dialogStyle} closeControl="content" onClose={hide}>
    <div ref={bodyRef} className="board-shell">
    <header className="board-head one-row">
      <h2 className="world-heading">{view === 'feed' && widthTier !== 'full' ? tr('Message board') : title}</h2>

      {view === 'feed' && snapshot?.unlocked && uniqueLanguages.length > 1 && (
        <select
          className="board-filter"
          aria-label={tr('Filter by language')}
          value={languageFilter}
          onChange={event => setLanguageFilter(event.target.value)}
        >
          <option value="all">{tr('All')}</option>
          {uniqueLanguages.map(item => (
            <option key={item.languageId} value={item.languageId}>
              {boardLanguageName(tr.locale, item.languageId, item.varietyId)}
            </option>
          ))}
        </select>
      )}

      <div className="board-head-actions">
        {view !== 'feed' ? (
          <button
            type="button"
            className="world-button board-head-btn"
            onClick={() => setView('feed')}
          >
            {tr('Back')}
          </button>
        ) : snapshot?.unlocked ? (
          <>
            <button
              type="button"
              className="world-button board-head-btn board-post-btn"
              aria-label={tr('Post')}
              title={tr('Post')}
              aria-expanded={composerOpen}
              onClick={() => { setMoreOpen(false); setComposerOpen(value => !value) }}
            >
              <ToolbarIcon name="edit" size={16} />
              <span className="board-btn-label">{tr('Post')}</span>
            </button>

            {!narrow && canMail && (
              <button
                type="button"
                className="world-button board-head-btn"
                disabled={mailDisabled}
                aria-label={tr('Call the postman')}
                title={tr('Call the postman')}
                onClick={() => void triggerWave(true)}
              >
                <Glyph name="coin" scale={1} />
                <span className="board-btn-label">{tr('Mail')}</span>
                <span className="board-cost">{tr.number(snapshot.paidRefreshCost)}</span>
              </button>
            )}

            {!narrow && (
              <button
                type="button"
                className="world-button board-head-btn"
                aria-label={tr('SkellyNet')}
                title={tr('SkellyNet')}
                onClick={() => { setComposerOpen(false); setView('network') }}
              >
                <Glyph name="strand" scale={1} />
                <span className="board-btn-label">{tr('SkellyNet')}</span>
              </button>
            )}

            {!narrow && (
              <button
                type="button"
                className="world-button board-head-btn"
                aria-label={tr('Translators')}
                title={tr('Translators')}
                onClick={() => { setComposerOpen(false); setView('translators') }}
              >
                <Glyph name="tongues" scale={1} />
                <span className="board-btn-label">{tr('Translators')}</span>
              </button>
            )}

            {narrow && (
              <div className="board-more">
                <button
                  type="button"
                  className="world-button icon board-head-btn"
                  aria-label={tr('More')}
                  title={tr('More')}
                  aria-expanded={moreOpen}
                  onClick={() => setMoreOpen(value => !value)}
                >
                  <ToolbarIcon name="more" size={16} />
                </button>
                {moreOpen && (
                  <div className="board-more-menu" role="menu">
                    {canMail && (
                      <button
                        type="button"
                        role="menuitem"
                        className="board-more-item"
                        disabled={mailDisabled}
                        onClick={() => { setMoreOpen(false); void triggerWave(true) }}
                      >
                        <Glyph name="coin" scale={1} />
                        <span>{tr('Mail')}</span>
                        <span className="board-cost">{tr.number(snapshot.paidRefreshCost)}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      role="menuitem"
                      className="board-more-item"
                      onClick={() => { setMoreOpen(false); setComposerOpen(false); setView('network') }}
                    >
                      <Glyph name="strand" scale={1} />
                      <span>{tr('SkellyNet')}</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      className="board-more-item"
                      onClick={() => { setMoreOpen(false); setComposerOpen(false); setView('translators') }}
                    >
                      <Glyph name="tongues" scale={1} />
                      <span>{tr('Translators')}</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </>
        ) : null}

        <button
          type="button"
          className="world-button icon board-close"
          aria-label={tr('Close')}
          title={tr('Close')}
          onClick={hide}
        >
          <Glyph name="cross" />
        </button>
      </div>
    </header>

    {error && <p className="board-trouble" role="alert">{error}</p>}
    {waving && <p className="board-status" role="status">{tr('Delivering mail…')}</p>}

    {!snapshot && loading && <p className="world-note board-empty" role="status">{tr('Loading…')}</p>}

    {snapshot && !snapshot.unlocked && (
      <p className="world-note board-empty">{tr('Clear the town square to open the board.')}</p>
    )}

    {snapshot && snapshot.unlocked && view === 'network' && (
      <BoardNetwork
        snapshot={snapshot}
        globe={globe}
        focusHubId={networkFocusHubId}
        busy={busy}
        onUpgradeNode={upgradeNode}
        onLayCable={layCable}
        onUpgradeHeartbeat={upgradeHeartbeat}
        onSelectPlace={onSelectPlace ? handleSelectPlace : undefined}
        onOpenTranslators={() => setView('translators')}
      />
    )}

    {snapshot && snapshot.unlocked && view === 'translators' && (
      <BoardTranslators
        snapshot={snapshot}
        busy={busy}
        onHire={hireTranslator}
        onUpgrade={upgradeModerator}
      />
    )}

    {snapshot && snapshot.unlocked && view === 'feed' && (
      <>
        <div className="board-controls">
          <div className="board-seg" role="tablist" aria-label={tr('Sort')}>
            {(['hot', 'latest', 'top'] as const).map(mode => (
              <button
                key={mode}
                type="button"
                role="tab"
                aria-selected={sortMode === mode}
                className="board-seg-btn"
                onClick={() => setSortMode(mode)}
              >
                {mode === 'hot' ? tr('Hot') : mode === 'latest' ? tr('Latest') : tr('Top')}
              </button>
            ))}
            {uniqueLanguages.length > 1 && (
              <button
                type="button"
                role="tab"
                aria-selected={sortMode === 'bridge'}
                className="board-seg-btn"
                onClick={() => setSortMode('bridge')}
              >
                <span>{tr('Bridge')}</span>
                {bridgeCount > 0 && <span className="board-seg-count">{tr.number(bridgeCount)}</span>}
              </button>
            )}
          </div>

          <div className="board-seg" role="tablist" aria-label={tr('Scope')}>
            {([
              'connected',
              'here',
              ...(scopeCounts.unread > 0 || scopeMode === 'unread' ? ['unread'] as const : []),
              'all',
              ...(scopeCounts.hidden > 0 || scopeMode === 'hidden' ? ['hidden'] as const : []),
            ] as const).map(scope => (
              <button
                key={scope}
                type="button"
                role="tab"
                aria-selected={!villageFilter && scopeMode === scope}
                className="board-seg-btn"
                onClick={() => { setVillageFilter(null); setScopeMode(scope) }}
              >
                <span>
                  {scope === 'all'
                    ? tr('All')
                    : scope === 'unread'
                      ? tr('Unread')
                      : scope === 'hidden'
                        ? tr('Hidden')
                        : scope === 'connected'
                          ? tr('Connected')
                          : tr('Here')}
                </span>
                <span className="board-seg-count">{tr.number(scopeCounts[scope])}</span>
              </button>
            ))}
          </div>

          {hasOriginMap && (
            <button
              type="button"
              className="board-translate-btn board-map-toggle"
              aria-pressed={mapOpen}
              aria-label={tr('Map')}
              title={tr('Map')}
              onClick={() => setMapOpen(value => !value)}
            >
              <Glyph name="map" scale={1} />
              <span>{tr('Map')}</span>
            </button>
          )}

          <button
            type="button"
            className="board-translate-btn"
            aria-pressed={translateAll === true}
            aria-label={tr('Translate all')}
            title={tr('Translate all')}
            onClick={() => setTranslateAll(current => current === true ? false : true)}
          >
            <ToolbarIcon name="translate" size={14} />
            <span className="board-btn-label">{tr('Translate all')}</span>
          </button>

          {unreadCount > 0 && (
            <button
              type="button"
              className="board-unread-btn"
              onClick={() => void markSeen()}
            >
              <span>{tr('{count} new', { count: unreadCount })}</span>
              <span aria-hidden="true">·</span>
              <span>{tr('Mark read')}</span>
            </button>
          )}
        </div>

        {(villageFilterName || topicFilter || (scopeMode === 'hidden' && scopeCounts.hidden > 0)) && (
          <div className="board-active-filter">
            {villageFilterName && <span dir="auto">{villageFilterName}</span>}
            {topicFilter && <span className="board-tag" dir="auto">{topicFilter.label}</span>}
            {(villageFilterName || topicFilter) && (
              <button
                type="button"
                className="board-action"
                onClick={() => { setVillageFilter(null); setTopicFilter(null) }}
              >
                {tr('Clear')}
              </button>
            )}
            {scopeMode === 'hidden' && scopeCounts.hidden > 0 && (
              <button
                type="button"
                className="board-action"
                onClick={() => { unhideAllThreads(); setScopeMode('connected') }}
              >
                {tr('Restore all')}
              </button>
            )}
          </div>
        )}

        {clusters.length > 1 && (
          <div className="board-clusters" role="tablist" aria-label={tr('Regions')}>
            <button
              type="button"
              role="tab"
              aria-selected={clusterFilter === 'all'}
              className="board-cluster-tab"
              onClick={() => setClusterFilter('all')}
            >
              {tr('All')}
            </button>
            {clusters.map(cluster => (
              <button
                key={cluster.id}
                type="button"
                role="tab"
                aria-selected={clusterFilter === cluster.id}
                className="board-cluster-tab"
                dir="auto"
                onClick={() => setClusterFilter(cluster.id)}
              >
                {cluster.label}
              </button>
            ))}
          </div>
        )}

        {composerOpen && (
          <BoardComposer
            className="board-compose"
            label={tr('New post')}
            language={selectedLanguage}
            value={postBody}
            onChange={setPostBody}
            onSubmit={body => { void submitPost(body) }}
            onCancel={() => setComposerOpen(false)}
            submitLabel={tr('Send')}
            placeholder={tr('Write a short note…')}
            disabled={snapshot.learnerPostsRemaining <= 0}
            busy={busy}
            header={
              <>
                {languages.length > 1 ? (
                  <select
                    className="board-filter"
                    aria-label={tr('Language')}
                    value={selectedLanguage ? `${selectedLanguage.languageId}/${selectedLanguage.varietyId}` : ''}
                    onChange={event => setPostLangKey(event.target.value)}
                  >
                    {languages.map(item => (
                      <option key={`${item.languageId}/${item.varietyId}`} value={`${item.languageId}/${item.varietyId}`}>
                        {boardLanguageName(tr.locale, item.languageId, item.varietyId, true)}
                      </option>
                    ))}
                  </select>
                ) : selectedLanguage ? (
                  <span className="board-compose-lang">
                    {boardLanguageName(tr.locale, selectedLanguage.languageId, selectedLanguage.varietyId, true)}
                  </span>
                ) : null}
                <span className="board-compose-limit">
                  {snapshot.learnerPostsRemaining > 0
                    ? tr('Posts left today: {count}', { count: snapshot.learnerPostsRemaining })
                    : tr('No posts left today.')}
                </span>
              </>
            }
          />
        )}

        <div
          className={hasOriginMap ? 'board-split' : undefined}
          data-map-open={mapOpen ? '' : undefined}
          style={hasOriginMap && mapWidth !== null ? { '--board-map-width': `${Math.round(mapWidth)}px` } as CSSProperties : undefined}
        >
          <div className="board-feed-pane">
            {filteredThreads.length === 0 ? (
              !waving && (
                <p className="world-note board-empty">
                  {scopeMode === 'hidden'
                    ? tr('No hidden posts.')
                    : languageFilter !== 'all'
                      ? tr('No posts in this language.')
                      : scopeMode === 'connected' && unlinkedThreadsCount > 0
                        ? tr('No posts on this line yet.')
                        : tr('No posts yet.')}
                </p>
              )
            ) : (
              <div className="board-feed">
                {filteredThreads.map((thread, index) => (
                  <BoardThread
                    key={thread.id}
                    rank={index + 1}
                    thread={thread}
                    languages={languages}
                    translators={snapshot.translators}
                    bridges={snapshot.bridges}
                    coins={snapshot.coins}
                    busy={busy}
                    collapsed={collapsedIds.has(thread.id)}
                    hidden={hiddenThreadIds.has(thread.id)}
                    globe={globe}
                    network={snapshot.network}
                    authorById={authorById}
                    onMediate={mediateThread}
                    onTranslatorMediate={translatorMediate}
                    onReply={replyToThread}
                    onToggleVote={toggleVote}
                    onClaimGift={claimGift}
                    onToggleCollapse={() => toggleCollapse(thread.id)}
                    onHide={hideThread}
                    onUnhide={unhideThread}
                    onDeleteThread={deleteThread}
                    onDeleteReply={deleteReply}
                    onSelectPlace={onSelectPlace ? handleSelectPlace : undefined}
                    onFilterVillage={vid => { setVillageFilter(vid); setScopeMode('connected') }}
                    onFilterTopic={(kind, label) => setTopicFilter({ kind, label })}
                    onHoverVillage={setHoveredVillageId}
                    placeByVillageId={placeByVillageId}
                    nodeByVillageId={nodeByVillageId}
                    translateAll={translateAll}
                  />
                ))}
              </div>
            )}

            {showCutoffNotice && (
              <div className="board-cutoff-bar">
                <div className="board-meta">
                  <Glyph name="strand" scale={1} />
                  <strong>
                    {unlinkedThreadsCount > 0
                      ? tr('{count} posts out of reach', { count: unlinkedThreadsCount })
                      : tr('{count} towns unlinked', { count: unlinkedNodes.length })}
                  </strong>
                  {unlinkedNodes.length > 0 && (
                    <>
                      <span className="board-sep" aria-hidden="true">·</span>
                      <span dir="auto">{townNames(tr, unlinkedNodes.map(n => n.name))}</span>
                    </>
                  )}
                </div>
                <div className="board-cutoff-actions">
                  <button
                    type="button"
                    className="world-button board-dossier-btn"
                    onClick={() => openNetworkFor(unlinkedNodes[0]?.villageId ?? null)}
                  >
                    <Glyph name="strand" scale={1} />
                    <span>{tr('Connect')}</span>
                  </button>
                  {unlinkedThreadsCount > 0 && (
                    <button
                      type="button"
                      className="board-action"
                      onClick={() => setScopeMode('all')}
                    >
                      {tr('Show all')}
                    </button>
                  )}
                </div>
              </div>
            )}

            {canMail && (
              <div className="board-feed-footer">
                <button
                  type="button"
                  className="world-button board-head-btn"
                  disabled={mailDisabled}
                  onClick={() => void triggerWave(true)}
                >
                  <Glyph name="coin" scale={1} />
                  <span>{tr('Call the postman')}</span>
                  <span className="board-cost">{tr.number(snapshot.paidRefreshCost)}</span>
                </button>
                <span className="board-compose-limit">
                  {tr('{count} left today', { count: snapshot.paidRefreshesRemaining })}
                </span>
              </div>
            )}
          </div>

          {hasOriginMap && (
            <>
              <ResizeHandle
                className="board-split-handle"
                label={tr('Resize map panel')}
                axis="x"
                grow={-1}
                size={mapWidth}
                min={240}
                max={680}
                measure={() => mapPaneRef.current?.getBoundingClientRect().width ?? 352}
                onResize={setMapWidth}
              />
              <div ref={mapPaneRef} className="board-map-pane">
                <BoardOriginMap
                  network={snapshot.network}
                  globe={globe}
                  threads={snapshot.threads.filter(t => !hiddenThreadIds.has(t.id))}
                  activeVillageId={activeVillageId}
                  hoveredVillageId={hoveredVillageId}
                  selectedVillageId={villageFilter}
                  onFilterVillage={vid => setVillageFilter(vid)}
                  onSelectPlace={onSelectPlace ? handleSelectPlace : undefined}
                  onOpenNetwork={openNetworkFor}
                />
              </div>
            </>
          )}
        </div>
      </>
    )}
    </div>
    <ResizeHandle
      className="board-dialog-handle"
      label={tr('Resize message board')}
      axis="y"
      grow={1}
      size={dialogHeight}
      min={380}
      max={Math.max(480, Math.round(innerHeight * 0.96))}
      measure={() => bodyRef.current?.closest('dialog')?.getBoundingClientRect().height ?? 680}
      onResize={setDialogHeight}
    />
  </DetailDialog>
}
