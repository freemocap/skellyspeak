import { cellAt, type Globe } from '../../../domain/world/globe-grid'
import { DEG, KINDS, RAD, kmTo, turned, type At } from '../../../domain/world/land'
import type { SkellyNetNodeView, SkellyNetSnapshot } from '../../../state/world/board'
import { GLOBE, color, mix, type Color } from '../art/palette'
import { Holds } from './net-holds'

/// The land under the network in the hubs panel: which part of the world it shows, and its ground with the ground of
/// each hub, painted in the same large pixels as the globe.

export const GRID_W = 320
export const GRID_H = 150
/** How wide it is for its height, wherever it stands. */
export const ASPECT = GRID_W / GRID_H
export const WORLD_SPAN_LON = 356
export const MIN_SPAN_LON = 6

const DUSK_TINT = color('182048')
const VORONOI_GOLD = color('ffdf7a')
const VORONOI_BORDER = color('d9a6ff')
const VORONOI_RIM = color('fff2b8')
const VORONOI_UNLINKED = color('7c89a6')
const VORONOI_UNLINKED_RIM = color('95a3bf')

const OCEAN_TONES: readonly Color[] = GLOBE.ocean.map(tone => mix(tone, DUSK_TINT, 0.34))
const LAND_TONES: readonly (readonly [Color, Color, Color])[] = KINDS.map(kind => {
  const [s, b, l] = GLOBE.land[kind]
  return [
    mix(color(s), DUSK_TINT, 0.28),
    mix(color(b), DUSK_TINT, 0.24),
    mix(color(l), DUSK_TINT, 0.22),
  ] as const
})

export interface MapBounds {
  lon0: number
  lon1: number
  lat0: number
  lat1: number
  centerLon: number
  centerLat: number
  spanLon: number
  spanLat: number
}

/** Where one looks, and how much of the world there is to see. */
export interface Framing { centerLon: number; centerLat: number; spanLon: number }
export const WHOLE_WORLD: Framing = { centerLon: 0, centerLat: 14, spanLon: WORLD_SPAN_LON }

export function clampLat(lat: number): number {
  return Math.max(-72, Math.min(78, lat))
}

export function makeBounds({ centerLon, centerLat, spanLon: rawSpanLon }: Framing, aspect = ASPECT): MapBounds {
  const safeAspect = Number.isFinite(aspect) && aspect > 0.2 ? aspect : ASPECT
  const spanLon = Math.max(MIN_SPAN_LON, Math.min(WORLD_SPAN_LON, rawSpanLon))
  // Keep equirectangular aspect visually true to the center latitude so circles aren't squished.
  const cosLat = Math.max(0.38, Math.cos(centerLat * RAD))
  const spanLat = Math.min(148, (spanLon * cosLat) / safeAspect)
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
export function regionalViewFor(nodes: readonly SkellyNetNodeView[], focusId: string | null): Framing {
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
  const neededFromLat = ((maxLat - minLat) * 1.65 + 8) * ASPECT / cosLat
  const spanLon = Math.min(115, Math.max(neededLon, neededFromLat))
  return { centerLon, centerLat, spanLon }
}

/** Computes a framing that fits a chosen set of hubs comfortably (e.g. only the active connected net). */
export function framingForNodes(nodes: readonly SkellyNetNodeView[]): Framing {
  if (nodes.length === 0) return WHOLE_WORLD
  if (nodes.length === 1) return regionalViewFor(nodes, nodes[0].villageId)
  const lons = nodes.map(n => n.lon)
  const lats = nodes.map(n => n.lat)
  const minLon = Math.min(...lons)
  const maxLon = Math.max(...lons)
  const minLat = Math.min(...lats)
  const maxLat = Math.max(...lats)
  // If nodes span across the antimeridian / whole globe, fall back to the whole world map.
  if (maxLon - minLon > 170) return WHOLE_WORLD
  const centerLon = (minLon + maxLon) / 2
  const centerLat = (minLat + maxLat) / 2
  const cosLat = Math.max(0.4, Math.cos(centerLat * RAD))
  const neededLon = Math.max(20, (maxLon - minLon) * 1.55 + 12)
  const neededFromLat = ((maxLat - minLat) * 1.65 + 10) * ASPECT / cosLat
  const spanLon = Math.min(WORLD_SPAN_LON, Math.max(neededLon, neededFromLat))
  if (spanLon >= 280) return WHOLE_WORLD
  return { centerLon, centerLat, spanLon }
}

/** Where a place stands on a map of given CSS dimensions. */
export function onMap(bounds: MapBounds, { lat, lon }: At, width: number, height = width / ASPECT): { x: number; y: number } {
  return { x: ((lon - bounds.lon0) / bounds.spanLon) * width, y: ((bounds.lat1 - lat) / bounds.spanLat) * height }
}

/** How far so many kilometers are there around a place, across and down. */
export function kmOnMap(bounds: MapBounds, lat: number, km: number, width: number, height = width / ASPECT): { across: number; down: number } {
  return { across: (km / (DEG * Math.max(0.25, Math.cos(lat * RAD))) / bounds.spanLon) * width, down: (km / DEG / bounds.spanLat) * height }
}

/** The color of the ground at a spot, a little darker than on the globe so that the network stands out from it. */
function groundAt(globe: Globe | null, lat: number, lon: number): Color {
  if (!globe || Math.abs(lat) > 89.5) return OCEAN_TONES[5]
  const cell = cellAt(lat, turned(lon)), ground = globe.ground[cell]
  if (ground === 0) {
    const away = globe.offshore[cell]
    return OCEAN_TONES[away < 2 ? 0 : away < 5 ? 1 : away < 11 ? 2 : away < 22 ? 3 : away < 38 ? 4 : 5]
  }
  const [low, middle, high] = LAND_TONES[ground - 1] ?? LAND_TONES[3], relief = globe.relief[cell]
  return relief > 158 ? high : relief < 78 ? low : middle
}

/** The ground, and who holds which part of it. When `reachableIds` is supplied, cut-off hubs
 * outside the active connected net paint in muted cool slate so the active board's reach stands out. */
export function paintLand(
  canvas: HTMLCanvasElement,
  globe: Globe | null,
  bounds: MapBounds,
  network: SkellyNetSnapshot,
  selectedId: string | null,
  reachableIds?: ReadonlySet<string> | null,
): void {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const gw = Math.max(1, canvas.width || GRID_W)
  const gh = Math.max(1, canvas.height || GRID_H)
  const picture = ctx.createImageData(gw, gh), pixels = new Uint32Array(picture.data.buffer)
  const holds = new Holds(network.nodes, network), owners = new Int16Array(gw * gh), shares = new Float32Array(gw * gh)
  for (let gy = 0; gy < gh; gy += 1) {
    const lat = bounds.lat1 - ((gy + 0.5) / gh) * bounds.spanLat, up = Math.sin(lat * RAD), out = Math.cos(lat * RAD)
    for (let gx = 0; gx < gw; gx += 1) {
      const at = gy * gw + gx, lon = bounds.lon0 + ((gx + 0.5) / gw) * bounds.spanLon
      pixels[at] = groundAt(globe, lat, lon)
      owners[at] = holds.at(out * Math.cos(lon * RAD), up, out * Math.sin(lon * RAD))
      shares[at] = holds.share
    }
  }

  // Where two hubs meet there is a seam, a border where nobody translates, and a rim where nobody holds the ground.
  const { tints } = holds, selected = network.nodes.findIndex(({ villageId }) => villageId === selectedId)
  const reachable = reachableIds ? network.nodes.map(({ villageId }) => reachableIds.has(villageId)) : null
  for (let gy = 0; gy < gh; gy += 1) for (let gx = 0; gx < gw; gx += 1) {
    const at = gy * gw + gx, owner = owners[at]
    if (owner < 0) continue
    const w = gx > 0 ? owners[at - 1] : -1
    const e = gx + 1 < gw ? owners[at + 1] : -1
    const n = gy > 0 ? owners[at - gw] : -1
    const s = gy + 1 < gh ? owners[at + gw] : -1
    const other = w >= 0 && w !== owner ? w : e >= 0 && e !== owner ? e : n >= 0 && n !== owner ? n : s >= 0 && s !== owner ? s : -1
    const picked = owner === selected
    const isReachable = reachable ? reachable[owner] : true
    if (other >= 0) {
      const parted = holds.parted(owner, other)
      const eitherReachable = !reachable || reachable[owner] || reachable[other]
      if (!eitherReachable) {
        pixels[at] = mix(pixels[at], VORONOI_UNLINKED_RIM, 0.52)
      } else {
        pixels[at] = mix(pixels[at], parted ? VORONOI_BORDER : VORONOI_GOLD, parted ? 0.92 : 0.88)
      }
    } else if (w < 0 || e < 0 || n < 0 || s < 0) {
      if (!isReachable) {
        pixels[at] = mix(pixels[at], picked ? VORONOI_UNLINKED_RIM : VORONOI_UNLINKED, picked ? 0.72 : 0.45)
      } else {
        pixels[at] = mix(pixels[at], picked ? VORONOI_RIM : VORONOI_GOLD, picked ? 0.92 : 0.72)
      }
    } else if (!isReachable) {
      pixels[at] = mix(pixels[at], VORONOI_UNLINKED, (picked ? 0.2 : 0.1) + shares[at] ** 2 * 0.1)
    } else {
      pixels[at] = mix(pixels[at], tints[owner], (picked ? 0.2 : 0.14) + shares[at] ** 2 * (picked ? 0.24 : 0.18))
    }
  }
  ctx.putImageData(picture, 0, 0)
}
