import { EARTH, RAD, kmTo, type At } from '../../../domain/world/land'
import type { SkellyNetNodeView, SkellyNetSnapshot } from '../../../state/world/board'
import { cssFrom } from '../art/canvas'
import { geoAt, type Camera, type Viewport } from './camera'
import type { PageAt } from './page'

type Rgb = readonly [number, number, number]

const INK_DARK: Rgb = [30, 18, 12]
const ROAD_GLOW: Rgb = [255, 204, 74]
const ROAD_CORE: Rgb = [255, 238, 162]
const FEEDER_CORE: Rgb = [255, 214, 108]
const BORDER_GLOW: Rgb = [180, 96, 255]
const BORDER_CORE: Rgb = [228, 182, 255]
const CABLE_GLOW: Rgb = [64, 224, 194]
const CABLE_CORE: Rgb = [152, 252, 228]
const PULSE_CORE: Rgb = [255, 252, 214]
const HUB_GOLD: Rgb = [255, 222, 114]
const HUB_TEAL: Rgb = [118, 248, 218]
const HUB_RING: Rgb = [255, 238, 164]
const PREVIEW_GOLD: Rgb = [255, 224, 132]

/** Deterministic warm cartographic washes for Voronoi cells by language, keeping land legible. */
const LANGUAGE_TINTS: readonly Rgb[] = [
  [255, 210, 92],
  [92, 218, 198],
  [244, 152, 114],
  [142, 216, 124],
  [136, 184, 252],
  [234, 148, 224],
]

const alphaByte = (a: number) => Math.max(0, Math.min(255, Math.round(a * 255)))
const tint = (rgb: Rgb, a: number) => cssFrom([rgb[0], rgb[1], rgb[2], alphaByte(a)])

function languageTint(languageId: string): Rgb {
  let hash = 2166136261
  for (let i = 0; i < languageId.length; i += 1) {
    hash = Math.imul(hash ^ languageId.charCodeAt(i), 16777619)
  }
  return LANGUAGE_TINTS[(hash >>> 0) % LANGUAGE_TINTS.length]
}

function unitVec(lat: number, lon: number): [number, number, number] {
  const phi = lat * RAD
  const lam = lon * RAD
  const c = Math.cos(phi)
  return [c * Math.cos(lam), Math.sin(phi), c * Math.sin(lam)]
}

/** Great-circle destination point at bearing `brg` (rad) and angular distance `ang` (rad). */
function stepSphere(latDeg: number, lonDeg: number, brg: number, ang: number): At {
  const lat1 = latDeg * RAD
  const lon1 = lonDeg * RAD
  const sinLat1 = Math.sin(lat1)
  const cosLat1 = Math.cos(lat1)
  const sinAng = Math.sin(ang)
  const cosAng = Math.cos(ang)
  const lat2 = Math.asin(Math.max(-1, Math.min(1, sinLat1 * cosAng + cosLat1 * sinAng * Math.cos(brg))))
  const lon2 = lon1 + Math.atan2(Math.sin(brg) * sinAng * cosLat1, cosAng - sinLat1 * Math.sin(lat2))
  return { lat: lat2 / RAD, lon: ((lon2 / RAD + 540) % 360) - 180 }
}

/** Interpolates along the great circle between two points (`t` in [0, 1]). */
function slerpAt(a: [number, number, number], b: [number, number, number], t: number): At {
  const dot = Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]))
  const omega = Math.acos(dot)
  let x: number
  let y: number
  let z: number
  if (omega < 1e-4) {
    x = a[0] + (b[0] - a[0]) * t
    y = a[1] + (b[1] - a[1]) * t
    z = a[2] + (b[2] - a[2]) * t
  } else {
    const sinO = Math.sin(omega)
    const wa = Math.sin((1 - t) * omega) / sinO
    const wb = Math.sin(t * omega) / sinO
    x = a[0] * wa + b[0] * wb
    y = a[1] * wa + b[1] * wb
    z = a[2] * wa + b[2] * wb
  }
  const len = Math.hypot(x, y, z) || 1
  return {
    lat: Math.asin(Math.max(-1, Math.min(1, y / len))) / RAD,
    lon: Math.atan2(z / len, x / len) / RAD,
  }
}

export interface SkellyNetDrawArgs {
  vp: Viewport
  eye: Camera
  sheetAt: PageAt | null
  network: SkellyNetSnapshot | null
  project: (at: At) => { x: number; y: number; front: number }
  selectedPlaceId: string | null
  clock: number
  still: boolean
  globeGrain: number
  /** True when zoomed down onto the flat tiled overland map so fills stay translucent over ground art. */
  onFlatMap?: boolean
}

interface PreparedNode {
  node: SkellyNetNodeView
  vec: [number, number, number]
  minDot: number
  tint: Rgb
  selected: boolean
}

/** Paints SkellyNet directly onto the 3D spherical globe:
 * 1. Cached pixel-aligned spherical weighted Voronoi territory cells (gold seams & violet Babel Borders)
 * 2. Selected-hub reach rings & dotted near-miss link preview arcs
 * 3. Golden trunk roads, animated feeder synergy capillaries, Babel Borders, & geodesic sea cables
 * 4. Hub rank medallions (1–4 stars/rings). */
export class SkellyNetPainter {
  private buffer: HTMLCanvasElement | null = null
  private bufCtx: CanvasRenderingContext2D | null = null
  private img: ImageData | null = null
  private owners = new Int16Array(0)
  private norms = new Float32Array(0)
  private cacheKey = ''
  private bufW = 0
  private bufH = 0
  private step = 4

  private ensureBuffer(w: number, h: number): CanvasRenderingContext2D | null {
    if (!this.buffer) {
      this.buffer = document.createElement('canvas')
      this.bufCtx = this.buffer.getContext('2d')
    }
    if (!this.bufCtx) return null
    if (this.buffer.width !== w || this.buffer.height !== h) {
      this.buffer.width = w
      this.buffer.height = h
      this.img = this.bufCtx.createImageData(w, h)
      this.owners = new Int16Array(w * h)
      this.norms = new Float32Array(w * h)
    }
    this.bufW = w
    this.bufH = h
    return this.bufCtx
  }

  private renderVoronoi(args: SkellyNetDrawArgs, nodes: readonly PreparedNode[], bridgedLangs: ReadonlySet<string>): void {
    const { vp, eye, sheetAt, globeGrain } = args
    const step = Math.max(globeGrain * 2, Math.ceil(Math.sqrt((vp.width * vp.height) / 72_000)))
    const w = Math.max(1, Math.ceil(vp.width / step))
    const h = Math.max(1, Math.ceil(vp.height / step))
    const bctx = this.ensureBuffer(w, h)
    if (!bctx || !this.img) return
    this.step = step

    const owners = this.owners
    const norms = this.norms
    const data = this.img.data
    const count = nodes.length

    for (let gy = 0; gy < h; gy += 1) {
      const py = (gy + 0.5) * step
      for (let gx = 0; gx < w; gx += 1) {
        const idx = gy * w + gx
        const px = (gx + 0.5) * step
        const at = geoAt(vp, eye, sheetAt, px, py)
        if (!at) {
          owners[idx] = -1
          continue
        }
        const [ux, uy, uz] = unitVec(at.lat, at.lon)
        let best = -1
        let bestScore = 1.0001
        for (let i = 0; i < count; i += 1) {
          const pn = nodes[i]
          const dot = ux * pn.vec[0] + uy * pn.vec[1] + uz * pn.vec[2]
          if (dot < pn.minDot) continue
          const distKm = Math.acos(Math.min(1, Math.max(-1, dot))) * EARTH
          const score = distKm / Math.max(1, pn.node.radiusKm)
          if (score < bestScore) {
            bestScore = score
            best = i
          }
        }
        owners[idx] = best
        norms[idx] = best >= 0 ? bestScore : 0
      }
    }

    data.fill(0)
    for (let gy = 0; gy < h; gy += 1) {
      for (let gx = 0; gx < w; gx += 1) {
        const idx = gy * w + gx
        const owner = owners[idx]
        if (owner < 0) continue

        const pn = nodes[owner]
        const nLeft = gx > 0 ? owners[idx - 1] : -1
        const nRight = gx + 1 < w ? owners[idx + 1] : -1
        const nUp = gy > 0 ? owners[idx - w] : -1
        const nDown = gy + 1 < h ? owners[idx + w] : -1

        let otherNeighbor = -1
        if (nLeft >= 0 && nLeft !== owner) otherNeighbor = nLeft
        else if (nRight >= 0 && nRight !== owner) otherNeighbor = nRight
        else if (nUp >= 0 && nUp !== owner) otherNeighbor = nUp
        else if (nDown >= 0 && nDown !== owner) otherNeighbor = nDown

        const outerEdge = nLeft === -1 || nRight === -1 || nUp === -1 || nDown === -1
        const off = idx * 4

        if (otherNeighbor >= 0) {
          const otherLang = nodes[otherNeighbor].node.languageId
          const sameLang = otherLang === pn.node.languageId
          const pairKey = pn.node.languageId < otherLang
            ? `${pn.node.languageId}:${otherLang}`
            : `${otherLang}:${pn.node.languageId}`
          const babelSeam = !sameLang && !bridgedLangs.has(pairKey)
          const rgb = babelSeam ? BORDER_CORE : PULSE_CORE
          data[off] = rgb[0]
          data[off + 1] = rgb[1]
          data[off + 2] = rgb[2]
          data[off + 3] = babelSeam ? 250 : 235
        } else if (outerEdge) {
          const rgb = pn.selected ? PULSE_CORE : ROAD_CORE
          data[off] = rgb[0]
          data[off + 1] = rgb[1]
          data[off + 2] = rgb[2]
          data[off + 3] = pn.selected ? 250 : 215
        } else {
          // Gentle cartographic tint: clear at hub core, warm radial rim toward Voronoi edge.
          const edgeBoost = norms[idx] * norms[idx]
          const baseAlpha = (pn.selected ? 0.18 : 0.12) + edgeBoost * (pn.selected ? 0.28 : 0.22)
          const alpha = args.onFlatMap ? baseAlpha * 0.55 : baseAlpha
          data[off] = pn.tint[0]
          data[off + 1] = pn.tint[1]
          data[off + 2] = pn.tint[2]
          data[off + 3] = alphaByte(alpha)
        }
      }
    }

    bctx.putImageData(this.img, 0, 0)
  }

  draw(ctx: CanvasRenderingContext2D, args: SkellyNetDrawArgs): void {
    const { vp, eye, network, project, selectedPlaceId, clock, still } = args
    if (!network || network.nodes.length === 0) return

    const prepared: PreparedNode[] = network.nodes.map(node => ({
      node,
      vec: unitVec(node.lat, node.lon),
      minDot: Math.cos(Math.min(Math.PI, Math.max(1, node.radiusKm) / EARTH)),
      tint: languageTint(node.languageId),
      selected: selectedPlaceId !== null
        ? node.placeId === selectedPlaceId
        : node.villageId === network.activeVillageId,
    }))

    const byId = new Map<string, PreparedNode & { x: number; y: number; front: number }>()
    for (const pn of prepared) {
      const p = project({ lat: pn.node.lat, lon: pn.node.lon })
      byId.set(pn.node.villageId, { ...pn, ...p })
    }

    const bridgedLangs = new Set<string>()
    const linkedPairs = new Set<string>()
    for (const edge of network.edges) {
      const pair = edge.villageA < edge.villageB ? `${edge.villageA}|${edge.villageB}` : `${edge.villageB}|${edge.villageA}`
      linkedPairs.add(pair)
      if (edge.kind === 'bridge' || edge.kind === 'cable') {
        const a = byId.get(edge.villageA)
        const b = byId.get(edge.villageB)
        if (a && b) {
          const k = a.node.languageId < b.node.languageId
            ? `${a.node.languageId}:${b.node.languageId}`
            : `${b.node.languageId}:${a.node.languageId}`
          bridgedLangs.add(k)
        }
      }
    }

    // 1. Spherical/flat weighted Voronoi territory layer (cached between frames).
    const netSig = network.nodes.map(n => `${n.villageId}:${n.rank}:${n.radiusKm}`).join(',')
    const key = [
      vp.width, vp.height, Math.round(vp.cx), Math.round(vp.cy),
      eye.lat.toFixed(3), eye.lon.toFixed(3), eye.s.toFixed(3),
      args.sheetAt?.key ?? 'sphere', args.onFlatMap ? 'flat' : 'globe', selectedPlaceId ?? '', network.edges.length, netSig,
    ].join('|')
    if (key !== this.cacheKey) {
      this.renderVoronoi(args, prepared, bridgedLangs)
      this.cacheKey = key
    }
    if (this.buffer) {
      ctx.save()
      ctx.imageSmoothingEnabled = false
      ctx.drawImage(this.buffer, 0, 0, this.bufW, this.bufH, 0, 0, this.bufW * this.step, this.bufH * this.step)
      ctx.restore()
    }

    const ratio = vp.ratio
    const zoomWhole = eye.s / vp.fit
    const pad = 180 * ratio
    const feederAlpha = Math.max(0.45, Math.min(0.95, (zoomWhole - 0.55) * 0.72))

    ctx.save()
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'

    // 2. Selected/active hub max-link reach ring + dotted near-miss previews for next upgrades.
    const focus = [...byId.values()].find(n => n.selected) ?? null
    if (focus && focus.front > 0.08) {
      const ang = Math.min(Math.PI * 0.45, focus.node.maxLinkKm / EARTH)
      ctx.setLineDash([5 * ratio, 5 * ratio])
      ctx.strokeStyle = tint(PREVIEW_GOLD, 0.58)
      ctx.lineWidth = 1.4 * ratio
      ctx.beginPath()
      let started = false
      const steps = 48
      for (let i = 0; i <= steps; i += 1) {
        const pt = stepSphere(focus.node.lat, focus.node.lon, (i / steps) * Math.PI * 2, ang)
        const s = project(pt)
        if (s.front < 0.06) { started = false; continue }
        if (!started) { ctx.moveTo(s.x, s.y); started = true }
        else ctx.lineTo(s.x, s.y)
      }
      ctx.stroke()
    }

    // Near-miss preview arcs between unlinked clusters so players see exact gaps to bridge.
    const nodeList = [...byId.values()]
    for (let i = 0; i < nodeList.length; i += 1) {
      const a = nodeList[i]
      if (a.front < 0.08) continue
      for (let j = i + 1; j < nodeList.length; j += 1) {
        const b = nodeList[j]
        if (b.front < 0.08) continue
        if (a.node.clusterId === b.node.clusterId) continue
        const pair = a.node.villageId < b.node.villageId
          ? `${a.node.villageId}|${b.node.villageId}`
          : `${b.node.villageId}|${a.node.villageId}`
        if (linkedPairs.has(pair)) continue
        const dKm = kmTo({ lat: a.node.lat, lon: a.node.lon }, { lat: b.node.lat, lon: b.node.lon })
        const reach = Math.max(a.node.maxLinkKm, b.node.maxLinkKm)
        if (dKm > reach && dKm <= Math.min(1800, reach * 3.0)) {
          ctx.setLineDash([6 * ratio, 6 * ratio])
          ctx.strokeStyle = tint(INK_DARK, 0.55)
          ctx.lineWidth = 3.6 * ratio
          ctx.beginPath()
          ctx.moveTo(a.x, a.y)
          ctx.lineTo(b.x, b.y)
          ctx.stroke()

          ctx.strokeStyle = tint(PREVIEW_GOLD, 0.85)
          ctx.lineWidth = 1.8 * ratio
          ctx.beginPath()
          ctx.moveTo(a.x, a.y)
          ctx.lineTo(b.x, b.y)
          ctx.stroke()
        }
      }
    }

    // 3. Golden roads, animated feeder capillaries, Babel Borders, & geodesic undersea cables.
    for (const edge of network.edges) {
      const a = byId.get(edge.villageA)
      const b = byId.get(edge.villageB)
      if (!a || !b || a.front < 0.06 || b.front < 0.06) continue
      if (
        (a.x < -pad && b.x < -pad) || (a.x > vp.width + pad && b.x > vp.width + pad)
        || (a.y < -pad && b.y < -pad) || (a.y > vp.height + pad && b.y > vp.height + pad)
      ) continue

      const dx = b.x - a.x
      const dy = b.y - a.y
      const dist = Math.hypot(dx, dy) || 1
      const nx = -dy / dist
      const ny = dx / dist
      const vis = Math.min(1, Math.min(a.front, b.front) * 3.5)

      if (edge.kind === 'road') {
        const bend = Math.min(18 * ratio, dist * 0.12)
        const mx = (a.x + b.x) * 0.5 + nx * bend * 0.35
        const my = (a.y + b.y) * 0.5 + ny * bend * 0.35
        const alpha = (edge.feeder ? feederAlpha : 0.96) * vis

        // Dark ink casing so golden roads stay sharp over bright daytime desert/grass too.
        ctx.setLineDash([])
        ctx.strokeStyle = tint(INK_DARK, 0.55 * alpha)
        ctx.lineWidth = (edge.feeder ? 4.4 : 6.4) * ratio
        ctx.beginPath()
        ctx.moveTo(a.x, a.y)
        ctx.quadraticCurveTo(mx, my, b.x, b.y)
        ctx.stroke()

        ctx.strokeStyle = tint(ROAD_GLOW, 0.42 * alpha)
        ctx.lineWidth = (edge.feeder ? 3.2 : 5.0) * ratio
        ctx.beginPath()
        ctx.moveTo(a.x, a.y)
        ctx.quadraticCurveTo(mx, my, b.x, b.y)
        ctx.stroke()

        ctx.strokeStyle = tint(edge.feeder ? FEEDER_CORE : ROAD_CORE, 0.98 * alpha)
        ctx.lineWidth = (edge.feeder ? 1.6 : 2.5) * ratio
        ctx.beginPath()
        ctx.moveTo(a.x, a.y)
        ctx.quadraticCurveTo(mx, my, b.x, b.y)
        ctx.stroke()

        // Feeder synergy motes flow from smaller feeder into larger hub.
        if (!still) {
          const from = edge.feeder && a.node.radiusKm > b.node.radiusKm ? b : a
          const to = from === a ? b : a
          const t = (clock * (edge.feeder ? 0.36 : 0.22) + (a.node.lat + b.node.lon) * 0.05) % 1
          const k = t < 0 ? t + 1 : t
          const inv = 1 - k
          const px = inv * inv * from.x + 2 * inv * k * mx + k * k * to.x
          const py = inv * inv * from.y + 2 * inv * k * my + k * k * to.y
          ctx.fillStyle = tint(PULSE_CORE, 0.92 * alpha)
          ctx.beginPath()
          ctx.arc(px, py, (edge.feeder ? 2.1 : 2.6) * ratio, 0, Math.PI * 2)
          ctx.fill()
        }
      } else if (edge.kind === 'border') {
        ctx.setLineDash([])
        ctx.strokeStyle = tint(INK_DARK, 0.58 * vis)
        ctx.lineWidth = 6.2 * ratio
        ctx.beginPath()
        ctx.moveTo(a.x, a.y)
        ctx.lineTo(b.x, b.y)
        ctx.stroke()

        ctx.strokeStyle = tint(BORDER_GLOW, 0.46 * vis)
        ctx.lineWidth = 4.6 * ratio
        ctx.beginPath()
        ctx.moveTo(a.x, a.y)
        ctx.lineTo(b.x, b.y)
        ctx.stroke()

        ctx.setLineDash([6 * ratio, 4 * ratio])
        ctx.strokeStyle = tint(BORDER_CORE, 0.98 * vis)
        ctx.lineWidth = 2.2 * ratio
        ctx.beginPath()
        ctx.moveTo(a.x, a.y)
        ctx.lineTo(b.x, b.y)
        ctx.stroke()

        // Midpoint border diamond marker.
        const midX = (a.x + b.x) * 0.5
        const midY = (a.y + b.y) * 0.5
        const d = 4.2 * ratio
        ctx.setLineDash([])
        ctx.fillStyle = tint(BORDER_CORE, 0.95 * vis)
        ctx.strokeStyle = tint(INK_DARK, 0.8 * vis)
        ctx.lineWidth = 1.2 * ratio
        ctx.beginPath()
        ctx.moveTo(midX, midY - d)
        ctx.lineTo(midX + d, midY)
        ctx.lineTo(midX, midY + d)
        ctx.lineTo(midX - d, midY)
        ctx.closePath()
        ctx.fill()
        ctx.stroke()
      } else if (edge.kind === 'bridge' || edge.kind === 'cable') {
        const samples = edge.kind === 'cable' ? 18 : 10
        const pts: { x: number; y: number }[] = []
        const lift = edge.kind === 'cable' ? Math.min(54 * ratio, dist * 0.18) : Math.min(24 * ratio, dist * 0.12)
        for (let s = 0; s <= samples; s += 1) {
          const t = s / samples
          const geo = slerpAt(a.vec, b.vec, t)
          const p = project(geo)
          if (p.front < 0.04) continue
          const arcLift = Math.sin(t * Math.PI) * lift
          pts.push({ x: p.x, y: p.y - arcLift })
        }
        if (pts.length >= 2) {
          const trace = () => {
            ctx.beginPath()
            ctx.moveTo(pts[0].x, pts[0].y)
            for (let s = 1; s < pts.length; s += 1) ctx.lineTo(pts[s].x, pts[s].y)
            ctx.stroke()
          }
          ctx.setLineDash([])
          ctx.strokeStyle = tint(INK_DARK, 0.55 * vis)
          ctx.lineWidth = (edge.kind === 'cable' ? 6.8 : 5.4) * ratio
          trace()

          ctx.strokeStyle = tint(CABLE_GLOW, 0.44 * vis)
          ctx.lineWidth = (edge.kind === 'cable' ? 5.2 : 4.2) * ratio
          trace()

          ctx.setLineDash(edge.kind === 'cable' ? [8 * ratio, 4 * ratio] : [])
          ctx.strokeStyle = tint(CABLE_CORE, 0.98 * vis)
          ctx.lineWidth = (edge.kind === 'cable' ? 2.5 : 2.1) * ratio
          trace()

          if (!still && edge.kind === 'cable') {
            const idx = Math.floor(((clock * 0.28) % 1) * (pts.length - 1))
            const frac = ((clock * 0.28) % 1) * (pts.length - 1) - idx
            const p0 = pts[idx]
            const p1 = pts[Math.min(pts.length - 1, idx + 1)]
            ctx.setLineDash([])
            ctx.fillStyle = tint(PULSE_CORE, 0.98 * vis)
            ctx.beginPath()
            ctx.arc(p0.x + (p1.x - p0.x) * frac, p0.y + (p1.y - p0.y) * frac, 3.3 * ratio, 0, Math.PI * 2)
            ctx.fill()
          }
        }
      }
    }

    // 4. Hub Rank medallions (1–4 stars/pips) so Rank 1 vs Rank 4 reads unmistakably from orbit.
    ctx.setLineDash([])
    for (const item of byId.values()) {
      if (item.front < 0.08) continue
      const { node, x, y, selected } = item
      const baseR = (5.2 + node.rank * 2.3) * ratio
      const pulse = still || !selected ? 1 : 1 + 0.07 * Math.sin(clock * 2.8)
      const ringR = baseR * pulse
      const mainRgb = node.rank >= 4 ? HUB_TEAL : HUB_GOLD

      ctx.strokeStyle = tint(INK_DARK, 0.72)
      ctx.lineWidth = (node.rank >= 3 ? 4.2 : 3.2) * ratio
      ctx.beginPath()
      ctx.arc(x, y, ringR, 0, Math.PI * 2)
      ctx.stroke()

      ctx.strokeStyle = tint(mainRgb, selected ? 1 : 0.9)
      ctx.lineWidth = (node.rank >= 3 ? 2.2 : 1.5) * ratio
      ctx.beginPath()
      ctx.arc(x, y, ringR, 0, Math.PI * 2)
      ctx.stroke()

      if (node.rank >= 3 || selected) {
        ctx.strokeStyle = tint(HUB_RING, selected ? 0.62 : 0.42)
        ctx.lineWidth = 1.2 * ratio
        ctx.beginPath()
        ctx.arc(x, y, ringR + 4.2 * ratio, 0, Math.PI * 2)
        ctx.stroke()
      }

      // Rank pips perched above the hub medallion.
      const pipCount = Math.max(1, Math.min(4, node.rank))
      const pipGap = 4.2 * ratio
      const startX = x - ((pipCount - 1) * pipGap) / 2
      const pipY = y - ringR - 4.5 * ratio
      for (let p = 0; p < pipCount; p += 1) {
        const px = startX + p * pipGap
        ctx.fillStyle = tint(INK_DARK, 0.85)
        ctx.beginPath()
        ctx.arc(px, pipY, 2.2 * ratio, 0, Math.PI * 2)
        ctx.fill()
        ctx.fillStyle = tint(mainRgb, 0.98)
        ctx.beginPath()
        ctx.arc(px, pipY, 1.4 * ratio, 0, Math.PI * 2)
        ctx.fill()
      }
    }

    ctx.restore()
  }
}
