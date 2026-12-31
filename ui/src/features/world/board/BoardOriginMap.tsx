import { useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent, type WheelEvent } from 'react'
import { ResizeHandle, useStoredSize } from '../../../components/layout/ResizeHandle'
import { useI18n } from '../../../components/localization/i18n'
import type { Globe } from '../../../domain/world/globe-grid'
import { boardLanguageName, type BoardThreadView, type SkellyNetNodeView } from '../../../state/world/board'
import { Glyph } from '../PixelArt'
import { townNames, type Net } from './net'
import {
  ASPECT,
  GRID_W,
  MIN_SPAN_LON,
  WHOLE_WORLD,
  WORLD_SPAN_LON,
  clampLat,
  framingForNodes,
  makeBounds,
  onMap,
  paintLand,
  type Framing,
} from './net-land'

const DEFAULT_WIDTH = 340
interface Point { x: number; y: number }
const along = (from: Point, to: Point, share: number): Point => ({
  x: from.x + (to.x - from.x) * share,
  y: from.y + (to.y - from.y) * share,
})

/** Computes the shortest set of traversable edge IDs connecting `originId` to `hereId`. */
function traceSignalPath(network: Net, hereId: string | null, originId: string | null): ReadonlySet<string> {
  if (!hereId || !originId || hereId === originId) return new Set()
  const adj = new Map<string, { next: string; edgeId: string }[]>()
  for (const edge of network.edges) {
    if (edge.kind === 'border') continue
    if (!adj.has(edge.villageA)) adj.set(edge.villageA, [])
    if (!adj.has(edge.villageB)) adj.set(edge.villageB, [])
    adj.get(edge.villageA)!.push({ next: edge.villageB, edgeId: edge.id })
    adj.get(edge.villageB)!.push({ next: edge.villageA, edgeId: edge.id })
  }
  const prev = new Map<string, { from: string; edgeId: string }>()
  const queue = [hereId]
  const visited = new Set([hereId])
  while (queue.length > 0) {
    const current = queue.shift()!
    if (current === originId) break
    for (const step of adj.get(current) ?? []) {
      if (visited.has(step.next)) continue
      visited.add(step.next)
      prev.set(step.next, { from: current, edgeId: step.edgeId })
      queue.push(step.next)
    }
  }
  if (!prev.has(originId)) return new Set()
  const pathEdges = new Set<string>()
  let cur = originId
  while (cur !== hereId) {
    const link = prev.get(cur)
    if (!link) break
    pathEdges.add(link.edgeId)
    cur = link.from
  }
  return pathEdges
}

/** Side-by-side live SkellyNet Origin Map for the message board.
 * Lights up the connected net serving the current town, dims cut-off islands,
 * shows message counts per origin, traces the signal wire of hovered posts,
 * and lets the learner click any town to filter, jump to it, or connect it. */
export function BoardOriginMap({
  network,
  globe = null,
  threads,
  activeVillageId,
  hoveredVillageId,
  selectedVillageId,
  onFilterVillage,
  onSelectPlace,
  onOpenNetwork,
}: {
  network: Net
  globe?: Globe | null
  threads: readonly BoardThreadView[]
  activeVillageId: string | null
  hoveredVillageId: string | null
  selectedVillageId: string | null
  onFilterVillage: (villageId: string | null) => void
  onSelectPlace?: (placeId: string) => void
  onOpenNetwork: (hubId?: string | null) => void
}) {
  const tr = useI18n()
  const stageRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const dragRef = useRef<{ x: number; y: number; lon: number; lat: number; moved: boolean } | null>(null)
  const [mapHeight, setMapHeight] = useStoredSize('board_origin_map_height')
  const [box, setBox] = useState<{ width: number; height: number }>({
    width: DEFAULT_WIDTH,
    height: Math.round(DEFAULT_WIDTH / ASPECT),
  })
  const width = box.width
  const height = box.height
  const aspect = width / Math.max(1, height)
  const gridH = Math.max(90, Math.min(340, Math.round(GRID_W / Math.max(0.5, aspect))))
  const [inspectedId, setInspectedId] = useState<string | null>(null)

  useEffect(() => {
    const stage = stageRef.current
    if (!stage) return
    const measure = () => {
      const rect = stage.getBoundingClientRect()
      if (rect.width > 0) {
        const nextW = Math.round(rect.width)
        const nextH = rect.height > 20 ? Math.round(rect.height) : Math.round(nextW / ASPECT)
        setBox(prev => (prev.width === nextW && prev.height === nextH ? prev : { width: nextW, height: nextH }))
      }
    }
    measure()
    const watch = new ResizeObserver(measure)
    watch.observe(stage)
    return () => watch.disconnect()
  }, [mapHeight])

  const reachableNodes = useMemo(
    () => network.nodes.filter(node => node.hops !== null || node.villageId === activeVillageId),
    [network.nodes, activeVillageId],
  )
  const unlinkedNodes = useMemo(
    () => network.nodes.filter(node => node.hops === null && node.villageId !== activeVillageId),
    [network.nodes, activeVillageId],
  )
  const reachableIds = useMemo(
    () => new Set(reachableNodes.map(node => node.villageId)),
    [reachableNodes],
  )

  const hasSplit = unlinkedNodes.length > 0
  const [mode, setMode] = useState<'net' | 'world'>(() => (hasSplit ? 'world' : 'net'))
  const [camera, setCamera] = useState<Framing>(() =>
    hasSplit ? WHOLE_WORLD : framingForNodes(reachableNodes),
  )

  // Count total posts & unread posts originating from each town across the full board.
  const countsByVillage = useMemo(() => {
    const counts = new Map<string, { posts: number; unread: number }>()
    for (const thread of threads) {
      if (!thread.villageId) continue
      const entry = counts.get(thread.villageId) ?? { posts: 0, unread: 0 }
      entry.posts += 1
      if (thread.isNew) entry.unread += 1
      counts.set(thread.villageId, entry)
    }
    return counts
  }, [threads])

  const focusId = hoveredVillageId ?? inspectedId ?? selectedVillageId ?? activeVillageId
  const focusNode: SkellyNetNodeView | null = useMemo(
    () => network.nodes.find(n => n.villageId === focusId)
      ?? network.nodes.find(n => n.villageId === activeVillageId)
      ?? network.nodes[0]
      ?? null,
    [network.nodes, focusId, activeVillageId],
  )

  const bounds = useMemo(() => makeBounds(camera, aspect), [camera, aspect])
  useEffect(() => {
    if (canvasRef.current) {
      paintLand(canvasRef.current, globe, bounds, network, focusId, reachableIds)
    }
  }, [globe, bounds, network, focusId, reachableIds, gridH])

  const projected = useMemo(
    () => network.nodes.map(node => ({
      node,
      name: townNames(tr, [node.name]),
      reachable: reachableIds.has(node.villageId),
      ...onMap(bounds, node, width, height),
    })),
    [network.nodes, bounds, width, height, tr, reachableIds],
  )
  const byId = useMemo(() => new Map(projected.map(item => [item.node.villageId, item])), [projected])

  const labeled = useMemo(() => {
    const kept: { x: number; y: number; w: number }[] = []
    const ids = new Set<string>()
    const ordered = [...projected].sort((a, b) =>
      Number(b.node.villageId === focusId) - Number(a.node.villageId === focusId)
      || Number(b.reachable) - Number(a.reachable)
      || (countsByVillage.get(b.node.villageId)?.posts ?? 0) - (countsByVillage.get(a.node.villageId)?.posts ?? 0)
      || b.node.rank - a.node.rank)
    for (const { node, name, x, y } of ordered) {
      if (x < -10 || x > width + 10 || y < -10 || y > height + 10) continue
      const w = Math.max(36, name.length * 6.2 + 8)
      if (node.villageId !== focusId && kept.some(box => Math.abs(box.x - x) < (box.w + w) / 2 && Math.abs(box.y - y) < 14)) {
        continue
      }
      kept.push({ x, y, w })
      ids.add(node.villageId)
    }
    return ids
  }, [projected, focusId, countsByVillage, width, height])

  const signalEdges = useMemo(
    () => traceSignalPath(network, activeVillageId, hoveredVillageId ?? selectedVillageId),
    [network, activeVillageId, hoveredVillageId, selectedVillageId],
  )

  const gridStep = bounds.spanLon > 140 ? 30 : bounds.spanLon > 55 ? 15 : 5
  const gridLines = (from: number, to: number) =>
    Array.from({ length: Math.max(0, Math.floor(to / gridStep) - Math.ceil(from / gridStep) + 1) }, (_, nth) => (Math.ceil(from / gridStep) + nth) * gridStep)

  function zoomBy(factor: number) {
    setCamera(current => {
      const spanLon = Math.max(MIN_SPAN_LON, Math.min(WORLD_SPAN_LON, current.spanLon * factor))
      setMode(spanLon >= 280 ? 'world' : 'net')
      return { ...current, spanLon }
    })
  }

  function handlePointerDown(event: PointerEvent<SVGSVGElement>) {
    if ((event.target as Element).closest('.skellynet-node')) return
    event.currentTarget.setPointerCapture(event.pointerId)
    dragRef.current = { x: event.clientX, y: event.clientY, lon: bounds.centerLon, lat: bounds.centerLat, moved: false }
  }

  function handlePointerMove(event: PointerEvent<SVGSVGElement>) {
    const drag = dragRef.current
    if (!drag) return
    const dx = event.clientX - drag.x
    const dy = event.clientY - drag.y
    if (Math.hypot(dx, dy) > 3) drag.moved = true
    if (drag.moved) {
      setCamera(current => ({
        ...current,
        centerLon: drag.lon - (dx / width) * bounds.spanLon,
        centerLat: clampLat(drag.lat + (dy / height) * bounds.spanLat),
      }))
    }
  }

  function handlePointerUp() {
    dragRef.current = null
  }

  function handleWheel(event: WheelEvent<SVGSVGElement>) {
    event.preventDefault()
    zoomBy(event.deltaY > 0 ? 1.28 : 0.78)
  }

  function handleSelectNode(node: SkellyNetNodeView, isReachable: boolean) {
    setInspectedId(node.villageId)
    if (isReachable) {
      onFilterVillage(selectedVillageId === node.villageId ? null : node.villageId)
    }
  }

  if (network.nodes.length === 0) return null

  const focusReachable = focusNode ? reachableIds.has(focusNode.villageId) : true
  const focusCounts = focusNode ? (countsByVillage.get(focusNode.villageId) ?? { posts: 0, unread: 0 }) : { posts: 0, unread: 0 }
  const focusFiltered = Boolean(focusNode && selectedVillageId === focusNode.villageId)
  const focusHovering = Boolean(focusNode && hoveredVillageId === focusNode.villageId)
  const unlinkedPostCount = unlinkedNodes.reduce((sum, n) => sum + (countsByVillage.get(n.villageId)?.posts ?? 0), 0)
  const hasSeaCables = network.cableOffers.length > 0 || network.edges.some(edge => edge.kind === 'cable')

  return (
    <aside className="board-origin-map" aria-label={tr('Map')}>
      <div className="board-origin-head one-row">
        <span className="board-origin-stat">
          <Glyph name="strand" scale={1} />
          <span>{tr('{count} towns on this line', { count: reachableNodes.length })}</span>
        </span>
        {unlinkedNodes.length > 0 && (
          <span className="board-origin-unlinked">
            {tr('{count} towns unlinked', { count: unlinkedNodes.length })}
          </span>
        )}
      </div>

      <div className="skellynet-map-frame board-origin-frame">
        <div
          ref={stageRef}
          className="skellynet-map-stage board-origin-stage"
          data-sized={mapHeight === null ? undefined : ''}
          style={mapHeight === null ? undefined : { '--panel-height': `${Math.round(mapHeight)}px` } as CSSProperties}
        >
          <canvas ref={canvasRef} className="skellynet-map-canvas" width={GRID_W} height={gridH} aria-hidden="true" />
          <svg
            className="skellynet-map-svg"
            viewBox={`0 0 ${width} ${height}`}
            role="img"
            aria-label={tr('SkellyNet')}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onWheel={handleWheel}
          >
            <g className="skellynet-grid" aria-hidden="true">
              {gridLines(bounds.lon0, bounds.lon1).map(lon => {
                const { x } = onMap(bounds, { lat: 0, lon }, width, height)
                return <line key={`lon-${lon}`} x1={x} y1={0} x2={x} y2={height} />
              })}
              {gridLines(bounds.lat0, bounds.lat1).map(lat => {
                const { y } = onMap(bounds, { lat, lon: 0 }, width, height)
                return <line key={`lat-${lat}`} x1={0} y1={y} x2={width} y2={y} />
              })}
            </g>

            {/* Unbuilt sea cable offers bridging disconnected islands */}
            <g aria-hidden="true">
              {network.cableOffers.map(({ villageA, villageB, eligible }) => {
                const a = byId.get(villageA)
                const b = byId.get(villageB)
                if (!a || !b) return null
                const top = along(a, b, 0.5)
                const lift = Math.min(44, Math.hypot(b.x - a.x, b.y - a.y) * 0.16)
                return (
                  <path
                    key={`offer-${villageA}-${villageB}`}
                    d={`M ${a.x} ${a.y} Q ${top.x} ${top.y - lift} ${b.x} ${b.y}`}
                    className="skellynet-edge-preview"
                    data-eligible={eligible ? '' : undefined}
                  />
                )
              })}
            </g>

            {/* Edges: bright on connected net, dimmed on cut-off islands, highlighted along active signal route */}
            <g aria-hidden="true">
              {network.edges.map(edge => {
                const a = byId.get(edge.villageA)
                const b = byId.get(edge.villageB)
                if (!a || !b) return null
                const dx = b.x - a.x
                const dy = b.y - a.y
                const dist = Math.hypot(dx, dy) || 1
                const middle = along(a, b, 0.5)
                const lift = edge.kind === 'cable' ? Math.min(48, dist * 0.18) : edge.kind === 'bridge' ? 14 : 0
                const bend = Math.min(8, dist * 0.05)
                const mx = middle.x + (lift === 0 ? (-dy / dist) * bend : 0)
                const my = middle.y + (lift === 0 ? (dx / dist) * bend : -lift)
                const path = `M ${a.x} ${a.y} Q ${mx} ${my} ${b.x} ${b.y}`
                const edgeReachable = a.reachable && b.reachable
                const onSignal = signalEdges.has(edge.id)
                return (
                  <g key={edge.id} data-unlinked={!edgeReachable ? '' : undefined} className="board-origin-edge-group">
                    <path d={path} className="skellynet-edge-casing" />
                    <path
                      d={path}
                      className={`skellynet-edge is-${edge.kind}${edge.feeder ? ' is-feeder' : ''}${onSignal ? ' is-signal' : ''}`}
                    />
                    {edge.kind === 'border' && (
                      <polygon points={`${mx},${my - 4} ${mx + 4},${my} ${mx},${my + 4} ${mx - 4},${my}`} className="skellynet-border-mark" />
                    )}
                  </g>
                )
              })}
            </g>

            {/* Town nodes + live post count badges */}
            <g>
              {projected.map(({ node, name, reachable, x, y }) => {
                if (x < -20 || x > width + 20 || y < -20 || y > height + 20) return null
                const isHere = node.villageId === activeVillageId || node.hops === 0
                const isFocused = node.villageId === focusId
                const isFiltered = node.villageId === selectedVillageId
                const counts = countsByVillage.get(node.villageId)
                const posts = counts?.posts ?? 0
                const r = (mode === 'world' ? 5 : 6.2) + Math.min(node.rank, 3) * 1.1
                return (
                  <g
                    key={node.villageId}
                    className="skellynet-node board-origin-node"
                    data-selected={isFocused || isFiltered ? '' : undefined}
                    data-here={isHere ? '' : undefined}
                    data-unlinked={!reachable ? '' : undefined}
                    role="button"
                    tabIndex={0}
                    aria-label={reachable ? name : `${name}, ${tr('Unlinked')}`}
                    aria-pressed={isFiltered}
                    onClick={() => handleSelectNode(node, reachable)}
                    onKeyDown={event => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault()
                        handleSelectNode(node, reachable)
                      }
                    }}
                  >
                    <circle cx={x} cy={y} r={Math.max(r, 14)} className="skellynet-node-room" />
                    {isHere && <circle cx={x} cy={y} r={r + 4.5} className="board-origin-here-halo" />}
                    {(isFocused || isFiltered) && <circle cx={x} cy={y} r={r + 5} className="skellynet-node-focus" />}
                    <circle cx={x} cy={y} r={r} className="skellynet-node-ring" />
                    <circle cx={x} cy={y} r={Math.max(2.6, r - 3)} className="skellynet-node-core" />
                    {posts > 0 && (
                      <g className="board-origin-badge" data-unlinked={!reachable ? '' : undefined} transform={`translate(${x + r + 3}, ${y - r - 2})`}>
                        <circle r={7} className="board-origin-badge-bg" />
                        <text textAnchor="middle" dominantBaseline="central" className="board-origin-badge-num">
                          {tr.number(posts)}
                        </text>
                      </g>
                    )}
                    {labeled.has(node.villageId) && (
                      <text x={x} y={y + r + 12} textAnchor="middle" className="skellynet-node-label">
                        {name}
                      </text>
                    )}
                  </g>
                )
              })}
            </g>
          </svg>

          <div className="skellynet-map-tools" role="group" aria-label={tr('Map')}>
            <button
              type="button"
              className="skellynet-map-btn"
              aria-pressed={mode === 'net'}
              onClick={() => {
                setMode('net')
                setCamera(framingForNodes(reachableNodes))
              }}
            >
              {tr('This net')}
            </button>
            <button
              type="button"
              className="skellynet-map-btn"
              aria-pressed={mode === 'world'}
              onClick={() => {
                setMode('world')
                setCamera(WHOLE_WORLD)
              }}
            >
              {tr('World')}
            </button>
            <button type="button" className="skellynet-map-btn is-icon" aria-label={tr('Zoom in')} title={tr('Zoom in')} onClick={() => zoomBy(0.62)}>+</button>
            <button type="button" className="skellynet-map-btn is-icon" aria-label={tr('Zoom out')} title={tr('Zoom out')} onClick={() => zoomBy(1.6)}>−</button>
          </div>
        </div>
        {(unlinkedNodes.length > 0 || hasSeaCables) && (
          <div className="skellynet-legend board-origin-legend" aria-hidden="true">
            <span><i className="board-origin-swatch is-online" />{tr('This line')}</span>
            {unlinkedNodes.length > 0 && <span><i className="board-origin-swatch is-unlinked" />{tr('Out of reach')}</span>}
            {hasSeaCables && <span><i className="skellynet-swatch is-cable" />{tr('Sea cable')}</span>}
          </div>
        )}
        <ResizeHandle
          className="board-map-resize"
          label={tr('Resize map')}
          axis="y"
          grow={1}
          size={mapHeight}
          min={130}
          max={540}
          measure={() => stageRef.current?.getBoundingClientRect().height ?? Math.round(width / ASPECT)}
          onResize={setMapHeight}
        />
      </div>

      {/* Selected / hovered town origin card */}
      {focusNode && (
        <div className="board-origin-card" data-unlinked={!focusReachable ? '' : undefined} data-hovering={focusHovering ? '' : undefined}>
          <div className="board-origin-card-head one-row">
            <strong className="board-author" dir="auto">{townNames(tr, [focusNode.name])}</strong>
            <span className="board-hop-badge" data-here={focusNode.hops === 0 ? '' : undefined}>
              {focusNode.hops === 0
                ? tr('Here')
                : focusReachable && focusNode.hops !== null
                  ? tr('{count} towns away', { count: focusNode.hops })
                  : tr('Unlinked')}
            </span>
          </div>
          <div className="board-meta">
            <span>{boardLanguageName(tr.locale, focusNode.languageId, focusNode.varietyId)}</span>
            <span className="board-sep" aria-hidden="true">·</span>
            <span>
              {focusReachable
                ? tr('{count} posts', { count: focusCounts.posts })
                : focusCounts.posts > 0
                  ? tr('{count} posts out of reach', { count: focusCounts.posts })
                  : tr('Out of reach')}
            </span>
          </div>
          <div className="board-origin-actions">
            {onSelectPlace && (
              <button
                type="button"
                className="world-button board-dossier-btn"
                onClick={() => onSelectPlace(focusNode.placeId)}
              >
                <Glyph name="map" scale={1} />
                <span>{tr('Go to {place}', { place: focusNode.name })}</span>
              </button>
            )}
            {focusReachable ? (
              <button
                type="button"
                className="world-button board-dossier-btn"
                onClick={() => onFilterVillage(focusFiltered ? null : focusNode.villageId)}
              >
                <span>{focusFiltered ? tr('Clear') : tr('Posts here')}</span>
              </button>
            ) : (
              <button
                type="button"
                className="world-button primary board-dossier-btn"
                onClick={() => onOpenNetwork(focusNode.villageId)}
              >
                <Glyph name="strand" scale={1} />
                <span>{tr('Connect')}</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Summary of cut-off regions when viewing a connected town */}
      {unlinkedNodes.length > 0 && focusReachable && (
        <div className="board-origin-cutoff">
          <div className="board-meta">
            <strong>{tr('Out of reach')}</strong>
            <span className="board-sep" aria-hidden="true">·</span>
            <span dir="auto">{townNames(tr, unlinkedNodes.map(n => n.name))}</span>
            {unlinkedPostCount > 0 && (
              <>
                <span className="board-sep" aria-hidden="true">·</span>
                <span>{tr('{count} posts', { count: unlinkedPostCount })}</span>
              </>
            )}
          </div>
          <button
            type="button"
            className="world-button board-dossier-btn"
            onClick={() => onOpenNetwork(unlinkedNodes[0]?.villageId ?? null)}
          >
            <Glyph name="strand" scale={1} />
            <span>{tr('Connect')}</span>
          </button>
        </div>
      )}
    </aside>
  )
}
