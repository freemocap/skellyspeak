import { useEffect, useMemo, useRef, useState, type PointerEvent, type WheelEvent } from 'react'
import { useI18n } from '../../../components/localization/i18n'
import { cellAt, type Globe } from '../../../domain/world/globe-grid'
import { EARTH, KINDS, RAD, kmTo } from '../../../domain/world/land'
import type { SkellyNetNodeView, SkellyNetSnapshot } from '../../../state/world/board'
import { GLOBE, color, mix, type Color } from '../art/palette'

const VIEW_W = 640
const VIEW_H = 300
const GRID_W = 320
const GRID_H = 150
const WORLD_SPAN_LON = 356
const MIN_SPAN_LON = 6

const DUSK_TINT = color('182048')
const VORONOI_GOLD = color('ffdf7a')
const VORONOI_BORDER = color('d9a6ff')
const VORONOI_RIM = color('fff2b8')
const LANG_WASH: readonly Color[] = [
  color('ffd058'),
  color('5cd8c4'),
  color('f09670'),
  color('8ad67a'),
  color('86b6fc'),
  color('e692dc'),
]

const OCEAN_TONES: readonly Color[] = GLOBE.ocean.map(tone => mix(tone, DUSK_TINT, 0.34))
const LAND_TONES: readonly (readonly [Color, Color, Color])[] = KINDS.map(kind => {
  const [s, b, l] = GLOBE.land[kind]
  return [
    mix(color(s), DUSK_TINT, 0.28),
    mix(color(b), DUSK_TINT, 0.24),
    mix(color(l), DUSK_TINT, 0.22),
  ] as const
})

interface MapBounds {
  lon0: number
  lon1: number
  lat0: number
  lat1: number
  centerLon: number
  centerLat: number
  spanLon: number
  spanLat: number
}

function langWash(languageId: string): Color {
  let hash = 2166136261
  for (let i = 0; i < languageId.length; i += 1) {
    hash = Math.imul(hash ^ languageId.charCodeAt(i), 16777619)
  }
  return LANG_WASH[(hash >>> 0) % LANG_WASH.length]
}

function clampLat(lat: number): number {
  return Math.max(-72, Math.min(78, lat))
}

function makeBounds(centerLon: number, centerLat: number, rawSpanLon: number): MapBounds {
  const spanLon = Math.max(MIN_SPAN_LON, Math.min(WORLD_SPAN_LON, rawSpanLon))
  // Keep equirectangular aspect visually true to the center latitude so circles aren't squished.
  const cosLat = Math.max(0.38, Math.cos(centerLat * RAD))
  const spanLat = Math.min(148, (spanLon * cosLat * VIEW_H) / VIEW_W)
  const clampedLat = Math.max(-74 + spanLat / 2, Math.min(78 - spanLat / 2, clampLat(centerLat)))
  const clampedLon = spanLon >= 350 ? 0 : Math.max(-180 + spanLon / 2, Math.min(180 - spanLon / 2, centerLon))
  return {
    lon0: clampedLon - spanLon / 2,
    lon1: clampedLon + spanLon / 2,
    lat0: clampedLat - spanLat / 2,
    lat1: clampedLat + spanLat / 2,
    centerLon: clampedLon,
    centerLat: clampedLat,
    spanLon,
    spanLat,
  }
}

/** Computes a crisp regional framing around the selected hub and its nearby neighbors (<= 2200 km). */
function regionalViewFor(nodes: readonly SkellyNetNodeView[], focusId: string | null): { centerLon: number; centerLat: number; spanLon: number } {
  const focus = nodes.find(n => n.villageId === focusId) ?? nodes[0]
  if (!focus) return { centerLon: 0, centerLat: 16, spanLon: WORLD_SPAN_LON }
  const nearby = nodes.filter(n =>
    n.villageId === focus.villageId
    || n.clusterId === focus.clusterId
    || kmTo({ lat: focus.lat, lon: focus.lon }, { lat: n.lat, lon: n.lon }) <= 2200,
  )
  const lons = nearby.map(n => n.lon)
  const lats = nearby.map(n => n.lat)
  const minLon = Math.min(...lons)
  const maxLon = Math.max(...lons)
  const minLat = Math.min(...lats)
  const maxLat = Math.max(...lats)
  const centerLon = (minLon + maxLon) / 2
  const centerLat = (minLat + maxLat) / 2
  const cosLat = Math.max(0.4, Math.cos(centerLat * RAD))
  const neededLon = Math.max(18, (maxLon - minLon) * 1.55 + 10)
  const neededFromLat = ((maxLat - minLat) * 1.65 + 8) * (VIEW_W / VIEW_H) / cosLat
  const spanLon = Math.min(115, Math.max(neededLon, neededFromLat))
  return { centerLon, centerLat, spanLon }
}

function unitVec(lat: number, lon: number): [number, number, number] {
  const phi = lat * RAD
  const lam = lon * RAD
  const c = Math.cos(phi)
  return [c * Math.cos(lam), Math.sin(phi), c * Math.sin(lam)]
}

function projectToMap(bounds: MapBounds, lat: number, lon: number): { x: number; y: number } {
  const x = ((lon - bounds.lon0) / bounds.spanLon) * VIEW_W
  const y = ((bounds.lat1 - lat) / bounds.spanLat) * VIEW_H
  return { x, y }
}

/** Interactive flat cartographic SkellyNet map rendered directly from SkellySpeak's real world
 * terrain (`Globe`), overlaid with weighted Voronoi territories, golden roads, feeder capillaries,
 * near-miss land-gap previews, Babel Borders, curved undersea cables, and clickable hub medallions. */
export function SkellyNetTopology({ network, globe = null, selectedId, onSelect }: {
  network: SkellyNetSnapshot
  globe?: Globe | null
  selectedId: string | null
  onSelect: (villageId: string) => void
}) {
  const tr = useI18n()
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const svgRef = useRef<SVGSVGElement>(null)
  const dragRef = useRef<{ x: number; y: number; lon: number; lat: number; moved: boolean } | null>(null)

  const [mode, setMode] = useState<'region' | 'world'>('region')
  const [camera, setCamera] = useState<{ centerLon: number; centerLat: number; spanLon: number }>(() =>
    regionalViewFor(network.nodes, selectedId),
  )

  const selectedNode = useMemo(
    () => network.nodes.find(n => n.villageId === selectedId) ?? network.nodes[0] ?? null,
    [network.nodes, selectedId],
  )

  // Re-frame gently onto the selected hub's region when switching hubs in regional mode.
  const lastFocusedRef = useRef<string | null>(selectedId)
  useEffect(() => {
    if (selectedId && selectedId !== lastFocusedRef.current) {
      lastFocusedRef.current = selectedId
      if (mode === 'region') {
        setCamera(regionalViewFor(network.nodes, selectedId))
      }
    }
  }, [selectedId, mode, network.nodes])

  const bounds = useMemo(
    () => makeBounds(camera.centerLon, camera.centerLat, camera.spanLon),
    [camera.centerLon, camera.centerLat, camera.spanLon],
  )

  // Paint real pixel-art terrain + weighted Voronoi territories onto the flat map canvas.
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const img = ctx.createImageData(GRID_W, GRID_H)
    const pixels = new Uint32Array(img.data.buffer)
    const owners = new Int16Array(GRID_W * GRID_H)
    const norms = new Float32Array(GRID_W * GRID_H)

    const bridgedLangs = new Set<string>()
    const byIdRaw = new Map(network.nodes.map(n => [n.villageId, n]))
    for (const edge of network.edges) {
      if (edge.kind === 'bridge' || edge.kind === 'cable') {
        const a = byIdRaw.get(edge.villageA)
        const b = byIdRaw.get(edge.villageB)
        if (a && b) {
          const pair = a.languageId < b.languageId ? `${a.languageId}:${b.languageId}` : `${b.languageId}:${a.languageId}`
          bridgedLangs.add(pair)
        }
      }
    }

    const prep = network.nodes.map(node => ({
      node,
      vec: unitVec(node.lat, node.lon),
      minDot: Math.cos(Math.min(Math.PI, Math.max(1, node.radiusKm) / EARTH)),
      wash: langWash(node.languageId),
      selected: node.villageId === selectedId,
    }))

    // Pass 1: terrain pixel + weighted Voronoi membership
    for (let gy = 0; gy < GRID_H; gy += 1) {
      const lat = bounds.lat1 - ((gy + 0.5) / GRID_H) * bounds.spanLat
      const phi = lat * RAD
      const sinPhi = Math.sin(phi)
      const cosPhi = Math.cos(phi)
      for (let gx = 0; gx < GRID_W; gx += 1) {
        const idx = gy * GRID_W + gx
        const lon = bounds.lon0 + ((gx + 0.5) / GRID_W) * bounds.spanLon

        // Base terrain pixel from SkellySpeak's real Globe grid
        let base: Color = OCEAN_TONES[5]
        if (globe && lat >= -89.5 && lat <= 89.5) {
          const wrappedLon = ((lon + 180) % 360 + 360) % 360 - 180
          const cell = cellAt(lat, wrappedLon)
          const ground = globe.ground[cell]
          if (ground === 0) {
            const away = globe.offshore[cell]
            const band = away < 2 ? 0 : away < 5 ? 1 : away < 11 ? 2 : away < 22 ? 3 : away < 38 ? 4 : 5
            base = OCEAN_TONES[band]
          } else {
            const ramp = LAND_TONES[ground - 1] ?? LAND_TONES[3]
            const rel = globe.relief[cell]
            base = rel > 158 ? ramp[2] : rel < 78 ? ramp[0] : ramp[1]
          }
        }
        pixels[idx] = base

        // Weighted spherical Voronoi cell ownership
        const lam = lon * RAD
        const ux = cosPhi * Math.cos(lam)
        const uy = sinPhi
        const uz = cosPhi * Math.sin(lam)
        let best = -1
        let bestScore = 1.0001
        for (let i = 0; i < prep.length; i += 1) {
          const p = prep[i]
          const dot = ux * p.vec[0] + uy * p.vec[1] + uz * p.vec[2]
          if (dot < p.minDot) continue
          const distKm = Math.acos(Math.min(1, Math.max(-1, dot))) * EARTH
          const score = distKm / Math.max(1, p.node.radiusKm)
          if (score < bestScore) {
            bestScore = score
            best = i
          }
        }
        owners[idx] = best
        norms[idx] = best >= 0 ? bestScore : 0
      }
    }

    // Pass 2: composite Voronoi washes, golden cell partitions, violet Babel Borders, & frontier rims
    for (let gy = 0; gy < GRID_H; gy += 1) {
      for (let gx = 0; gx < GRID_W; gx += 1) {
        const idx = gy * GRID_W + gx
        const owner = owners[idx]
        if (owner < 0) continue

        const p = prep[owner]
        const nL = gx > 0 ? owners[idx - 1] : -1
        const nR = gx + 1 < GRID_W ? owners[idx + 1] : -1
        const nU = gy > 0 ? owners[idx - GRID_W] : -1
        const nD = gy + 1 < GRID_H ? owners[idx + GRID_W] : -1

        let other = -1
        if (nL >= 0 && nL !== owner) other = nL
        else if (nR >= 0 && nR !== owner) other = nR
        else if (nU >= 0 && nU !== owner) other = nU
        else if (nD >= 0 && nD !== owner) other = nD

        const outer = nL === -1 || nR === -1 || nU === -1 || nD === -1
        if (other >= 0) {
          const otherLang = prep[other].node.languageId
          const sameLang = otherLang === p.node.languageId
          const pair = p.node.languageId < otherLang ? `${p.node.languageId}:${otherLang}` : `${otherLang}:${p.node.languageId}`
          const babel = !sameLang && !bridgedLangs.has(pair)
          pixels[idx] = mix(pixels[idx], babel ? VORONOI_BORDER : VORONOI_GOLD, babel ? 0.92 : 0.88)
        } else if (outer) {
          pixels[idx] = mix(pixels[idx], p.selected ? VORONOI_RIM : VORONOI_GOLD, p.selected ? 0.92 : 0.72)
        } else {
          const edgeBoost = norms[idx] * norms[idx]
          const strength = (p.selected ? 0.2 : 0.14) + edgeBoost * (p.selected ? 0.24 : 0.18)
          pixels[idx] = mix(pixels[idx], p.wash, strength)
        }
      }
    }

    ctx.putImageData(img, 0, 0)
  }, [globe, bounds, network.nodes, network.edges, selectedId])

  const projected = useMemo(
    () => network.nodes.map(node => ({ node, ...projectToMap(bounds, node.lat, node.lon) })),
    [network.nodes, bounds],
  )
  const byId = useMemo(() => new Map(projected.map(item => [item.node.villageId, item])), [projected])

  // Compute non-overlapping visible labels, prioritizing selected hub, higher ranks, and regional proximity.
  const labeledIds = useMemo(() => {
    const ordered = [...projected].sort((a, b) => {
      if (a.node.villageId === selectedId) return -1
      if (b.node.villageId === selectedId) return 1
      return b.node.rank - a.node.rank || b.node.radiusKm - a.node.radiusKm
    })
    const kept: { x: number; y: number; w: number }[] = []
    const ids = new Set<string>()
    for (const item of ordered) {
      if (item.x < -10 || item.x > VIEW_W + 10 || item.y < -10 || item.y > VIEW_H + 10) continue
      const w = Math.max(46, item.node.name.length * 6.8 + 10)
      const ly = item.y + 20
      const collides = kept.some(box => Math.abs(box.x - item.x) < (box.w + w) * 0.5 && Math.abs(box.y - ly) < 16)
      if (!collides || item.node.villageId === selectedId) {
        kept.push({ x: item.x, y: ly, w })
        ids.add(item.node.villageId)
      }
    }
    return ids
  }, [projected, selectedId])

  // Near-miss land-gap previews between disconnected clusters within 900 km (so players see exact gaps to bridge).
  const gapPreviews = useMemo(() => {
    const linked = new Set<string>()
    for (const e of network.edges) {
      linked.add(e.villageA < e.villageB ? `${e.villageA}|${e.villageB}` : `${e.villageB}|${e.villageA}`)
    }
    const bestByClusterPair = new Map<string, { a: (typeof projected)[number]; b: (typeof projected)[number]; km: number }>()
    for (let i = 0; i < projected.length; i += 1) {
      const a = projected[i]
      for (let j = i + 1; j < projected.length; j += 1) {
        const b = projected[j]
        if (a.node.clusterId === b.node.clusterId) continue
        const pair = a.node.villageId < b.node.villageId ? `${a.node.villageId}|${b.node.villageId}` : `${b.node.villageId}|${a.node.villageId}`
        if (linked.has(pair)) continue
        const dKm = Math.round(kmTo({ lat: a.node.lat, lon: a.node.lon }, { lat: b.node.lat, lon: b.node.lon }))
        if (dKm > 950) continue
        const cKey = a.node.clusterId < b.node.clusterId ? `${a.node.clusterId}|${b.node.clusterId}` : `${b.node.clusterId}|${a.node.clusterId}`
        const prev = bestByClusterPair.get(cKey)
        if (!prev || dKm < prev.km) bestByClusterPair.set(cKey, { a, b, km: dKm })
      }
    }
    return [...bestByClusterPair.values()]
  }, [projected, network.edges])

  // Graticule ticks adapted to current zoom
  const gridStep = bounds.spanLon > 140 ? 30 : bounds.spanLon > 55 ? 15 : 5
  const lonLines: number[] = []
  for (let lon = Math.ceil(bounds.lon0 / gridStep) * gridStep; lon <= bounds.lon1; lon += gridStep) lonLines.push(lon)
  const latLines: number[] = []
  for (let lat = Math.ceil(bounds.lat0 / gridStep) * gridStep; lat <= bounds.lat1; lat += gridStep) latLines.push(lat)

  function zoomBy(factor: number) {
    setCamera(cur => {
      const nextSpan = Math.max(MIN_SPAN_LON, Math.min(WORLD_SPAN_LON, cur.spanLon * factor))
      setMode(nextSpan >= 280 ? 'world' : 'region')
      return { ...cur, spanLon: nextSpan }
    })
  }

  function handlePointerDown(event: PointerEvent<SVGSVGElement>) {
    if ((event.target as Element).closest('.skellynet-node')) return
    event.currentTarget.setPointerCapture(event.pointerId)
    dragRef.current = { x: event.clientX, y: event.clientY, lon: bounds.centerLon, lat: bounds.centerLat, moved: false }
  }

  function handlePointerMove(event: PointerEvent<SVGSVGElement>) {
    const drag = dragRef.current
    if (!drag || !svgRef.current) return
    const rect = svgRef.current.getBoundingClientRect()
    if (!rect.width || !rect.height) return
    const dx = event.clientX - drag.x
    const dy = event.clientY - drag.y
    if (Math.hypot(dx, dy) > 3) drag.moved = true
    if (!drag.moved) return
    const dLon = (-dx / rect.width) * bounds.spanLon
    const dLat = (dy / rect.height) * bounds.spanLat
    setCamera(cur => ({ ...cur, centerLon: drag.lon + dLon, centerLat: clampLat(drag.lat + dLat) }))
  }

  function handlePointerUp() {
    dragRef.current = null
  }

  function handleWheel(event: WheelEvent<SVGSVGElement>) {
    event.preventDefault()
    zoomBy(event.deltaY > 0 ? 1.28 : 0.78)
  }

  if (projected.length === 0) return null

  const selectedProj = selectedNode ? byId.get(selectedNode.villageId) ?? null : null
  const reachRx = selectedProj
    ? ((selectedProj.node.maxLinkKm / (111.32 * Math.max(0.25, Math.cos(selectedProj.node.lat * RAD)))) / bounds.spanLon) * VIEW_W
    : 0
  const reachRy = selectedProj
    ? ((selectedProj.node.maxLinkKm / 111.32) / bounds.spanLat) * VIEW_H
    : 0

  return <div className="skellynet-map-frame">
    <div className="skellynet-map-stage">
      <canvas
        ref={canvasRef}
        className="skellynet-map-canvas"
        width={GRID_W}
        height={GRID_H}
        aria-hidden="true"
      />
      <svg
        ref={svgRef}
        className="skellynet-map-svg"
        viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
        role="img"
        aria-label={tr('SkellyNet')}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onWheel={handleWheel}
      >
        {/* Subtle latitude/longitude cartographic graticule */}
        <g className="skellynet-grid" aria-hidden="true">
          {lonLines.map(lon => {
            const x = ((lon - bounds.lon0) / bounds.spanLon) * VIEW_W
            return <line key={`lon-${lon}`} x1={x} y1={0} x2={x} y2={VIEW_H} />
          })}
          {latLines.map(lat => {
            const y = ((bounds.lat1 - lat) / bounds.spanLat) * VIEW_H
            return <line key={`lat-${lat}`} x1={0} y1={y} x2={VIEW_W} y2={y} />
          })}
        </g>

        {/* Selected hub true-scale max-link reach ellipse */}
        {selectedProj && reachRx > 8 && reachRx < VIEW_W * 1.4 && (
          <ellipse
            cx={selectedProj.x}
            cy={selectedProj.y}
            rx={reachRx}
            ry={reachRy}
            className="skellynet-reach-ring"
            aria-hidden="true"
          />
        )}

        {/* Near-miss land-gap previews (shows exact km gap to bridge between nearby clusters) */}
        <g aria-hidden="true">
          {gapPreviews.map(({ a, b, km }) => {
            const mx = (a.x + b.x) / 2
            const my = (a.y + b.y) / 2
            const spanPx = Math.hypot(b.x - a.x, b.y - a.y)
            return <g key={`gap-${a.node.villageId}-${b.node.villageId}`}>
              <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} className="skellynet-gap-line" />
              {spanPx > 48 && (
                <text x={mx} y={my - 12} textAnchor="middle" className="skellynet-gap-label">
                  {tr('{km} km', { km })}
                </text>
              )}
            </g>
          })}
        </g>

        {/* Purchasable undersea cable offer arcs */}
        <g aria-hidden="true">
          {network.cableOffers.map(offer => {
            const a = byId.get(offer.villageA)
            const b = byId.get(offer.villageB)
            if (!a || !b) return null
            const mx = (a.x + b.x) / 2
            const my = (a.y + b.y) / 2 - Math.min(54, Math.hypot(b.x - a.x, b.y - a.y) * 0.18)
            return <path
              key={`offer-${offer.villageA}-${offer.villageB}`}
              d={`M ${a.x} ${a.y} Q ${mx} ${my} ${b.x} ${b.y}`}
              className="skellynet-edge-preview"
              data-eligible={offer.eligible ? '' : undefined}
            />
          })}
        </g>

        {/* Live network links: golden roads, feeder capillaries, Babel borders, and sea cables */}
        <g aria-hidden="true">
          {network.edges.map(edge => {
            const a = byId.get(edge.villageA)
            const b = byId.get(edge.villageB)
            if (!a || !b) return null
            const dx = b.x - a.x
            const dy = b.y - a.y
            const dist = Math.hypot(dx, dy) || 1
            const lift = edge.kind === 'cable' ? Math.min(58, dist * 0.2) : edge.kind === 'bridge' ? 18 : 0
            const nx = -dy / dist
            const ny = dx / dist
            const mx = (a.x + b.x) / 2 + (lift === 0 ? nx * Math.min(10, dist * 0.06) : 0)
            const my = (a.y + b.y) / 2 + (lift === 0 ? ny * Math.min(10, dist * 0.06) : -lift)
            const path = `M ${a.x} ${a.y} Q ${mx} ${my} ${b.x} ${b.y}`

            return <g key={edge.id}>
              <path d={path} className="skellynet-edge-casing" />
              <path
                d={path}
                className={`skellynet-edge is-${edge.kind}${edge.feeder ? ' is-feeder' : ''}`}
              />
              {edge.kind === 'border' && (
                <polygon
                  points={`${mx},${my - 5} ${mx + 5},${my} ${mx},${my + 5} ${mx - 5},${my}`}
                  className="skellynet-border-mark"
                />
              )}
            </g>
          })}
        </g>

        {/* Interactive hub medallions with Rank 1–4 pips */}
        <g>
          {projected.map(item => {
            const { node, x, y } = item
            if (x < -24 || x > VIEW_W + 24 || y < -24 || y > VIEW_H + 24) return null
            const isSelected = node.villageId === selectedId
            const r = (mode === 'world' ? 5.5 : 7) + node.rank * 1.4
            const pipGap = 5.2
            const pipStart = x - ((node.rank - 1) * pipGap) / 2
            const pipY = y - r - 5
            const showLabel = labeledIds.has(node.villageId)
            return <g
              key={node.villageId}
              className="skellynet-node"
              data-selected={isSelected ? '' : undefined}
              data-rank={node.rank}
              role="button"
              tabIndex={0}
              aria-label={`${node.name}, ${tr('Rank {rank}', { rank: node.rank })}`}
              aria-pressed={isSelected}
              onClick={() => onSelect(node.villageId)}
              onKeyDown={event => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault()
                  onSelect(node.villageId)
                }
              }}
            >
              {isSelected && <circle cx={x} cy={y} r={r + 5} className="skellynet-node-focus" />}
              <circle cx={x} cy={y} r={r} className="skellynet-node-ring" />
              <circle cx={x} cy={y} r={Math.max(3, r - 3.5)} className="skellynet-node-core" />
              {Array.from({ length: node.rank }, (_, idx) => (
                <circle key={idx} cx={pipStart + idx * pipGap} cy={pipY} r={1.8} className="skellynet-node-pip" />
              ))}
              {showLabel && (
                <text x={x} y={y + r + 13} textAnchor="middle" className="skellynet-node-label">
                  {node.name}
                </text>
              )}
            </g>
          })}
        </g>
      </svg>

      {/* Framing & zoom controls over the flat map */}
      <div className="skellynet-map-tools" role="group" aria-label={tr('SkellyNet')}>
        {selectedNode && (
          <button
            type="button"
            className="skellynet-map-btn"
            aria-pressed={mode === 'region'}
            onClick={() => {
              setMode('region')
              setCamera(regionalViewFor(network.nodes, selectedNode.villageId))
            }}
          >
            <span dir="auto">{selectedNode.name}</span>
          </button>
        )}
        <button
          type="button"
          className="skellynet-map-btn"
          aria-pressed={mode === 'world'}
          onClick={() => {
            setMode('world')
            setCamera({ centerLon: 0, centerLat: 14, spanLon: WORLD_SPAN_LON })
          }}
        >
          {tr('World')}
        </button>
        <button
          type="button"
          className="skellynet-map-btn is-icon"
          aria-label={tr('Zoom in')}
          title={tr('Zoom in')}
          onClick={() => zoomBy(0.62)}
        >
          +
        </button>
        <button
          type="button"
          className="skellynet-map-btn is-icon"
          aria-label={tr('Zoom out')}
          title={tr('Zoom out')}
          onClick={() => zoomBy(1.6)}
        >
          −
        </button>
      </div>
    </div>

    <div className="skellynet-legend" aria-hidden="true">
      <span><i className="skellynet-swatch is-road" />{tr('Road')}</span>
      <span><i className="skellynet-swatch is-feeder" />{tr('Feeder')}</span>
      <span><i className="skellynet-swatch is-border" />{tr('Babel border')}</span>
      <span><i className="skellynet-swatch is-cable" />{tr('Sea cable')}</span>
    </div>
  </div>
}
