import { GH, GW, bendOf, type Globe } from '../../../domain/world/globe-grid'
import { DEG, KINDS, KM, RAD, landAt, lieOf, ragAt, turned, type At, type Kind } from '../../../domain/world/land'
import { hash2, noise2 } from '../../../domain/world/noise'
import { findRoute } from '../../../domain/world/route'
import { RAMPS, mix, type Color, type Ramp } from '../art/palette'
import { HUSHED, hush } from '../art/thorns'

/** One page of the overland map: 168 by 128 tiles of 16 pixels (15 km each).
 * Pages overlap along each latitude band, and any point looks identical on both. */

export const T = 16
export const PW = 168
export const PH = 128
export const PXW = PW * T
export const PXH = PH * T

const BAND = 8
const STRIDE = 40
const MID = { lat: 14.55, lon: -87.8 }
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))

export interface PageAt {
  key: string
  row: number
  col: number
  lat: number
  lon: number
  /** Degrees of longitude per tile in this latitude band. */
  step: number
  /** Tile column index of this page's left edge within its latitude band. */
  from: number
}

export function pageAt(row: number, col: number): PageAt {
  const lat = MID.lat + row * BAND
  const step = KM / (DEG * Math.cos(lat * RAD))
  const middle = Math.round(MID.lon / step) + col * STRIDE
  return { key: `${row}:${col}`, row, col, lat, lon: turned(middle * step), step, from: middle - PW / 2 }
}

export function pageNear(lat: number, lon: number): PageAt {
  const row = clamp(Math.round((lat - MID.lat) / BAND), -11, 7)
  const { step } = pageAt(row, 0)
  const base = Math.round(MID.lon / step)
  return pageAt(row, Math.round((turned(lon) / step - base) / STRIDE))
}

export function onPage(p: PageAt, lat: number, lon: number): { x: number; y: number } {
  return {
    x: PW / 2 + turned(lon - p.lon) / p.step,
    y: PH / 2 - (lat - p.lat) * DEG / KM,
  }
}

export function offPage(p: PageAt, x: number, y: number): At {
  return {
    lat: p.lat - (y - PH / 2) * KM / DEG,
    lon: turned(p.lon + (x - PW / 2) * p.step),
  }
}

export const GROUND = { sea: 0, sand: 1, land: 2, trail: 3 } as const

export interface Page {
  at: PageAt
  /** One of `GROUND` for each tile. */
  ground: Uint8Array
  /** Index into `KINDS` for each tile. */
  kind: Uint8Array
  /** Elevation 0..100 for each tile. */
  high: Uint8Array
  /** Half-tile grid of ragged edge offsets. */
  rag: Float32Array
  /** Full-colour pixels (PXW x PXH, packed RGBA). */
  live: Uint32Array
  /** Hushed pixels under brambles (PXW x PXH, packed RGBA). */
  pale: Uint32Array
}

const blend = (a: Ramp, b: Ramp, t: number): Ramp => a.map((tone, i) => mix(tone, b[i], t)) as unknown as Ramp

const TURF: Record<Kind, Ramp> = {
  ice: RAMPS.snow,
  tundra: blend(RAMPS.alpine, RAMPS.limestone, 0.4),
  taiga: blend(RAMPS.alpine, RAMPS.pine, 0.35),
  temperate: RAMPS.meadow,
  steppe: blend(RAMPS.dry, RAMPS.meadow, 0.35),
  desert: RAMPS.sand,
  savanna: blend(RAMPS.dry, RAMPS.meadow, 0.16),
  jungle: blend(RAMPS.meadow, RAMPS.lush, 0.45),
  rock: blend(RAMPS.alpine, RAMPS.stone, 0.5),
  snowcap: RAMPS.snow,
}

const LAWN = KINDS.map(k => {
  const r = TURF[k]
  return {
    broad: [mix(r[3], r[2], 0.34), mix(r[3], r[2], 0.12), r[3], mix(r[3], r[4], 0.3), mix(r[3], r[4], 0.58)],
    dark: mix(r[3], r[2], 0.72),
    stalk: mix(r[3], r[2], 0.5),
    tip: r[4],
    rim: r[2],
    tufts: k === 'desert' || k === 'ice' || k === 'snowcap' ? 0.09 : k === 'savanna' || k === 'steppe' ? 0.28 : 0.34,
  }
})

const COLD = new Set<number>(['ice', 'tundra', 'taiga', 'snowcap'].map(k => KINDS.indexOf(k as Kind)))
const A = 3
const EW = PW + A * 2
const EH = PH + A * 2

/** Samples slowly-varying noise on a world-aligned lattice so overlapping pages in
 * the same band evaluate identical values at every shared pixel. */
function between(
  step: number,
  ox: number,
  f: (wx: number, py: number) => number,
): (px: number, py: number) => number {
  const x0 = Math.floor(ox / step) * step
  const w = Math.ceil((ox + PXW - x0) / step) + 2
  const h = Math.ceil(PXH / step) + 2
  const v = new Float32Array(w * h)
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) v[y * w + x] = f(x0 + x * step, y * step)
  }
  return (px, py) => {
    const fx = (px + ox - x0) / step
    const fy = py / step
    const i = fx | 0
    const j = fy | 0
    const u = fx - i
    const t = fy - j
    const n = j * w + i
    return (v[n] * (1 - u) + v[n + 1] * u) * (1 - t) + (v[n + w] * (1 - u) + v[n + w + 1] * u) * t
  }
}

/** Paints one overland map page as a resumable generator so it can run either in a
 * Web Worker or in short slices on the main thread. `places` are in page tile coordinates. */
export function* paintPage(
  at: PageAt,
  globe: Globe,
  places: readonly { x: number; y: number }[],
): Generator<void, Page, void> {
  const tiles = places.map(p => ({ x: Math.floor(p.x), y: Math.floor(p.y) }))
  const cell = (x: number, y: number) => (y + A) * EW + x + A
  const land = new Uint8Array(EW * EH)
  const kind = new Uint8Array(EW * EH)
  const high = new Float32Array(EW * EH)
  const far = new Float32Array(EW * EH)

  for (let y = -A; y < PH + A; y += 1) {
    if (y % 12 === 0) yield
    for (let x = -A; x < PW + A; x += 1) {
      const { lat, lon } = offPage(at, x + 0.5, y + 0.5)
      const n = cell(x, y)
      if (Math.abs(lat) > 89) continue
      land[n] = landAt(lat, lon) ? 1 : 0
      const lie = lieOf(lat, lon)
      kind[n] = lie.kind
      high[n] = lie.high
    }
  }

  // Every place stands on land, whatever the coarse coastline outline says.
  for (const p of tiles) {
    for (let y = p.y - 2; y <= p.y + 2; y += 1) {
      for (let x = p.x - 2; x <= p.x + 2; x += 1) {
        if (x >= -A && y >= -A && x < PW + A && y < PH + A && Math.hypot(x - p.x, y - p.y) < 1.5) {
          land[cell(x, y)] = 1
        }
      }
    }
  }

  for (let y = -A; y < PH + A; y += 1) {
    for (let x = -A; x < PW + A; x += 1) {
      const { lat, lon } = offPage(at, x + 0.5, y + 0.5)
      const n = cell(x, y)
      const gr = clamp(Math.floor((90 - lat) / 180 * GH), 0, GH - 1)
      const gc = ((Math.floor((lon + 180) / 360 * GW) % GW) + GW) % GW
      far[n] = land[n] ? 0 : Math.max(1, globe.offshore[gr * GW + gc] * 1.1)
    }
  }

  for (const [from, to, by] of [[0, 1, 1], [1, 0, -1]] as const) {
    for (let j = from ? EH - 1 : 0; to ? j < EH : j >= 0; j += by) {
      for (let i = from ? EW - 1 : 0; to ? i < EW : i >= 0; i += by) {
        const n = j * EW + i
        for (const [dx, dy, d] of [[by, 0, 1], [0, by, 1], [by, by, 1.4], [-by, by, 1.4]]) {
          const a = i - dx
          const b = j - dy
          if (a >= 0 && b >= 0 && a < EW && b < EH) far[n] = Math.min(far[n], far[b * EW + a] + d)
        }
      }
    }
  }

  const ground = new Uint8Array(PW * PH)
  const beach = new Uint8Array(EW * EH)
  for (let j = 1; j < EH - 1; j += 1) {
    for (let i = 1; i < EW - 1; i += 1) {
      const n = j * EW + i
      if (!land[n]) {
        beach[n] = 1
        continue
      }
      for (let d = -1; d <= 1; d += 1) {
        for (let e = -1; e <= 1; e += 1) {
          if (!land[n + d * EW + e]) beach[n] = 1
        }
      }
    }
  }
  for (let y = 0; y < PH; y += 1) {
    for (let x = 0; x < PW; x += 1) {
      const n = cell(x, y)
      ground[y * PW + x] = !land[n] ? GROUND.sea : beach[n] ? GROUND.sand : GROUND.land
    }
  }
  yield

  // --- Trails between neighbouring places ---
  const ways: { x: number; y: number }[][] = []
  const trodden = new Uint8Array(PW * PH)
  const on = (p: { x: number; y: number }) => p.x > 0 && p.y > 0 && p.x < PW - 1 && p.y < PH - 2
  for (let i = 0; i < tiles.length; i += 1) {
    if (i % 6 === 0) yield
    for (let j = i + 1; j < tiles.length; j += 1) {
      const a = tiles[i]
      const b = tiles[j]
      const r = Math.hypot(a.x - b.x, a.y - b.y) / 2
      if (r > 10 || r < 1 || !on(a) || !on(b)) continue
      const mx = (a.x + b.x) / 2
      const my = (a.y + b.y) / 2
      if (tiles.some((c, k) => k !== i && k !== j && Math.hypot(c.x - mx, c.y - my) < r * 0.96)) continue
      const way = findRoute(
        PW,
        PH,
        { x: a.x, y: a.y + 1 },
        { x: b.x, y: b.y + 1 },
        (x, y) => ground[y * PW + x] === GROUND.sea
          ? Infinity
          : trodden[y * PW + x]
            ? 0.5
            : 1 + high[cell(x, y)] * 4
              + noise2((x + at.from) / 3.4, (y + at.row * 500) / 3.4, 5) * 5
              + (ground[y * PW + x] === GROUND.sand ? 1.5 : 0),
        true,
      )
      if (!way || way.length > r * 4.2 + 4) continue
      ways.push(way)
      for (const s of way) trodden[s.y * PW + s.x] = 1
    }
  }
  yield

  // --- Pixel-by-pixel ground and sea ---
  const live = new Uint32Array(PXW * PXH)
  const afloat = new Uint8Array(PXW * PXH)
  const ox = at.from * T
  const oy = at.row * 9000
  const { water, sand, dirt } = RAMPS
  const soft = (t: number) => t * t * (3 - 2 * t)
  const bendX = between(7, ox, (wx, py) => (noise2(wx / 21, (py + oy) / 21, 75) - 0.5) * 19)
  const bendY = between(7, ox, (wx, py) => (noise2(wx / 21, (py + oy) / 21, 76) - 0.5) * 19)
  const broad = between(
    6,
    ox,
    (wx, py) => noise2(wx / 46, (py + oy) / 38, 60) * 0.57
      + noise2(wx / 23, (py + oy) / 19, 161) * 0.29
      + noise2(wx / 12, (py + oy) / 10, 262) * 0.14,
  )
  const swell = between(8, ox, (wx, py) => noise2(wx / 60, (py + oy) / 32, 72) - 0.5)
  const run = new Uint8Array(PXW)
  const four = (a: number, b: number, c: number, d: number, u: number, v: number) =>
    (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v
  const pebble = blend(RAMPS.stone, RAMPS.dirt, 0.35)

  for (let py = 0; py < PXH; py += 1) {
    if (py % 10 === 0) yield
    for (let px = 0; px < PXW; px += 1) {
      const wx = px + ox
      const wy = py + oy
      const fx = (px + bendX(px, py)) / T - 0.5 + A
      const fy = (py + bendY(px, py)) / T - 0.5 + A
      const i = clamp(Math.floor(fx), 0, EW - 2)
      const j = clamp(Math.floor(fy), 0, EH - 2)
      const n = j * EW + i
      const u = soft(clamp(fx - i, 0, 1))
      const v = soft(clamp(fy - j, 0, 1))
      const a = land[n]
      const b = land[n + 1]
      const c = land[n + EW]
      const d = land[n + EW + 1]
      let wet = a + b + c + d === 4 ? 0 : a + b + c + d === 0 ? 1 : 1 - four(a, b, c, d, u, v)
      let waver = 0
      const near = (wet > 0.1 && wet < 0.9) || beach[n] + beach[n + 1] + beach[n + EW] + beach[n + EW + 1] > 0
      if (near) {
        waver = noise2(wx / 5, wy / 5, 70) * 0.62 + noise2(wx / 2, wy / 2, 71) * 0.38 - 0.5
        wet += waver * 0.3
      }
      let tone: Color
      if (wet > 0.5) {
        afloat[py * PXW + px] = 1
        const bank = run[px]
        if (bank < 200) run[px] += 1
        const k = kind[n]
        const cold = COLD.has(k)
        if (bank < 4 && py > 5) {
          tone = cold ? pebble[bank < 2 ? 2 : 1] : sand[bank < 2 ? 2 : 1]
        } else if (bank < 6 && py > 5) {
          tone = water[1]
        } else {
          const deep = four(far[n], far[n + 1], far[n + EW], far[n + EW + 1], u, v)
            + swell(px, py) * 2.6 + (((wx ^ wy) & 1) - 0.5) * 0.12
          tone = deep < 1.15 ? water[4] : deep < 2.9 ? water[3] : deep < 4.8 ? mix(water[3], water[2], 0.5) : deep < 11 ? water[2] : mix(water[2], water[1], 0.34)
          const roll = hash2(Math.floor((wx + (Math.floor(wy / 5) % 3) * 9) / 26), Math.floor(wy / 5), 73)
          if (roll > 0.86 && wy % 5 === 2) {
            const s = ((wx + (Math.floor(wy / 5) % 3) * 9) % 26 + 26) % 26
            const long = 4 + (roll - 0.86) * 60
            if (s > 6 && s < 6 + long) tone = deep < 2.9 ? water[5] : deep < 4.8 ? water[4] : water[3]
          }
        }
      } else {
        run[px] = 0
        const slip = (hash2(wx, wy, 77) - 0.5) * 0.8
        const k = kind[clamp(Math.round(fy + slip), 0, EH - 1) * EW + clamp(Math.round(fx - slip), 0, EW - 1)]
        const l = LAWN[k]
        const m = broad(px, py) + (((wx ^ wy) & 1) - 0.5) * 0.014
        tone = l.broad[m < 0.38 ? 0 : m < 0.45 ? 1 : m < 0.56 ? 2 : m < 0.64 ? 3 : 4]
        const cx = Math.floor(wx / 7)
        const cy = Math.floor(wy / 6)
        const pick = hash2(cx, cy, 61)
        if (pick < l.tufts) {
          const tx = wx - cx * 7 - 1 - Math.floor(pick * 9)
          const ty = wy - cy * 6
          if (ty === 4 && tx >= 0 && tx <= 2) tone = l.dark
          else if (ty === 3 && (tx === 0 || tx === 2)) tone = l.stalk
          else if (ty === 2 && tx === 1 && pick < 0.12) tone = l.tip
        }
        if (near) {
          const shore = four(beach[n], beach[n + 1], beach[n + EW], beach[n + EW + 1], u, v) + waver * 0.42
          const cold = COLD.has(k)
          const r = cold ? pebble : sand
          if (shore > (cold ? 0.82 : 0.5)) {
            const grit = hash2(wx, wy, 78)
            tone = wet > 0.36 ? r[2] : grit > 0.985 ? r[5] : grit < 0.02 ? r[2] : m > 0.56 ? mix(r[3], r[4], 0.7) : r[3]
          } else if (!cold && shore > 0.44) {
            tone = l.rim
          }
        }
      }
      live[py * PXW + px] = tone
    }
  }

  // --- Rivers and trails drawn on top ---
  const line = new Float32Array(PXW * PXH)
  const dab = (x: number, y: number, r: number) => {
    const x0 = Math.max(0, Math.floor(x - r))
    const x1 = Math.min(PXW - 1, Math.ceil(x + r))
    const y0 = Math.max(0, Math.floor(y - r * 0.86))
    const y1 = Math.min(PXH - 1, Math.ceil(y + r * 0.86))
    for (let py = y0; py <= y1; py += 1) {
      for (let px = x0; px <= x1; px += 1) {
        const val = r - Math.hypot(px - x, (py - y) / 0.86)
        if (val > line[py * PXW + px]) line[py * PXW + px] = val
      }
    }
  }

  const bend = (c: number) => {
    const { lat, lon } = bendOf(c)
    const p = onPage(at, lat, lon)
    return { x: p.x * T, y: p.y * T }
  }
  const top = offPage(at, -2, -2)
  const end = offPage(at, PW + 2, PH + 2)
  const span = Math.ceil((PW + 4) * at.step / 360 * GW)
  const first = ((Math.floor((top.lon + 180) / 360 * GW) % GW) + GW) % GW

  for (let y = Math.max(1, Math.floor((90 - top.lat) / 180 * GH)); y <= Math.min(GH - 2, Math.ceil((90 - end.lat) / 180 * GH)); y += 1) {
    for (let i = 0; i <= span; i += 1) {
      const c = y * GW + (first + i) % GW
      const size = globe.river[c]
      if (!size) continue
      const here = bend(c)
      const next = bend(globe.down[c])
      const to = { x: (here.x + next.x) / 2, y: (here.y + next.y) / 2 }
      const wide = 1.3 + size * 0.42
      const gx = c % GW
      const l = gx ? c - 1 : c + GW - 1
      const r = gx < GW - 1 ? c + 1 : c + 1 - GW
      const up = [l, r, c - GW, c + GW, l - GW, r - GW, l + GW, r + GW].filter(k => globe.river[k] && globe.down[k] === c)
      const starts = up.length
        ? up.map(k => {
          const p = bend(k)
          return { x: (p.x + here.x) / 2, y: (p.y + here.y) / 2, w: 1.3 + globe.river[k] * 0.42 }
        })
        : [{ ...here, w: 0.7 }]
      for (const s of starts) {
        for (let t = 0; t <= 1; t += 0.045) {
          dab(
            (1 - t) ** 2 * s.x + 2 * t * (1 - t) * here.x + t * t * to.x,
            (1 - t) ** 2 * s.y + 2 * t * (1 - t) * here.y + t * t * to.y,
            s.w + (wide - s.w) * t + 1.2,
          )
        }
      }
      if (!globe.ground[globe.down[c]]) {
        for (let t = 0; t <= 1; t += 0.1) {
          dab(to.x + (next.x - to.x) * t, to.y + (next.y - to.y) * t, wide + 1.2)
        }
      }
    }
  }
  yield

  for (let i = 0; i < line.length; i += 1) {
    const val = line[i]
    if (!val || afloat[i]) continue
    const x = i % PXW
    const y = (i / PXW) | 0
    const k = kind[cell(x >> 4, y >> 4)]
    live[i] = val < 1.1 ? LAWN[k].rim : val < 2 && (i >= PXW ? line[i - PXW] < 1.2 : true) ? water[1] : val > 3 ? water[3] : water[4]
  }
  yield

  const river = line.slice()
  line.fill(0)
  for (const way of ways) {
    const pts = way.map((p, idx) =>
      idx === 0 || idx === way.length - 1
        ? p
        : { x: (way[idx - 1].x + p.x * 2 + way[idx + 1].x) / 4, y: (way[idx - 1].y + p.y * 2 + way[idx + 1].y) / 4 },
    )
    for (let i = 0; i + 1 < pts.length; i += 1) {
      for (let t = 0; t < 1; t += 0.08) {
        const x = pts[i].x + (pts[i + 1].x - pts[i].x) * t + 0.5
        const y = pts[i].y + (pts[i + 1].y - pts[i].y) * t + 0.5
        dab(
          x * T + (noise2((x + at.from) * 0.7, y * 0.7, 5) - 0.5) * 9,
          y * T + (noise2((x + at.from) * 0.7, y * 0.7, 6) - 0.5) * 9,
          5.4,
        )
      }
    }
  }
  yield

  for (let i = 0; i < line.length; i += 1) {
    const x = i % PXW
    const y = (i / PXW) | 0
    const wx = x + ox
    const val = line[i] / 5.4 + (line[i] ? (hash2(wx, y, 8) - 0.5) * 0.22 : 0)
    if (val < 0.16 || afloat[i]) continue
    const grit = hash2(wx, y, 9)
    live[i] = river[i] > 1.1
      ? RAMPS.wood[(y % 4) === 3 ? 1 : val < 0.4 ? 5 : 3]
      : val < 0.3
        ? mix(live[i], dirt[2], 0.55)
        : grit > 0.95
          ? dirt[5]
          : grit < 0.06
            ? dirt[3]
            : val > 0.62
              ? dirt[4]
              : mix(dirt[4], dirt[3], 0.5)
  }
  yield

  // --- Hushed version for bramble-covered ground ---
  const pale = new Uint32Array(PXW * PXH)
  const KEYS = 4096
  const was = new Uint32Array(KEYS)
  const now = new Uint32Array(KEYS)
  for (let i = 0; i < pale.length; i += 1) {
    const tone = live[i]
    if (afloat[i]) {
      pale[i] = tone
      continue
    }
    const h = (Math.imul(tone, 0x9e3779b1) >>> 20) & (KEYS - 1)
    if (was[h] !== tone) {
      was[h] = tone
      now[h] = hush(tone, HUSHED)
    }
    pale[i] = now[h]
  }
  yield

  for (const way of ways) {
    for (const s of way) {
      if (ground[s.y * PW + s.x] !== GROUND.sea) ground[s.y * PW + s.x] = GROUND.trail
    }
  }

  const rag = new Float32Array((PW * 2 + 1) * (PH * 2 + 1))
  for (let j = 0; j <= PH * 2; j += 1) {
    if (j % 40 === 0) yield
    for (let i = 0; i <= PW * 2; i += 1) {
      const { lat, lon } = offPage(at, i / 2, j / 2)
      rag[j * (PW * 2 + 1) + i] = ragAt(clamp(lat, -89, 89), lon)
    }
  }

  const cutKind = Uint8Array.from({ length: PW * PH }, (_, i) => kind[cell(i % PW, (i / PW) | 0)])
  const cutHigh = Uint8Array.from({ length: PW * PH }, (_, i) => Math.round(high[cell(i % PW, (i / PW) | 0)] * 100))

  return { at, ground, kind: cutKind, high: cutHigh, rag, live, pale }
}
