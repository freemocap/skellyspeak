import { hash2, noise2 } from '../../../../domain/world/noise'
import { CLEAR, RAMPS, type Color, type Ramp } from '../palette'
import { at, outline, put, rect, shade, sprite, type Sprite } from '../pixels'
import type { Drawn } from './heap'

/** Walls, towers, domes and roofs, stone by stone. Whatever people have built to last is put together from these. */

export interface Site { art: Sprite; glow: Sprite; seed: number }
export const site = (wide: number, high: number, seed: number): Site => ({ art: sprite(wide, high), glow: sprite(wide, high), seed })
/** Done: with a line around it, and nothing glowing where nothing stands. */
export function finished({ art, glow }: Site, ax: number, ay: number): Drawn {
  outline(art, RAMPS.black[0], RAMPS.shingle[0])
  glow.data.forEach((tone, n) => { if (tone !== CLEAR && art.data[n] === CLEAR) glow.data[n] = CLEAR })
  return { art, glow, ax, ay }
}

/** The light on a stone: each a little different, dark in the joints. */
function stone(seed: number, x: number, y: number, long: number, tall: number): number {
  const row = Math.floor(y / tall), shift = row % 2 ? long >> 1 : 0, nth = Math.floor((x + shift) / long)
  return ((x + shift) % long + long) % long === long - 1 || (y % tall + tall) % tall === tall - 1 ? -0.2 : (hash2(nth, row, seed) - 0.5) * 0.24
}
export interface Laid { long?: number; tall?: number; light?: number; /** So much darker on its right than on its left. */ falls?: number }
/** A flat wall, `foot` being its lowest row. */
export function wall({ art, seed }: Site, left: number, foot: number, wide: number, high: number, ramp: Ramp, { long = 7, tall = 4, light = 0.66, falls = 0.2 }: Laid = {}): void {
  for (let up = 0; up < high; up += 1) for (let x = 0; x < wide; x += 1) put(art, left + x, foot - up, shade(ramp, light - x / wide * falls + stone(seed, left + x, up, long, tall) + (up > high - 2 ? 0.14 : 0) - (up < 3 ? 0.12 : 0)))
}
/** A round one. */
export function tower({ art, seed }: Site, cx: number, foot: number, half: number, high: number, ramp: Ramp, { long = 6, tall = 4, light = 0.72 }: Laid = {}): void {
  for (let up = 0; up < high; up += 1) for (let x = -half; x <= half; x += 1) {
    const across = x / (half + 0.5), round = 0.3 * Math.cos((across + 0.42) * 1.5) - 0.3 * Math.max(0, across) ** 1.4
    put(art, cx + x, foot - up + Math.round((1 - across * across) * 1.6) - 1, shade(ramp, light - 0.24 + round + stone(seed + cx, Math.round(Math.asin(across) * half * 1.3), up, long, tall) * 0.9))
  }
}
/** Teeth along the top of a wall, for whoever has to hide behind them. */
export function teeth({ art }: Site, left: number, top: number, wide: number, ramp: Ramp, size = 4, light = 0.7): void {
  rect(art, left - 1, top - 1, wide + 2, 2, shade(ramp, light - 0.34))
  for (let x = 0; x < wide; x += size * 2) for (let i = 0; i < Math.min(size, wide - x); i += 1) for (let j = 0; j < size; j += 1) put(art, left + x + i, top - 2 - j, shade(ramp, light - x / wide * 0.2 + (j === size - 1 ? 0.16 : 0) - (i === size - 1 ? 0.2 : 0)))
}
/** A pointed roof on a round tower, row by row of slates. */
export function cone({ art, seed }: Site, cx: number, foot: number, half: number, high: number, ramp: Ramp): void {
  for (let up = 0; up < high; up += 1) { const reach = half * (1 - up / high) ** 0.92; for (let x = -Math.round(reach); x <= reach; x += 1) put(art, cx + x, foot - up, shade(ramp, 0.74 - (x / half) * 0.34 - (up % 4 === 0 ? 0.24 : 0) + (hash2((x + 40) >> 1, up >> 2, seed) - 0.5) * 0.16)) }
  put(art, cx, foot - high, RAMPS.gold[4]); put(art, cx, foot - high - 1, RAMPS.gold[5])
}
/** A roof seen from the side, with its ridge along the wall. */
export function gable({ art, seed }: Site, left: number, foot: number, wide: number, high: number, ramp: Ramp, inset = 0.5): void {
  for (let up = 0; up < high; up += 1) { const cut = Math.round(up * inset); for (let x = cut; x < wide - cut; x += 1) put(art, left + x, foot - up, shade(ramp, 0.7 - x / wide * 0.22 - (up % 4 === 0 ? 0.3 : 0) + (hash2((x + (up >> 2) * 2) >> 2, up >> 2, seed) - 0.5) * 0.24 + (up === high - 1 ? 0.24 : 0))) }
}
export function dome({ art, seed }: Site, cx: number, foot: number, half: number, high: number, ramp: Ramp, pointed = 0, ribs = 0): void {
  for (let up = 0; up < high; up += 1) {
    const share = up / high, reach = half * Math.sqrt(Math.max(0, 1 - share * share)) * (1 - pointed * share * 0.5) + (pointed && share < 0.35 ? Math.sin(share / 0.35 * Math.PI) * half * 0.08 : 0)
    for (let x = -Math.round(reach); x <= reach; x += 1) {
      const across = x / Math.max(1, reach), lit = 0.62 - across * 0.34 + share * 0.2 + (noise2((cx + x) / 5, up / 4, seed) - 0.5) * 0.12, rib = ribs > 0 && Math.abs(((Math.asin(Math.max(-1, Math.min(1, across))) / Math.PI + 0.5) * ribs) % 1 - 0.5) > 0.4
      put(art, cx + x, foot - up, shade(ramp, lit + (Math.hypot(across + 0.42, share - 0.62) < 0.2 ? 0.2 : 0) - (rib ? 0.2 : 0)))
    }
  }
}
const GLASS: readonly Color[] = [RAMPS.gold[4], RAMPS.gold[5]]
/** An opening with a round or a pointed top: a window that is lit after dark, or a gate. */
export function opening({ art, glow }: Site, cx: number, foot: number, half: number, high: number, { pointed = false, frame = null, inside = RAMPS.black[1], lit = true }: { pointed?: boolean; frame?: Color | null; inside?: Color; lit?: boolean } = {}): void {
  for (let up = 0; up < high; up += 1) for (let x = -half; x <= half; x += 1) {
    const over = up - (high - half - 1 - (pointed ? half * 0.7 : 0)), reach = over <= 0 ? half : pointed ? half * (1 - over / (half * 1.7 + 1)) ** 0.75 : Math.sqrt(Math.max(0, half * half - over * over))
    if (Math.abs(x) > reach + 0.3) continue
    put(art, cx + x, foot - up, inside)
    if (lit) put(glow, cx + x, foot - up, GLASS[(x + up) % 2 ? 0 : 1])
  }
  if (frame !== null) for (let up = 0; up <= high; up += 1) for (let x = -half - 1; x <= half + 1; x += 1) if (at(art, cx + x, foot - up) !== inside && [[1, 0], [-1, 0], [0, 1]].some(([dx, dy]) => at(art, cx + x + dx, foot - up + dy) === inside && foot - up + dy <= foot)) put(art, cx + x, foot - up, frame)
}
/** What has grown over stone that nobody looks after. */
export function overgrown({ art, seed }: Site, ramp: Ramp, much = 0.36): void {
  const from = art.data.slice(), { width, height } = art
  for (let x = 0; x < width; x += 1) { let deep = -1; const hangs = Math.max(0, noise2(x / 6, 3, seed + 41) - (1 - much)) * 60; for (let y = 0; y < height; y += 1) {
    if (from[y * width + x] === CLEAR) { deep = -1; continue }
    deep += 1
    if (deep < hangs + (hash2(x, 1, seed) - 0.5) * 4 || noise2(x / 7, y / 6, seed + 43) > 1.06 - much * 0.7) put(art, x, y, shade(ramp, 0.62 - (x / width) * 0.2 + (noise2(x / 2, y / 2, seed + 44) - 0.5) * 0.6))
  } }
}
