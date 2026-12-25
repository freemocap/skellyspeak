import { RAD, landAt, lieOf, type At } from './land'
import { noise2 } from './noise'

/** The whole globe as one 2,400 x 1,200 grid: ground, relief, offshore distance and rivers. */

export const GW = 2400
export const GH = 1200

export interface Globe {
  width: number
  height: number
  /** 0 is water, otherwise 1 + index into KINDS. */
  ground: Uint8Array
  relief: Uint8Array
  offshore: Uint8Array
  /** River size 0..9, and downstream cell index (-1 when none). */
  river: Uint8Array
  down: Int32Array
}

/** Rain falling on each kind of land, so rivers are large where they rise, not where they pass. */
const RAIN = [0, 0.5, 0.7, 1, 0.3, 0.05, 0.5, 1.5, 0.8, 0.9]

export function cellAt(lat: number, lon: number): number {
  const row = Math.max(0, Math.min(GH - 1, Math.floor((90 - lat) / 180 * GH)))
  const col = (Math.floor((lon + 180) / 360 * GW) % GW + GW) % GW
  return row * GW + col
}

function neighborsOf(i: number): [number, number, number, number, number, number, number, number] {
  const x = i % GW
  const l = x ? i - 1 : i + GW - 1
  const r = x < GW - 1 ? i + 1 : i + 1 - GW
  return [l, r, i - GW, i + GW, l - GW, r - GW, l + GW, r + GW]
}

function shores(ground: Uint8Array): Uint8Array {
  const far = new Float32Array(GW * GH)
  for (let i = 0; i < far.length; i += 1) far[i] = ground[i] ? 0 : 255
  for (let pass = 0; pass < 2; pass += 1) {
    for (let y = 0; y < GH; y += 1) {
      for (let x = 0; x < GW; x += 1) {
        const i = y * GW + x
        const l = x ? i - 1 : i + GW - 1
        let v = Math.min(far[i], far[l] + 1)
        if (y) {
          const r = x < GW - 1 ? i + 1 : i + 1 - GW
          v = Math.min(v, far[i - GW] + 1, far[l - GW] + 1.4, far[r - GW] + 1.4)
        }
        far[i] = v
      }
    }
    for (let y = GH - 1; y >= 0; y -= 1) {
      for (let x = GW - 1; x >= 0; x -= 1) {
        const i = y * GW + x
        const r = x < GW - 1 ? i + 1 : i + 1 - GW
        let v = Math.min(far[i], far[r] + 1)
        if (y < GH - 1) {
          const l = x ? i - 1 : i + GW - 1
          v = Math.min(v, far[i + GW] + 1, far[r + GW] + 1.4, far[l + GW] + 1.4)
        }
        far[i] = v
      }
    }
  }
  return Uint8Array.from(far, v => Math.min(255, Math.round(v)))
}

/** Rivers grow inland from every shore, easiest ground first, and rain accumulates back down.
 * Every river reaches the sea, takes tributaries in, and never forms a cycle. */
function rivers(ground: Uint8Array, relief: Uint8Array): { river: Uint8Array; down: Int32Array } {
  const size = GW * GH
  const down = new Int32Array(size).fill(-1)
  const cost = new Int32Array(size).fill(2 ** 30)
  const order = new Int32Array(size)
  const SPAN = 256
  const wheel: number[][] = Array.from({ length: SPAN }, () => [])
  let made = 0
  let waiting = 0

  const steep = (i: number, slant: boolean) => {
    const x = i % GW
    const y = Math.floor(i / GW)
    const valley = Math.min(
      1,
      Math.abs(noise2(x / 5.2, y / 5.2, 31) - 0.5) * 5.2
        + Math.abs(noise2(x / 2.3, y / 2.3, 32) - 0.5) * 1.5,
    )
    return Math.round((7 + valley * 74 + relief[i] * 0.38) * (slant ? 1.38 : 1))
  }

  for (let i = GW * 40; i < size - GW * 60; i += 1) {
    if (!ground[i]) continue
    const around = neighborsOf(i)
    const sea = around.slice(0, 4).find(n => !ground[n])
    if (sea !== undefined) {
      cost[i] = steep(i, false)
      down[i] = sea
      wheel[cost[i] % SPAN].push(i)
      waiting += 1
    }
  }

  for (let at = 0; waiting > 0; at += 1) {
    const bucket = wheel[at % SPAN]
    for (let n = 0; n < bucket.length; n += 1) {
      const i = bucket[n]
      waiting -= 1
      if (cost[i] !== at) continue
      order[made++] = i
      const next = neighborsOf(i)
      for (let k = 0; k < 8; k += 1) {
        const j = next[k]
        if (j < 0 || j >= size || !ground[j]) continue
        const c = at + steep(j, k > 3)
        if (c < cost[j]) {
          cost[j] = c
          down[j] = i
          wheel[c % SPAN].push(j)
          waiting += 1
        }
      }
    }
    bucket.length = 0
  }

  const flow = new Float32Array(size)
  const river = new Uint8Array(size)
  for (let n = made - 1; n >= 0; n -= 1) {
    const i = order[n]
    const lat = 90 - (Math.floor(i / GW) + 0.5) / GH * 180
    flow[i] += RAIN[ground[i] - 1] * Math.cos(lat * RAD)
    if (ground[down[i]]) flow[down[i]] += flow[i]
    if (flow[i] > 26) river[i] = Math.min(9, 1 + Math.floor(Math.log2(flow[i] / 26) * 1.15))
  }
  return { river, down }
}

export function surveyGlobe(dry: readonly At[] = []): Globe {
  const ground = new Uint8Array(GW * GH)
  const relief = new Uint8Array(GW * GH)
  for (let y = 0; y < GH; y += 1) {
    const lat = 90 - (y + 0.5) / GH * 180
    for (let x = 0; x < GW; x += 1) {
      const lon = (x + 0.5) / GW * 360 - 180
      if (landAt(lat, lon)) ground[y * GW + x] = 1
    }
  }
  for (const at of dry) ground[cellAt(at.lat, at.lon)] = 1
  for (let y = 0; y < GH; y += 1) {
    const lat = 90 - (y + 0.5) / GH * 180
    for (let x = 0; x < GW; x += 1) {
      const i = y * GW + x
      if (!ground[i]) continue
      const lie = lieOf(lat, (x + 0.5) / GW * 360 - 180)
      ground[i] = lie.kind + 1
      relief[i] = Math.round((lie.high > 0.2 ? 0.3 + lie.high * 0.7 : 0.1 + noise2(x / 14, y / 14, 9) * 0.2) * 255)
    }
  }
  return { width: GW, height: GH, ground, relief, offshore: shores(ground), ...rivers(ground, relief) }
}

/** Packs the globe into 3 bytes per cell (R, G, B planes) suitable for a 2400x1200 RGB PNG. */
export function packGlobe(g: Globe): Uint8Array {
  const n = GW * GH
  const out = new Uint8Array(n * 3)
  for (let i = 0; i < n; i += 1) {
    const o = i * 3
    out[o] = g.ground[i] | (g.river[i] << 4)
    out[o + 1] = g.ground[i]
      ? ((g.relief[i] >> 5) << 3) | (g.river[i] ? Math.max(0, neighborsOf(i).indexOf(g.down[i])) : 0)
      : 0
    out[o + 2] = i % GW
      ? (Math.min(60, g.offshore[i]) - Math.min(60, g.offshore[i - 1])) & 255
      : Math.min(60, g.offshore[i])
  }
  return out
}

/** Unpacks from either packed RGB (3 bytes/cell) or canvas ImageData RGBA (4 bytes/cell). */
export function unpackGlobe(bytes: Uint8Array | Uint8ClampedArray): Globe {
  const n = GW * GH
  const stride = bytes.length === n * 4 ? 4 : bytes.length === n * 3 ? 3 : 0
  if (!stride) throw new Error(`Expected ${n * 3} (RGB) or ${n * 4} (RGBA) bytes, got ${bytes.length}.`)
  const ground = new Uint8Array(n)
  const river = new Uint8Array(n)
  const relief = new Uint8Array(n)
  const offshore = new Uint8Array(n)
  const down = new Int32Array(n).fill(-1)
  let away = 0
  for (let i = 0; i < n; i += 1) {
    const o = i * stride
    const p0 = bytes[o]
    const p1 = bytes[o + 1]
    const p2 = bytes[o + 2]
    ground[i] = p0 & 15
    river[i] = p0 >> 4
    relief[i] = (p1 >> 3) * 32 + 16
    away = i % GW ? (away + p2) & 255 : p2
    offshore[i] = away
    if (river[i]) down[i] = neighborsOf(i)[p1 & 7]
  }
  return { width: GW, height: GH, ground, relief, offshore, river, down }
}

/** Where a river bends inside its cell so it does not run along grid axes. */
export function bendOf(cell: number): At {
  const x = cell % GW
  const y = Math.floor(cell / GW)
  const h = Math.imul(cell ^ 0x5bd1e995, 0x27d4eb2d)
  return {
    lat: 90 - (y + 0.5 + (((h >>> 8) & 255) / 255 - 0.5) * 0.72) / GH * 180,
    lon: (x + 0.5 + (((h >>> 16) & 255) / 255 - 0.5) * 0.72) / GW * 360 - 180,
  }
}

export const parts = {
  shores,
  rivers,
}
