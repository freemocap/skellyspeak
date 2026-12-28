import { DEG, KM, RAD } from './land'
import { isRiver, landIn, sizeOfRiver, type Outline } from './outlines'

/** The whole globe as one grid of 2,400 by 1,200 cells: what grows in each, how mountainous it is, how far out at
 * sea it lies, and which river runs through it. It is what the globe is drawn from, and what decides what a place is
 * like. Where exactly the coast runs, the outlines know (`outlines.ts`). */

export const GW = 2400
export const GH = 1200

export interface Globe {
  width: number
  height: number
  /** 0 is water, otherwise 1 + index into KINDS. */
  ground: Uint8Array
  /** From 0 to 255: how much the land goes up and down. */
  relief: Uint8Array
  /** How far away the nearest land is, in cells of the equator, up to 60. */
  offshore: Uint8Array
  /** The size of the largest river in it, from 1 to 9. */
  river: Uint8Array
}

/** All of the globe, one cell for each of its own. */
export const WHOLE = { west: -180, north: 90, across: 360 / GW, down: 180 / GH, width: GW, height: GH } as const
export const MOST_OFFSHORE = 60

export function cellAt(lat: number, lon: number): number {
  const row = Math.max(0, Math.min(GH - 1, Math.floor((90 - lat) / 180 * GH)))
  const col = (Math.floor((lon + 180) / 360 * GW) % GW + GW) % GW
  return row * GW + col
}

/** Which cells are land: at least half of them, and every island that would be in none otherwise. */
export function landCells(outlines: readonly Outline[], places: readonly { lat: number; lon: number }[] = []): Uint8Array {
  const land = Uint8Array.from(landIn(outlines, WHOLE), share => share >= 0.5 ? 1 : 0)
  for (const one of outlines) {
    if (one.kind !== 0 || one.east - one.west > 0.6 || one.north - one.south > 0.6) continue
    let there = false
    for (let row = Math.floor((90 - one.north) / WHOLE.down); row <= (90 - one.south) / WHOLE.down; row += 1) for (let column = Math.floor((one.west + 180) / WHOLE.across); column <= (one.east + 180) / WHOLE.across; column += 1) there ||= land[Math.min(GH - 1, row) * GW + (column + GW) % GW] === 1
    if (!there) land[cellAt((one.north + one.south) / 2, (one.east + one.west) / 2)] = 1
  }
  for (const { lat, lon } of places) land[cellAt(lat, lon)] = 1
  return land
}

/** How far away the nearest land is, as the crow flies, in cells of the equator. Every cell hears from those beside it which
 * land is nearest to them, and keeps the nearest of all. */
export function offshoreOf(land: Uint8Array): Uint8Array {
  const from = Int32Array.from(land, (is, n) => is ? n : -1), far = Float32Array.from(land, is => is ? 0 : Infinity)
  const narrow = Float64Array.from({ length: GH * 2 }, (_, half) => Math.cos((90 - (half + 1) / (GH * 2) * 180) * RAD))
  const hear = (n: number, x: number, y: number, other: number) => {
    const land = from[other]
    if (land < 0) return
    const down = Math.floor(land / GW) - y, off = Math.abs(land % GW - x), across = Math.min(off, GW - off) * narrow[2 * y + down]
    const away = Math.sqrt(across * across + down * down)
    if (away < far[n]) { far[n] = away; from[n] = land }
  }
  // Twice around, because the world has no edge.
  for (let pass = 0; pass < 2; pass += 1) for (const way of [1, -1]) for (let nth = 0; nth < GH; nth += 1) {
    const y = way > 0 ? nth : GH - 1 - nth, before = y - way
    if (before >= 0 && before < GH) for (let x = 0; x < GW; x += 1) for (const side of [-1, 0, 1]) hear(y * GW + x, x, y, before * GW + (x + side + GW) % GW)
    for (const side of [1, -1]) for (let step = 0; step < GW; step += 1) { const x = side > 0 ? step : GW - 1 - step; hear(y * GW + x, x, y, y * GW + (x - side + GW) % GW) }
  }
  return Uint8Array.from(far, v => Math.min(MOST_OFFSHORE, Math.round(v)))
}

/** The largest river in each cell. */
export function riverCells(outlines: readonly Outline[], land: Uint8Array): Uint8Array {
  const river = new Uint8Array(GW * GH)
  for (const one of outlines) {
    if (!isRiver(one)) continue
    const size = sizeOfRiver(one)
    for (let nth = 0; nth + 1 < one.lon.length; nth += 1) {
      const [x1, y1, x2, y2] = [one.lon[nth], one.lat[nth], one.lon[nth + 1], one.lat[nth + 1]]
      const steps = Math.max(1, Math.ceil(Math.hypot((x2 - x1) * Math.cos(y1 * RAD), y2 - y1) * DEG / (KM / 3)))
      for (let step = 0; step <= steps; step += 1) {
        const cell = cellAt(y1 + (y2 - y1) * step / steps, x1 + (x2 - x1) * step / steps)
        if (land[cell]) river[cell] = Math.max(river[cell], size)
      }
    }
  }
  return river
}

/** Packs the globe into 3 bytes per cell, to be kept as a picture of 2,400 by 1,200 pixels. */
export function packGlobe({ ground, river, relief, offshore }: Globe): Uint8Array {
  const n = GW * GH, out = new Uint8Array(n * 3)
  for (let i = 0; i < n; i += 1) {
    out[i * 3] = ground[i] | (river[i] << 4)
    out[i * 3 + 1] = ground[i] ? relief[i] >> 3 : 0
    out[i * 3 + 2] = i % GW ? (offshore[i] - offshore[i - 1]) & 255 : offshore[i]
  }
  return out
}

/** Unpacks from either packed RGB (3 bytes/cell) or canvas ImageData RGBA (4 bytes/cell). */
export function unpackGlobe(bytes: Uint8Array | Uint8ClampedArray): Globe {
  const n = GW * GH
  const stride = bytes.length === n * 4 ? 4 : bytes.length === n * 3 ? 3 : 0
  if (!stride) throw new Error(`Expected ${n * 3} (RGB) or ${n * 4} (RGBA) bytes, got ${bytes.length}.`)
  const [ground, river, relief, offshore] = [new Uint8Array(n), new Uint8Array(n), new Uint8Array(n), new Uint8Array(n)]
  let away = 0
  for (let i = 0; i < n; i += 1) {
    const o = i * stride
    ground[i] = bytes[o] & 15
    river[i] = bytes[o] >> 4
    relief[i] = bytes[o + 1] << 3 | bytes[o + 1] >> 2
    away = i % GW ? (away + bytes[o + 2]) & 255 : bytes[o + 2]
    offshore[i] = away
  }
  return { width: GW, height: GH, ground, relief, offshore, river }
}
