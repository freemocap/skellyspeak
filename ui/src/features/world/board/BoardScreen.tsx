import { useEffect, useMemo, useState } from 'react'
import { ToolbarIcon } from '../../../components/controls/ToolbarIcon'
import { DetailDialog } from '../../../components/dialogs/DetailDialog'
import { useWidthTier } from '../../../components/layout/useWidthTier'
import { useI18n } from '../../../components/localization/i18n'
import type { Globe } from '../../../domain/world/globe-grid'
import {
  boardLanguageName,
  useBoardStore,
  type BoardLanguageOption,
  type BoardViewTab,
  type SkellyNetNodeView,
} from '../../../state/world/board'
import { Glyph } from '../PixelArt'
import { BoardComposer } from './BoardComposer'
import { BoardNetwork } from './BoardNetwork'
import { BoardThread } from './BoardThread'
import { BoardTranslators } from './BoardTranslators'

/** SkellyNet Town Message Board dialog: tree-arrow feed, voice-first posts/replies/bridging,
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
    loading,
    waving,
    busy,
    error,
    hide,
    triggerWave,
    createPost,
    replyToThread,
    mediateThread,
    hireTranslator,
    upgradeModerator,
    upgradeNode,
    layCable,
    upgradeHeartbeat,
  } = useBoardStore()

  const [view, setView] = useState<BoardViewTab>(initialView)
  useEffect(() => { setView(initialView) }, [initialView])
  const [languageFilter, setLanguageFilter] = useState('all')
  const [clusterFilter, setClusterFilter] = useState('all')
  const [composerOpen, setComposerOpen] = useState(false)
  const [moreOpen, setMoreOpen] = useState(false)
  const [postLangKey, setPostLangKey] = useState('')
  const [postBody, setPostBody] = useState('')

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

  const filteredThreads = useMemo(() => {
    const all = snapshot?.threads ?? []
    const byLang = languageFilter === 'all' ? all : all.filter(thread => thread.languageId === languageFilter)
    if (clusterFilter === 'all') return byLang
    const cluster = clusters.find(c => c.id === clusterFilter)
    if (!cluster) return byLang
    const allowed = new Set(cluster.villageIds)
    return byLang.filter(thread => !thread.villageId || allowed.has(thread.villageId))
  }, [snapshot?.threads, languageFilter, clusterFilter, clusters])

  const title = view === 'translators' ? tr('Translators') : view === 'network' ? tr('SkellyNet') : tr('Board')
  const canMail = Boolean(snapshot && snapshot.unlocked && snapshot.paidRefreshesRemaining > 0)
  const mailDisabled = !snapshot || busy || waving || snapshot.coins < snapshot.paidRefreshCost
  const narrow = widthTier === 'narrow'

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

  return <DetailDialog title={title} size="wide" className="board-dialog world-frame" closeControl="content" onClose={hide}>
    <header className="board-head one-row">
      <h2 className="world-heading">{title}</h2>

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
        focusHubId={focusHubId}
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

        {filteredThreads.length === 0 ? (
          !waving && (
            <p className="world-note board-empty">
              {languageFilter === 'all' ? tr('No posts yet.') : tr('No posts in this language.')}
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
                busy={busy}
                onMediate={mediateThread}
                onReply={replyToThread}
                onSelectPlace={onSelectPlace ? handleSelectPlace : undefined}
                placeByVillageId={placeByVillageId}
                nodeByVillageId={nodeByVillageId}
              />
            ))}
          </div>
        )}
      </>
    )}
  </DetailDialog>
}
