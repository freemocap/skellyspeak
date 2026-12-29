import { useEffect, useMemo, useState } from 'react'
import { useI18n } from '../../../components/localization/i18n'
import type { Globe } from '../../../domain/world/globe-grid'
import { boardLanguageName, formatPopulation, type BoardSnapshot, type SkellyNetNodeView } from '../../../state/world/board'
import { Coins } from '../Counters'
import { Glyph } from '../PixelArt'
import { SkellyNetTopology } from './SkellyNetTopology'

const RANK_TIERS = [
  { rank: 1, label: 'Post', cost: 0 },
  { rank: 2, label: 'Relay', cost: 60 },
  { rank: 3, label: 'Exchange', cost: 140 },
  { rank: 4, label: 'Grand hub', cost: 280 },
] as const

const HEARTBEAT_TIERS = [
  { level: 1, cost: 0, posts: 2 },
  { level: 2, cost: 90, posts: 3 },
  { level: 3, cost: 200, posts: 4 },
  { level: 4, cost: 380, posts: 6 },
] as const

/** Visual SkellyNet progression board: live cartographic topology map + interactive
 * branching skill tree for Hub Ranks (1→4), Network Heartbeat (1→4), Undersea Cables,
 * and Language Bridge nodes. */
export function BoardNetwork({ snapshot, globe = null, focusHubId = null, busy, onUpgradeNode, onLayCable, onUpgradeHeartbeat, onSelectPlace, onOpenTranslators }: {
  snapshot: BoardSnapshot
  globe?: Globe | null
  focusHubId?: string | null
  busy: boolean
  onUpgradeNode: (villageId: string) => Promise<boolean>
  onLayCable: (villageA: string, villageB: string) => Promise<boolean>
  onUpgradeHeartbeat: () => Promise<boolean>
  onSelectPlace?: (placeId: string) => void
  onOpenTranslators?: () => void
}) {
  const tr = useI18n()
  const { network } = snapshot

  const [selectedHubId, setSelectedHubId] = useState<string | null>(
    () => focusHubId ?? network.activeVillageId ?? network.nodes[0]?.villageId ?? null,
  )

  useEffect(() => {
    if (focusHubId && network.nodes.some(n => n.villageId === focusHubId)) {
      setSelectedHubId(focusHubId)
    }
  }, [focusHubId, network.nodes])

  const selectedHub: SkellyNetNodeView | null = useMemo(() => {
    if (network.nodes.length === 0) return null
    return network.nodes.find(n => n.villageId === selectedHubId)
      ?? network.nodes.find(n => n.villageId === network.activeVillageId)
      ?? network.nodes[0]
  }, [network.nodes, network.activeVillageId, selectedHubId])

  const selectedLinks = useMemo(() => {
    if (!selectedHub) return 0
    return network.edges.filter(e => e.villageA === selectedHub.villageId || e.villageB === selectedHub.villageId).length
  }, [network.edges, selectedHub])

  return <div className="skellynet-board">
    <div className="board-summary skellynet-summary">
      <div className="skellynet-summary-stats">
        <span className="board-tag">{tr('{count} hubs', { count: network.nodes.length })}</span>
        <span className="board-tag">{tr('{count} links', { count: network.edges.length })}</span>
        <span className="board-tag">{tr('Heartbeat {level}', { level: network.heartbeatLevel })}</span>
      </div>
      <Coins amount={snapshot.coins} small />
    </div>

    {network.nodes.length === 0 ? (
      <p className="world-note board-empty">{tr('Clear a town square to bring a hub online.')}</p>
    ) : (
      <>
        <SkellyNetTopology
          network={network}
          globe={globe}
          selectedId={selectedHub?.villageId ?? null}
          onSelect={setSelectedHubId}
        />

        {/* Hub selector rail when multiple hubs are online */}
        {network.nodes.length > 1 && (
          <div className="skellynet-hub-tabs" role="tablist" aria-label={tr('SkellyNet hubs')}>
            {network.nodes.map(node => {
              const active = node.villageId === selectedHub?.villageId
              return <button
                key={node.villageId}
                type="button"
                role="tab"
                aria-selected={active}
                className="skellynet-hub-tab"
                onClick={() => setSelectedHubId(node.villageId)}
              >
                <span className="skellynet-mini-pips" aria-hidden="true">
                  {[1, 2, 3, 4].map(step => <i key={step} data-on={step <= node.rank ? '' : undefined} />)}
                </span>
                <span dir="auto">{node.name}</span>
                {node.synergyPct > 0 && <small>+{node.synergyPct}%</small>}
              </button>
            })}
          </div>
        )}

        {/* Branching Upgrade Tree */}
        <div className="skellynet-tree">
          {/* Branch 1: Selected Hub Rank Progression Track */}
          {selectedHub && (
            <section className="skellynet-branch" aria-label={tr('SkellyNet hubs')}>
              <div className="skellynet-branch-bar one-row">
                <strong className="skellynet-hub-name" dir="auto">{selectedHub.name}</strong>
                {onSelectPlace && (
                  <button
                    type="button"
                    className="world-button skellynet-locate-btn"
                    onClick={() => onSelectPlace(selectedHub.placeId)}
                  >
                    <Glyph name="map" scale={1} />
                    <span>{tr('Show on map')}</span>
                  </button>
                )}
              </div>
              <div className="skellynet-branch-stats">
                <span>{boardLanguageName(tr.locale, selectedHub.languageId, selectedHub.varietyId)}</span>
                {selectedHub.peopleK != null && selectedHub.peopleK > 0 && <>
                  <span className="board-sep" aria-hidden="true">·</span>
                  <span>{tr('Pop. {count}', { count: formatPopulation(tr.locale, selectedHub.peopleK) })}</span>
                </>}
                <span className="board-sep" aria-hidden="true">·</span>
                <span>{tr('{km} km', { km: selectedHub.maxLinkKm })}</span>
                {selectedHub.feederCount > 0 && <>
                  <span className="board-sep" aria-hidden="true">·</span>
                  <span className="board-tag">
                    {tr('{count} feeders', { count: selectedHub.feederCount })} (+{selectedHub.synergyPct}%)
                  </span>
                </>}
                <span className="board-sep" aria-hidden="true">·</span>
                <span>
                  {selectedHub.hops === 0
                    ? tr('Here')
                    : selectedHub.hops !== null
                      ? tr('{hops} hops', { hops: selectedHub.hops })
                      : tr('Unlinked')}
                </span>
                <span className="board-sep" aria-hidden="true">·</span>
                <span>{tr('{count} links', { count: selectedLinks })}</span>
              </div>

              <div className="skellynet-track" role="list">
                {RANK_TIERS.map((tier, idx) => {
                  const unlocked = selectedHub.rank >= tier.rank
                  const isNext = selectedHub.rank + 1 === tier.rank && selectedHub.upgradeCost > 0
                  const cost = isNext ? selectedHub.upgradeCost : tier.cost
                  const canAfford = snapshot.coins >= cost
                  const state = unlocked ? 'unlocked' : isNext ? 'ready' : 'locked'

                  return <div key={tier.rank} className="skellynet-step" role="listitem">
                    {idx > 0 && (
                      <span
                        className="skellynet-conduit"
                        data-lit={unlocked ? 'full' : isNext ? 'next' : undefined}
                        aria-hidden="true"
                      />
                    )}
                    <div className="skellynet-skill-node" data-state={state}>
                      <div className="skellynet-skill-top">
                        <span className="skellynet-skill-badge">{tr('Rank {rank}', { rank: tier.rank })}</span>
                        <strong className="skellynet-skill-name">{tr(tier.label)}</strong>
                      </div>
                      <div className="skellynet-skill-foot">
                        {unlocked ? (
                          <span className="skellynet-skill-status">{tr('Active')}</span>
                        ) : isNext ? (
                          <button
                            type="button"
                            className="world-button primary skellynet-skill-btn"
                            disabled={busy || !canAfford}
                            onClick={() => void onUpgradeNode(selectedHub.villageId)}
                          >
                            <span>{tr('Upgrade')}</span>
                            <Coins amount={cost} small />
                          </button>
                        ) : (
                          <span className="skellynet-skill-locked">
                            <Glyph name="lock" scale={1} />
                            <span>{tr('Locked')}</span>
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                })}
              </div>
            </section>
          )}

          {/* Branch 2: Postal Heartbeat Track */}
          <section className="skellynet-branch" aria-label={tr('Heartbeat')}>
            <div className="skellynet-branch-bar one-row">
              <strong className="skellynet-hub-name">{tr('Heartbeat')}</strong>
              <span className="board-tag">{tr('Heartbeat {level}', { level: network.heartbeatLevel })}</span>
            </div>

            <div className="skellynet-track" role="list">
              {HEARTBEAT_TIERS.map((tier, idx) => {
                const unlocked = network.heartbeatLevel >= tier.level
                const isNext = network.heartbeatLevel + 1 === tier.level && network.heartbeatUpgradeCost > 0
                const cost = isNext ? network.heartbeatUpgradeCost : tier.cost
                const canAfford = snapshot.coins >= cost
                const state = unlocked ? 'unlocked' : isNext ? 'ready' : 'locked'

                return <div key={tier.level} className="skellynet-step" role="listitem">
                  {idx > 0 && (
                    <span
                      className="skellynet-conduit"
                      data-lit={unlocked ? 'full' : isNext ? 'next' : undefined}
                      aria-hidden="true"
                    />
                  )}
                  <div className="skellynet-skill-node" data-state={state}>
                    <div className="skellynet-skill-top">
                      <span className="skellynet-skill-badge">{tr('Heartbeat {level}', { level: tier.level })}</span>
                    </div>
                    <div className="skellynet-skill-foot">
                      {unlocked ? (
                        <span className="skellynet-skill-status">{tr('Active')}</span>
                      ) : isNext ? (
                        <button
                          type="button"
                          className="world-button primary skellynet-skill-btn"
                          disabled={busy || !canAfford}
                          onClick={() => void onUpgradeHeartbeat()}
                        >
                          <span>{tr('Upgrade heartbeat')}</span>
                          <Coins amount={cost} small />
                        </button>
                      ) : (
                        <span className="skellynet-skill-locked">
                          <Glyph name="lock" scale={1} />
                          <span>{tr('Locked')}</span>
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              })}
            </div>
          </section>

          {/* Branch 3: Crossings (Undersea Cables + Language Bridges) */}
          <div className="skellynet-crossings">
            <section className="skellynet-branch" aria-label={tr('Undersea cables')}>
              <div className="skellynet-branch-bar one-row">
                <strong className="skellynet-hub-name">{tr('Undersea cables')}</strong>
              </div>
              {network.cableOffers.length === 0 ? (
                <p className="world-note">{tr('No distant hubs ready for a cable yet.')}</p>
              ) : (
                <div className="skellynet-cable-grid">
                  {network.cableOffers.map(offer => (
                    <div
                      key={`${offer.villageA}-${offer.villageB}`}
                      className="skellynet-cable-card"
                      data-eligible={offer.eligible ? '' : undefined}
                    >
                      <div className="skellynet-cable-route">
                        <strong dir="auto">{offer.villageAName}</strong>
                        <span className="skellynet-cable-span" aria-hidden="true">
                          <i>{tr('{km} km', { km: offer.distanceKm })}</i>
                        </span>
                        <strong dir="auto">{offer.villageBName}</strong>
                      </div>
                      <div className="skellynet-cable-foot">
                        {!offer.eligible && (
                          <span className="board-tag">{tr('Needs Rank {rank}', { rank: offer.requiredRank })}</span>
                        )}
                        <button
                          type="button"
                          className="world-button primary skellynet-skill-btn"
                          disabled={busy || !offer.eligible || snapshot.coins < offer.costCoins}
                          onClick={() => void onLayCable(offer.villageA, offer.villageB)}
                        >
                          <span>{tr('Lay cable')}</span>
                          <Coins amount={offer.costCoins} small />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="skellynet-branch" aria-label={tr('Active bridges')}>
              <div className="skellynet-branch-bar one-row">
                <strong className="skellynet-hub-name">{tr('Active bridges')}</strong>
                {onOpenTranslators && (
                  <button
                    type="button"
                    className="world-button skellynet-locate-btn"
                    onClick={onOpenTranslators}
                  >
                    <Glyph name="tongues" scale={1} />
                    <span>{tr('Translators')}</span>
                  </button>
                )}
              </div>
              {snapshot.translators.length === 0 && snapshot.bridges.length === 0 ? (
                <p className="world-note">{tr('No active bridges yet.')}</p>
              ) : (
                <div className="skellynet-bridge-list">
                  {snapshot.translators.map(item => (
                    <div key={item.id} className="skellynet-bridge-node" data-paused={item.pausedReason ? '' : undefined}>
                      <strong className="board-pair">
                        {boardLanguageName(tr.locale, item.langA)} ↔ {boardLanguageName(tr.locale, item.langB)}
                      </strong>
                      <span className="skellynet-bridge-meta">
                        <span dir="auto">{item.npcName}</span>
                        <span className="board-sep" aria-hidden="true">·</span>
                        <span>{tr('{fee} coins/msg', { fee: item.feePerTranslation })}</span>
                        {item.pausedReason === 'low_coins' && (
                          <span className="board-tag">{tr('Paused')}</span>
                        )}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      </>
    )}
  </div>
}
