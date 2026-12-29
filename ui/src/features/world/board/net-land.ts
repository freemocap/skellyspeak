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

export function makeBounds({ centerLon, centerLat, spanLon: rawSpanLon }: Framing): MapBounds {
  const spanLon = Math.max(MIN_SPAN_LON, Math.min(WORLD_SPAN_LON, rawSpanLon))
  // Keep equirectangular aspect visually true to the center latitude so circles aren't squished.
  const cosLat = Math.max(0.38, Math.cos(centerLat * RAD))
  const spanLat = Math.min(148, (spanLon * cosLat) / ASPECT)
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

/** Where a place stands on a map that is so wide. */
export function onMap(bounds: MapBounds, { lat, lon }: At, width: number): { x: number; y: number } {
  return { x: ((lon - bounds.lon0) / bounds.spanLon) * width, y: ((bounds.lat1 - lat) / bounds.spanLat) * (width / ASPECT) }
}

/** How far so many kilometers are there around a place, across and down. */
export function kmOnMap(bounds: MapBounds, lat: number, km: number, width: number): { across: number; down: number } {
  return { across: (km / (DEG * Math.max(0.25, Math.cos(lat * RAD))) / bounds.spanLon) * width, down: (km / DEG / bounds.spanLat) * (width / ASPECT) }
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

/** The ground, and who holds which part of it. */
export function paintLand(canvas: HTMLCanvasElement, globe: Globe | null, bounds: MapBounds, network: SkellyNetSnapshot, selectedId: string | null): void {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const picture = ctx.createImageData(GRID_W, GRID_H), pixels = new Uint32Array(picture.data.buffer)
  const holds = new Holds(network.nodes, network), owners = new Int16Array(GRID_W * GRID_H), shares = new Float32Array(GRID_W * GRID_H)
  for (let gy = 0; gy < GRID_H; gy += 1) {
    const lat = bounds.lat1 - ((gy + 0.5) / GRID_H) * bounds.spanLat, up = Math.sin(lat * RAD), out = Math.cos(lat * RAD)
    for (let gx = 0; gx < GRID_W; gx += 1) {
      const at = gy * GRID_W + gx, lon = bounds.lon0 + ((gx + 0.5) / GRID_W) * bounds.spanLon
      pixels[at] = groundAt(globe, lat, lon)
      owners[at] = holds.at(out * Math.cos(lon * RAD), up, out * Math.sin(lon * RAD))
      shares[at] = holds.share
    }
  }

  // Where two hubs meet there is a seam, a border where nobody translates, and a rim where nobody holds the ground.
  const { tints } = holds, selected = network.nodes.findIndex(({ villageId }) => villageId === selectedId)
  for (let gy = 0; gy < GRID_H; gy += 1) for (let gx = 0; gx < GRID_W; gx += 1) {
    const at = gy * GRID_W + gx, owner = owners[at]
    if (owner < 0) continue
    const around = [gx > 0 ? owners[at - 1] : -1, gx + 1 < GRID_W ? owners[at + 1] : -1, gy > 0 ? owners[at - GRID_W] : -1, gy + 1 < GRID_H ? owners[at + GRID_W] : -1]
    const other = around.find(one => one >= 0 && one !== owner), picked = owner === selected
    if (other !== undefined) {
      const parted = holds.parted(owner, other)
      pixels[at] = mix(pixels[at], parted ? VORONOI_BORDER : VORONOI_GOLD, parted ? 0.92 : 0.88)
    } else if (around.includes(-1)) pixels[at] = mix(pixels[at], picked ? VORONOI_RIM : VORONOI_GOLD, picked ? 0.92 : 0.72)
    else pixels[at] = mix(pixels[at], tints[owner], (picked ? 0.2 : 0.14) + shares[at] ** 2 * (picked ? 0.24 : 0.18))
  }
  ctx.putImageData(picture, 0, 0)
}
