import { useEffect, useRef, useState } from 'react'
import { InfoTip } from '../../../components/controls/InfoTip'
import { useI18n } from '../../../components/localization/i18n'
import type { Globe } from '../../../domain/world/globe-grid'
import { boardLanguageName, formatPopulation, type BoardSnapshot } from '../../../state/world/board'
import { Coins } from '../Counters'
import { Glyph } from '../PixelArt'
import { GameSigns, RangeFold } from '../RangeFold'
import { beatGains, linkedTo, missOf, RANKS, townNames, type Net, type NetNode } from './net'
import { Offer, Pips, RankOffer } from './Offer'
import { SkellyNetTopology } from './SkellyNetTopology'

/** The network on a map of its own, and everything that coins can make of it: the rank of each hub, the heartbeat and
 * undersea cables. Each says what it brings before it says what it costs. */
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
  const { coins, translators, bridges } = snapshot, network: Net = snapshot.network, { nodes, edges, cableOffers, heartbeatLevel, heartbeatUpgradeCost } = network
  const [chosen, setChosen] = useState<string | null>(() => focusHubId)
  useEffect(() => { if (focusHubId) setChosen(focusHubId) }, [focusHubId])

  const nodeOf = (villageId: string | null): NetNode | undefined => nodes.find(node => node.villageId === villageId)
  const hub: NetNode | undefined = nodeOf(chosen) ?? nodeOf(network.activeVillageId) ?? nodes[0]
  const tab = useRef<HTMLButtonElement>(null)
  useEffect(() => { tab.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' }) }, [hub?.villageId])
  const links = hub ? linkedTo(network, hub.villageId).map(({ node }) => node.name) : []
  const town = (name: string) => townNames(tr, [name])
  const facts = hub ? [
    boardLanguageName(tr.locale, hub.languageId, hub.varietyId),
    hub.peopleK ? tr('Pop. {count}', { count: formatPopulation(tr.locale, hub.peopleK) }) : null,
    tr('Links reach {km} km', { km: hub.maxLinkKm }),
    hub.feederCount > 0 ? `${tr('{count} feeders', { count: hub.feederCount })} (${tr.number(hub.synergyPct / 100, { style: 'percent', signDisplay: 'always' })})` : null,
    hub.hops === 0 ? tr('Here') : hub.hops !== null ? tr('{count} towns away', { count: hub.hops }) : null,
    links.length > 0 ? tr('Linked to {towns}', { towns: townNames(tr, links) }) : tr('Unlinked'),
  ].filter(fact => fact !== null) : []

  return <div className="skellynet-board">
    <div className="board-summary skellynet-summary">
      <div className="skellynet-summary-stats">
        <span className="board-tag">{tr('{count} hubs', { count: nodes.length })}</span>
        <span className="board-tag">{tr('{count} links', { count: edges.length })}</span>
        <span className="board-tag">{tr('Heartbeat {level}', { level: heartbeatLevel })}</span>
      </div>
      <Coins amount={coins} small />
    </div>

    {!hub ? <p className="world-note board-empty">{tr('Clear a town square to bring a hub online.')}</p> : <>
      <SkellyNetTopology network={network} globe={globe} selectedId={hub.villageId} onSelect={setChosen} />

      {nodes.length > 1 && <div className="skellynet-hub-tabs" role="tablist" aria-label={tr('SkellyNet hubs')}>
        {nodes.map(node => <button key={node.villageId} ref={node === hub ? tab : undefined} type="button" role="tab" aria-selected={node === hub} className="skellynet-hub-tab" onClick={() => setChosen(node.villageId)}>
          <Pips level={node.rank} /><span dir="auto">{town(node.name)}</span><GameSigns range={node.range} />
        </button>)}
      </div>}

      <div className="skellynet-tree">
        <section className="skellynet-branch" aria-label={tr('SkellyNet hubs')}>
          <div className="net-hub">
            <strong className="skellynet-hub-name" dir="auto">{town(hub.name)}</strong>
            <ol className="net-ladder" aria-label={tr('Rank {rank}', { rank: hub.rank })}>
              {RANKS.map((name, below) => <li key={name} data-taken={below < hub.rank ? '' : undefined} aria-current={below + 1 === hub.rank ? 'step' : undefined}>{tr(name)}</li>)}
            </ol>
            {onSelectPlace && <button type="button" className="world-button skellynet-locate-btn" onClick={() => onSelectPlace(hub.placeId)}>
              <Glyph name="map" scale={1} /><span>{tr('Show on map')}</span>
            </button>}
          </div>
          <div className="net-facts">{facts.map(fact => <span key={fact}>{fact}</span>)}</div>
          {hub.range && <RangeFold range={hub.range}>{hub.reachKm !== undefined && tr('Land {land} km, links {links} km', { land: hub.reachKm, links: hub.maxLinkKm })}</RangeFold>}
          <RankOffer hub={hub} miss={missOf(network, hub.villageId)} coins={coins} busy={busy} onUpgrade={villageId => void onUpgradeNode(villageId)} />
        </section>

        <section className="skellynet-branch" aria-label={tr('Heartbeat')}>
          <div className="net-title">
            <strong className="skellynet-hub-name">{tr('Heartbeat')}</strong>
            <Pips level={heartbeatLevel} />
            <InfoTip label={tr('About: {name}', { name: tr('Heartbeat') })}>{tr('How often neighbors post each day.')}</InfoTip>
          </div>
          {heartbeatUpgradeCost > 0 && <Offer gains={beatGains(tr, heartbeatLevel, translators.length > 0)} name={tr('Heartbeat {level}', { level: heartbeatLevel + 1 })} price={heartbeatUpgradeCost} coins={coins} busy={busy} onBuy={() => void onUpgradeHeartbeat()} />}
        </section>

        <section className="skellynet-branch" aria-label={tr('Active bridges')}>
          <div className="skellynet-branch-bar one-row">
            <strong className="skellynet-hub-name">{tr('Active bridges')}</strong>
            {onOpenTranslators && <button type="button" className="world-button skellynet-locate-btn" onClick={onOpenTranslators}>
              <Glyph name="tongues" scale={1} /><span>{tr('Translators')}</span>
            </button>}
          </div>
          {translators.length === 0 && bridges.length === 0 ? <p className="world-note">{tr('No active bridges yet.')}</p> : <div className="skellynet-bridge-list">
            {translators.map(({ id, langA, langB, npcName, feePerTranslation: fee, pausedReason }) => <div key={id} className="skellynet-bridge-node" data-paused={pausedReason ? '' : undefined}>
              <strong className="board-pair">{boardLanguageName(tr.locale, langA)} ↔ {boardLanguageName(tr.locale, langB)}</strong>
              <span className="skellynet-bridge-meta">
                <span dir="auto">{npcName}</span><span className="board-sep" aria-hidden="true">·</span><span>{tr('{fee} coins/msg', { fee })}</span>
                {pausedReason === 'low_coins' && <span className="board-tag">{tr('Paused')}</span>}
              </span>
            </div>)}
          </div>}
        </section>

        <section className="skellynet-branch is-wide" aria-label={tr('Undersea cables')}>
          <div className="net-title">
            <strong className="skellynet-hub-name">{tr('Undersea cables')}</strong>
            <InfoTip label={tr('About: {name}', { name: tr('Undersea cables') })}>{tr('Link hubs across oceans.')}</InfoTip>
          </div>
          {cableOffers.length === 0 ? <p className="world-note">{tr('No distant hubs ready for a cable yet.')}</p> : <div className="net-cables">
            {cableOffers.map(({ villageA, villageAName, villageB, villageBName, distanceKm, costCoins, requiredRank, eligible }) => <Offer
              key={`${villageA}-${villageB}`}
              goal={<p className="net-route">
                <strong dir="auto">{town(villageAName)}</strong><Pips level={nodeOf(villageA)?.rank ?? 1} />
                <span className="net-span">{tr('{km} km', { km: distanceKm })}</span>
                <Pips level={nodeOf(villageB)?.rank ?? 1} /><strong dir="auto">{town(villageBName)}</strong>
              </p>}
              gains={[{ sign: 'said', text: tr('News travels between them') }]}
              name={tr('Lay cable')} price={costCoins} coins={coins} busy={busy}
              before={eligible ? null : tr('Needs Rank {rank}', { rank: requiredRank })}
              onBuy={() => void onLayCable(villageA, villageB)}
            />)}
          </div>}
        </section>
      </div>
    </>}
  </div>
}
