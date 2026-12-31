import { useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent, type WheelEvent } from 'react'
import { ResizeHandle, useStoredSize } from '../../../components/layout/ResizeHandle'
import { useI18n } from '../../../components/localization/i18n'
import type { Globe } from '../../../domain/world/globe-grid'
import { kmTo, type At } from '../../../domain/world/land'
import { useWorldStore } from '../../../state/world/world'
import { townNames, type Net, type NetNode } from './net'
import { ASPECT, GRID_W, MIN_SPAN_LON, WHOLE_WORLD, WORLD_SPAN_LON, clampLat, kmOnMap, makeBounds, onMap, paintLand, regionalViewFor, type Framing } from './net-land'

/** What the lines on the map are called, in the order of the legend. */
const KINDS_OF_LINK = { road: 'Road', feeder: 'Feeder', bridge: 'Bridges', border: 'Babel border', cable: 'Sea cable' } as const
/** How wide the map is before anybody has measured it. */
const USUAL_WIDTH = 640
interface Point { x: number; y: number }
const along = (from: Point, to: Point, share: number): Point => ({ x: from.x + (to.x - from.x) * share, y: from.y + (to.y - from.y) * share })

/** The network on a flat map of the real land, with the ground of each hub, its links and the towns that are a little too
 * far away. Everything on it is measured in CSS pixels, so names are as large on a phone as on a desktop. */
export function SkellyNetTopology({ network, globe = null, selectedId, onSelect }: {
  network: Net
  globe?: Globe | null
  selectedId: string | null
  onSelect: (villageId: string) => void
}) {
  const tr = useI18n()
  const stageRef = useRef<HTMLDivElement>(null), canvasRef = useRef<HTMLCanvasElement>(null)
  const dragRef = useRef<{ x: number; y: number; lon: number; lat: number; moved: boolean } | null>(null)
  const [mapHeight, setMapHeight] = useStoredSize('skellynet_map_height')
  const [box, setBox] = useState({ width: USUAL_WIDTH, height: Math.round(USUAL_WIDTH / ASPECT) })
  const { width, height } = box
  const aspect = width / Math.max(1, height)
  const gridH = Math.max(90, Math.min(340, Math.round(GRID_W / Math.max(0.5, aspect))))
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

  const [mode, setMode] = useState<'region' | 'world'>('region')
  const [camera, setCamera] = useState<Framing>(() => regionalViewFor(network.nodes, selectedId))
  const selectedNode: NetNode | null = network.nodes.find(node => node.villageId === selectedId) ?? network.nodes[0] ?? null

  // Another hub that is pressed comes into the middle, as long as one looks at a region.
  const lastFocusedRef = useRef<string | null>(selectedId)
  useEffect(() => {
    if (!selectedId || selectedId === lastFocusedRef.current) return
    lastFocusedRef.current = selectedId
    if (mode === 'region') setCamera(regionalViewFor(network.nodes, selectedId))
  }, [selectedId, mode, network.nodes])

  const bounds = useMemo(() => makeBounds(camera, aspect), [camera, aspect])
  useEffect(() => {
    if (canvasRef.current) paintLand(canvasRef.current, globe, bounds, network, selectedId)
  }, [globe, bounds, network, selectedId, gridH])

  const projected = useMemo(
    () => network.nodes.map((node: NetNode) => ({ node, name: townNames(tr, [node.name]), ...onMap(bounds, node, width, height) })),
    [network.nodes, bounds, width, height, tr],
  )
  const byId = useMemo(() => new Map(projected.map(item => [item.node.villageId, item])), [projected])

  // Of two names that lie over each other only one is shown: the chosen hub's, or that of the hub with the higher rank.
  const labeled = useMemo(() => {
    const kept: { x: number; y: number; w: number }[] = [], ids = new Set<string>()
    const ordered = [...projected].sort((a, b) => Number(b.node.villageId === selectedId) - Number(a.node.villageId === selectedId) || b.node.rank - a.node.rank || b.node.radiusKm - a.node.radiusKm)
    for (const { node, name, x, y } of ordered) {
      if (x < -10 || x > width + 10 || y < -10 || y > height + 10) continue
      const w = Math.max(40, name.length * 6.6 + 8)
      if (node.villageId !== selectedId && kept.some(box => Math.abs(box.x - x) < (box.w + w) / 2 && Math.abs(box.y - y) < 15)) continue
      kept.push({ x, y, w })
      ids.add(node.villageId)
    }
    return ids
  }, [projected, selectedId, width, height])

  const places = useWorldStore(state => state.catalog?.places)
  /** The towns that are a little too far away, each once, and which part of the way is missing: it begins where the links
   * of the one that reaches farther end. */
  const misses = useMemo(() => {
    const seen = new Set<string>()
    // Two towns that miss each other are one line, and it belongs to the chosen one.
    return [...network.nearestMiss ?? []].sort((one, other) => Number(other.villageId === selectedId) - Number(one.villageId === selectedId)).flatMap(({ villageId, otherId, shortKm }) => {
      const from = byId.get(villageId), other = byId.get(otherId), to: At | undefined = other?.node ?? places?.find(({ id }) => id === otherId)
      const pair = [villageId, otherId].sort().join('|')
      if (!from || !to || seen.has(pair)) return []
      seen.add(pair)
      const there = onMap(bounds, to, width, height), missing = Math.min(1, shortKm / Math.max(1, kmTo(from.node, to)))
      const [start, end]: [Point, Point] = other && other.node.maxLinkKm > from.node.maxLinkKm ? [there, from] : [from, there]
      return [{ villageId, otherId, shortKm, start, end, edge: along(start, end, 1 - missing) }]
    })
  }, [network.nearestMiss, byId, places, bounds, width, selectedId])

  const gridStep = bounds.spanLon > 140 ? 30 : bounds.spanLon > 55 ? 15 : 5
  const lines = (from: number, to: number) => Array.from({ length: Math.max(0, Math.floor(to / gridStep) - Math.ceil(from / gridStep) + 1) }, (_, nth) => (Math.ceil(from / gridStep) + nth) * gridStep)

  function zoomBy(factor: number) {
    setCamera(current => {
      const spanLon = Math.max(MIN_SPAN_LON, Math.min(WORLD_SPAN_LON, current.spanLon * factor))
      setMode(spanLon >= 280 ? 'world' : 'region')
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
    const dx = event.clientX - drag.x, dy = event.clientY - drag.y
    if (Math.hypot(dx, dy) > 3) drag.moved = true
    if (drag.moved) setCamera(current => ({ ...current, centerLon: drag.lon - (dx / width) * bounds.spanLon, centerLat: clampLat(drag.lat + (dy / height) * bounds.spanLat) }))
  }
  function handlePointerUp() { dragRef.current = null }
  function handleWheel(event: WheelEvent<SVGSVGElement>) {
    event.preventDefault()
    zoomBy(event.deltaY > 0 ? 1.28 : 0.78)
  }

  if (!selectedNode) return null
  const drawn = new Set<string>(network.edges.map(edge => edge.feeder ? 'feeder' : edge.kind))
  const focus = byId.get(selectedNode.villageId)!, next = selectedNode.next ?? null
  const ring = (km: number) => kmOnMap(bounds, selectedNode.lat, km, width, height)
  const now = ring(selectedNode.maxLinkKm), then = next && ring(next.maxLinkKm)
  /** The name of the next rank stands on its ring, as far from every town as it can. */
  const free = ({ x, y }: Point) => Math.min(...projected.map(town => Math.hypot(town.x - x, (town.y + 8 - y) * 2)))
  const named = then && Array.from({ length: 24 }, (_, nth) => nth * Math.PI / 12).map(turn => ({ x: focus.x + Math.cos(turn) * then.across, y: focus.y + Math.sin(turn) * then.down }))
    .filter(({ x, y }) => x > 30 && x < width - 30 && y > 48 && y < height - 8).sort((one, other) => free(other) - free(one)).at(0)
  /** The towns that the next rank links as well. */
  const coming = projected.filter(({ node }) => node !== selectedNode && next?.links.includes(node.name)), comes = new Set(coming.map(({ node }) => node.villageId))

  return <div className="skellynet-map-frame">
    <div
      ref={stageRef}
      className="skellynet-map-stage"
      data-sized={mapHeight === null ? undefined : ''}
      style={mapHeight === null ? undefined : { '--panel-height': `${Math.round(mapHeight)}px` } as CSSProperties}
    >
      <canvas ref={canvasRef} className="skellynet-map-canvas" width={GRID_W} height={gridH} aria-hidden="true" />
      <svg className="skellynet-map-svg" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={tr('SkellyNet')}
        onPointerDown={handlePointerDown} onPointerMove={handlePointerMove} onPointerUp={handlePointerUp} onPointerCancel={handlePointerUp} onWheel={handleWheel}>
        <g className="skellynet-grid" aria-hidden="true">
          {lines(bounds.lon0, bounds.lon1).map(lon => { const { x } = onMap(bounds, { lat: 0, lon }, width, height); return <line key={`lon-${lon}`} x1={x} y1={0} x2={x} y2={height} /> })}
          {lines(bounds.lat0, bounds.lat1).map(lat => { const { y } = onMap(bounds, { lat, lon: 0 }, width, height); return <line key={`lat-${lat}`} x1={0} y1={y} x2={width} y2={y} /> })}
        </g>

        {/* How far the chosen hub's links reach, and how far they will with its next rank. */}
        <g aria-hidden="true">
          {now.across > 8 && <ellipse cx={focus.x} cy={focus.y} rx={now.across} ry={now.down} className="skellynet-reach-ring" />}
          {then && then.across > 8 && <ellipse cx={focus.x} cy={focus.y} rx={then.across} ry={then.down} className="skellynet-reach-ring is-next" />}
          {next && named && <text x={named.x} y={named.y} textAnchor="middle" className="skellynet-gap-label">{tr('Rank {rank}', { rank: next.rank })}</text>}
          {coming.map(({ node, x, y }) => <line key={node.villageId} x1={focus.x} y1={focus.y} x2={x} y2={y} className="skellynet-gap-line" data-mine="" />)}
        </g>

        {/* What is missing up to the next town: the whole way faintly, and the part beyond the reach. */}
        <g aria-hidden="true">
          {misses.map(({ villageId, otherId, shortKm, start, end, edge }) => {
            // Where only a little is missing there is no room for the number beside it.
            const mine = villageId === selectedNode.villageId, middle = along(Math.hypot(end.x - edge.x, end.y - edge.y) > 46 ? edge : start, end, 0.5)
            return <g key={`${villageId}-${otherId}`}>
              {!(mine && comes.has(otherId)) && <line x1={start.x} y1={start.y} x2={edge.x} y2={edge.y} className="skellynet-gap-way" data-mine={mine ? '' : undefined} />}
              <line x1={edge.x} y1={edge.y} x2={end.x} y2={end.y} className="skellynet-gap-line" data-mine={mine ? '' : undefined} />
              {mine && Math.hypot(end.x - start.x, end.y - start.y) > 48 && <text x={middle.x} y={middle.y - 9} textAnchor="middle" className="skellynet-gap-label">{tr('{km} km', { km: shortKm })}</text>}
            </g>
          })}
        </g>

        <g aria-hidden="true">
          {network.cableOffers.map(({ villageA, villageB, eligible }) => {
            const a = byId.get(villageA), b = byId.get(villageB)
            if (!a || !b) return null
            const top = along(a, b, 0.5), lift = Math.min(54, Math.hypot(b.x - a.x, b.y - a.y) * 0.18)
            return <path key={`offer-${villageA}-${villageB}`} d={`M ${a.x} ${a.y} Q ${top.x} ${top.y - lift} ${b.x} ${b.y}`} className="skellynet-edge-preview" data-eligible={eligible ? '' : undefined} />
          })}
        </g>

        <g aria-hidden="true">
          {network.edges.map(edge => {
            const a = byId.get(edge.villageA), b = byId.get(edge.villageB)
            if (!a || !b) return null
            const dx = b.x - a.x, dy = b.y - a.y, dist = Math.hypot(dx, dy) || 1, middle = along(a, b, 0.5)
            const lift = edge.kind === 'cable' ? Math.min(58, dist * 0.2) : edge.kind === 'bridge' ? 18 : 0, bend = Math.min(10, dist * 0.06)
            const mx = middle.x + (lift === 0 ? (-dy / dist) * bend : 0), my = middle.y + (lift === 0 ? (dx / dist) * bend : -lift)
            const path = `M ${a.x} ${a.y} Q ${mx} ${my} ${b.x} ${b.y}`
            return <g key={edge.id}>
              <path d={path} className="skellynet-edge-casing" />
              <path d={path} className={`skellynet-edge is-${edge.kind}${edge.feeder ? ' is-feeder' : ''}`} />
              {edge.kind === 'border' && <polygon points={`${mx},${my - 5} ${mx + 5},${my} ${mx},${my + 5} ${mx - 5},${my}`} className="skellynet-border-mark" />}
            </g>
          })}
        </g>

        <g>
          {projected.map(({ node, name, x, y }) => {
            if (x < -24 || x > width + 24 || y < -24 || y > height + 24) return null
            const isSelected = node === selectedNode, r = (mode === 'world' ? 5.5 : 7) + node.rank * 1.4
            const pipGap = 5.2, pipStart = x - ((node.rank - 1) * pipGap) / 2
            return <g key={node.villageId} className="skellynet-node" data-selected={isSelected ? '' : undefined} data-rank={node.rank} role="button" tabIndex={0}
              aria-label={`${name}, ${tr('Rank {rank}', { rank: node.rank })}`} aria-pressed={isSelected} onClick={() => onSelect(node.villageId)}
              onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onSelect(node.villageId) } }}>
              {/* A finger needs more room than the medallion has. */}
              <circle cx={x} cy={y} r={Math.max(r, mode === 'world' ? 12 : 18)} className="skellynet-node-room" />
              {isSelected && <circle cx={x} cy={y} r={r + 5} className="skellynet-node-focus" />}
              <circle cx={x} cy={y} r={r} className="skellynet-node-ring" />
              <circle cx={x} cy={y} r={Math.max(3, r - 3.5)} className="skellynet-node-core" />
              {Array.from({ length: node.rank }, (_, nth) => <circle key={nth} cx={pipStart + nth * pipGap} cy={y - r - 5} r={1.8} className="skellynet-node-pip" />)}
              {labeled.has(node.villageId) && <text x={x} y={y + r + 13} textAnchor="middle" className="skellynet-node-label">{name}</text>}
            </g>
          })}
        </g>
      </svg>

      <div className="skellynet-map-tools" role="group" aria-label={tr('SkellyNet')}>
        <button type="button" className="skellynet-map-btn" aria-pressed={mode === 'region'} onClick={() => { setMode('region'); setCamera(regionalViewFor(network.nodes, selectedNode.villageId)) }}>
          <span dir="auto">{focus.name}</span>
        </button>
        <button type="button" className="skellynet-map-btn" aria-pressed={mode === 'world'} onClick={() => { setMode('world'); setCamera(WHOLE_WORLD) }}>{tr('World')}</button>
        <button type="button" className="skellynet-map-btn is-icon" aria-label={tr('Zoom in')} title={tr('Zoom in')} onClick={() => zoomBy(0.62)}>+</button>
        <button type="button" className="skellynet-map-btn is-icon" aria-label={tr('Zoom out')} title={tr('Zoom out')} onClick={() => zoomBy(1.6)}>−</button>
      </div>
    </div>

    {drawn.size > 0 && <div className="skellynet-legend" aria-hidden="true">
      {(Object.keys(KINDS_OF_LINK) as (keyof typeof KINDS_OF_LINK)[]).filter(kind => drawn.has(kind)).map(kind => <span key={kind}><i className={`skellynet-swatch is-${kind}`} />{tr(KINDS_OF_LINK[kind])}</span>)}
    </div>}
    <ResizeHandle
      className="board-map-resize"
      label={tr('Resize map')}
      axis="y"
      grow={1}
      size={mapHeight}
      min={160}
      max={640}
      measure={() => stageRef.current?.getBoundingClientRect().height ?? Math.round(width / ASPECT)}
      onResize={setMapHeight}
    />
  </div>
}
