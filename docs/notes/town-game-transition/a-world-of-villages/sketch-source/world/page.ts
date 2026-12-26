import { hash2, noise2 } from '@domain/noise'
import { findRoute } from '@domain/route'
import { RAMPS, mix, type Color, type Ramp } from '@art/palette'
import { hush, HUSHED } from '@art/thorns'
import { DEG, GH, GW, KINDS, KM, RAD, bendOf, landAt, lieOf, ragAt, turned, type Globe } from './earth'

/** Throwaway: one page of the map to walk on, 15 km to a tile. Pages overlap, and any point looks the same on each of them. */
export const T = 16, PW = 168, PH = 128, PXW = PW * T, PXH = PH * T
const BAND = 8, STRIDE = 40, MID = { lat: 14.55, lon: -87.8 }, clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))
export interface PageAt { key: string; row: number; col: number; lat: number; lon: number; /** Degrees of longitude in a tile. */ step: number; /** Which tile of the whole band its first one is. */ from: number }
export function pageAt(row: number, col: number): PageAt {
  const lat = MID.lat + row * BAND, step = KM / (DEG * Math.cos(lat * RAD)), middle = Math.round(MID.lon / step) + col * STRIDE
  return { key: `${row}:${col}`, row, col, lat, lon: middle * step, step, from: middle - PW / 2 }
}
export function pageNear(lat: number, lon: number): PageAt {
  const row = clamp(Math.round((lat - MID.lat) / BAND), -11, 7), { step } = pageAt(row, 0), base = Math.round(MID.lon / step)
  return pageAt(row, Math.round((turned(lon) / step - base) / STRIDE))
}
export const onPage = (p: PageAt, lat: number, lon: number) => ({ x: PW / 2 + turned(lon - p.lon) / p.step, y: PH / 2 - (lat - p.lat) * DEG / KM })
export const offPage = (p: PageAt, x: number, y: number) => ({ lat: p.lat - (y - PH / 2) * KM / DEG, lon: turned(p.lon + (x - PW / 2) * p.step) })

export const GROUND = { sea: 0, sand: 1, land: 2, trail: 3 } as const
export interface Page { at: PageAt; /** One of `GROUND` for each tile. */ ground: Uint8Array; /** What grows there, from `KINDS`. */ kind: Uint8Array; /** 0 to 100. */ high: Uint8Array; /** Half tiles: how far an edge is moved in or out here. */ rag: Float32Array; live: Uint32Array; pale: Uint32Array }

const blend = (a: Ramp, b: Ramp, t: number): Ramp => a.map((tone, i) => mix(tone, b[i], t)) as unknown as Ramp
const TURF: Record<typeof KINDS[number], Ramp> = {
  ice: RAMPS.snow, tundra: blend(RAMPS.alpine, RAMPS.limestone, .4), taiga: blend(RAMPS.alpine, RAMPS.pine, .35), temperate: RAMPS.meadow, steppe: blend(RAMPS.dry, RAMPS.meadow, .35),
  desert: RAMPS.sand, savanna: blend(RAMPS.dry, RAMPS.meadow, .16), jungle: blend(RAMPS.meadow, RAMPS.lush, .45), rock: blend(RAMPS.alpine, RAMPS.stone, .5), snowcap: RAMPS.snow,
}
const LAWN = KINDS.map(k => { const r = TURF[k]; return { broad: [mix(r[3], r[2], .34), mix(r[3], r[2], .12), r[3], mix(r[3], r[4], .3), mix(r[3], r[4], .58)], dark: mix(r[3], r[2], .72), stalk: mix(r[3], r[2], .5), tip: r[4], rim: r[2], tufts: k === 'desert' || k === 'ice' || k === 'snowcap' ? .09 : k === 'savanna' || k === 'steppe' ? .28 : .34 } })
const COLD = new Set(['ice', 'tundra', 'taiga', 'snowcap'].map(k => KINDS.indexOf(k as never)))
const A = 3, EW = PW + A * 2, EH = PH + A * 2

/** Noise that changes slowly is worked out every few pixels and read in between. */
function between(step: number, f: (x: number, y: number) => number): (x: number, y: number) => number {
  const w = Math.ceil(PXW / step) + 2, h = Math.ceil(PXH / step) + 2, v = new Float32Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) v[y * w + x] = f(x * step, y * step)
  return (x, y) => { const fx = x / step, fy = y / step, i = fx | 0, j = fy | 0, u = fx - i, t = fy - j, n = j * w + i; return (v[n] * (1 - u) + v[n + 1] * u) * (1 - t) + (v[n + w] * (1 - u) + v[n + w + 1] * u) * t }
}

/** `places` are where people live, in tiles: they stand on land, whatever the outline says, and trails run between them. */
export function* paintPage(at: PageAt, globe: Globe, places: readonly { x: number; y: number }[]): Generator<void, Page, void> {
  const tiles = places.map(p => ({ x: Math.floor(p.x), y: Math.floor(p.y) })), cell = (x: number, y: number) => (y + A) * EW + x + A
  const land = new Uint8Array(EW * EH), kind = new Uint8Array(EW * EH), high = new Float32Array(EW * EH), far = new Float32Array(EW * EH)
  for (let y = -A; y < PH + A; y++) { if (y % 12 === 0) yield; for (let x = -A; x < PW + A; x++) { const { lat, lon } = offPage(at, x + .5, y + .5), n = cell(x, y); if (Math.abs(lat) > 89) continue; land[n] = landAt(lat, lon) ? 1 : 0; const lie = lieOf(lat, lon); kind[n] = lie.kind; high[n] = lie.high } }
  for (const p of tiles) for (let y = p.y - 2; y <= p.y + 2; y++) for (let x = p.x - 2; x <= p.x + 2; x++) if (x >= -A && y >= -A && x < PW + A && y < PH + A && Math.hypot(x - p.x, y - p.y) < 1.5) land[cell(x, y)] = 1
  // How far out a stretch of water is; beyond the page the globe knows.
  for (let y = -A; y < PH + A; y++) for (let x = -A; x < PW + A; x++) { const { lat, lon } = offPage(at, x + .5, y + .5), n = cell(x, y); far[n] = land[n] ? 0 : Math.max(1, globe.offshore[clamp(Math.floor((90 - lat) / 180 * GH), 0, GH - 1) * GW + Math.floor((lon + 180) / 360 * GW) % GW] * 1.1) }
  for (const [from, to, by] of [[0, 1, 1], [1, 0, -1]] as const) for (let j = from ? EH - 1 : 0; to ? j < EH : j >= 0; j += by) for (let i = from ? EW - 1 : 0; to ? i < EW : i >= 0; i += by) { const n = j * EW + i; for (const [dx, dy, d] of [[by, 0, 1], [0, by, 1], [by, by, 1.4], [-by, by, 1.4]]) { const a = i - dx, b = j - dy; if (a >= 0 && b >= 0 && a < EW && b < EH) far[n] = Math.min(far[n], far[b * EW + a] + d) } }
  const ground = new Uint8Array(PW * PH), beach = new Uint8Array(EW * EH)
  for (let j = 1; j < EH - 1; j++) for (let i = 1; i < EW - 1; i++) { const n = j * EW + i; if (!land[n]) { beach[n] = 1; continue } for (let d = -1; d <= 1; d++) for (let e = -1; e <= 1; e++) if (!land[n + d * EW + e]) beach[n] = 1 }
  for (let y = 0; y < PH; y++) for (let x = 0; x < PW; x++) { const n = cell(x, y); ground[y * PW + x] = !land[n] ? GROUND.sea : beach[n] ? GROUND.sand : GROUND.land }
  yield

  // --- Trails: between neighbors, the easy way round -------------------------------------------------------------
  const ways: { x: number; y: number }[][] = [], trodden = new Uint8Array(PW * PH), on = (p: { x: number; y: number }) => p.x > 0 && p.y > 0 && p.x < PW - 1 && p.y < PH - 2
  for (let i = 0; i < tiles.length; i++) {
    if (i % 6 === 0) yield
    for (let j = i + 1; j < tiles.length; j++) {
      const a = tiles[i], b = tiles[j], r = Math.hypot(a.x - b.x, a.y - b.y) / 2; if (r > 10 || r < 1 || !on(a) || !on(b)) continue
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2; if (tiles.some((c, k) => k !== i && k !== j && Math.hypot(c.x - mx, c.y - my) < r * .96)) continue
      const way = findRoute(PW, PH, { x: a.x, y: a.y + 1 }, { x: b.x, y: b.y + 1 }, (x, y) => ground[y * PW + x] === GROUND.sea ? Infinity : trodden[y * PW + x] ? .5 : 1 + high[cell(x, y)] * 4 + noise2((x + at.from) / 3.4, (y + at.row * 500) / 3.4, 5) * 5 + (ground[y * PW + x] === GROUND.sand ? 1.5 : 0), true)
      if (!way || way.length > r * 4.2 + 4) continue; ways.push(way); for (const s of way) trodden[s.y * PW + s.x] = 1
    }
  }
  yield

  // --- The ground, pixel by pixel --------------------------------------------------------------------------------
  const live = new Uint32Array(PXW * PXH), afloat = new Uint8Array(PXW * PXH), ox = at.from * T, oy = at.row * 9000, { water, sand, dirt } = RAMPS, soft = (t: number) => t * t * (3 - 2 * t)
  const bendX = between(7, (x, y) => (noise2((x + ox) / 21, (y + oy) / 21, 75) - .5) * 19), bendY = between(7, (x, y) => (noise2((x + ox) / 21, (y + oy) / 21, 76) - .5) * 19), broad = between(6, (x, y) => noise2((x + ox) / 46, (y + oy) / 38, 60) * .57 + noise2((x + ox) / 23, (y + oy) / 19, 161) * .29 + noise2((x + ox) / 12, (y + oy) / 10, 262) * .14)
  const swell = between(8, (x, y) => noise2((x + ox) / 60, (y + oy) / 32, 72) - .5), run = new Uint8Array(PXW)
  const four = (a: number, b: number, c: number, d: number, u: number, v: number) => (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v
  const pebble = blend(RAMPS.stone, RAMPS.dirt, .35)
  for (let py = 0; py < PXH; py++) {
    if (py % 10 === 0) yield
    for (let px = 0; px < PXW; px++) {
      const wx = px + ox, wy = py + oy, fx = (px + bendX(px, py)) / T - .5 + A, fy = (py + bendY(px, py)) / T - .5 + A, i = clamp(Math.floor(fx), 0, EW - 2), j = clamp(Math.floor(fy), 0, EH - 2), n = j * EW + i, u = soft(clamp(fx - i, 0, 1)), v = soft(clamp(fy - j, 0, 1))
      const a = land[n], b = land[n + 1], c = land[n + EW], d = land[n + EW + 1]; let wet = a + b + c + d === 4 ? 0 : a + b + c + d === 0 ? 1 : 1 - four(a, b, c, d, u, v), waver = 0
      const near = wet > .1 && wet < .9 || beach[n] + beach[n + 1] + beach[n + EW] + beach[n + EW + 1] > 0
      if (near) { waver = noise2(wx / 5, wy / 5, 70) * .62 + noise2(wx / 2, wy / 2, 71) * .38 - .5; wet += waver * .3 }
      let tone: Color
      if (wet > .5) {
        afloat[py * PXW + px] = 1; const bank = run[px]; if (bank < 200) run[px]++
        const k = kind[n], cold = COLD.has(k)
        if (bank < 4 && py > 5) tone = cold ? pebble[bank < 2 ? 2 : 1] : sand[bank < 2 ? 2 : 1]
        else if (bank < 6 && py > 5) tone = water[1]
        else {
          const deep = four(far[n], far[n + 1], far[n + EW], far[n + EW + 1], u, v) + swell(px, py) * 2.6 + (((wx ^ wy) & 1) - .5) * .12
          tone = deep < 1.15 ? water[4] : deep < 2.9 ? water[3] : deep < 4.8 ? mix(water[3], water[2], .5) : deep < 11 ? water[2] : mix(water[2], water[1], .34)
          // A few crests, long and thin, thinner still far out.
          const roll = hash2(Math.floor((wx + (Math.floor(wy / 5) % 3) * 9) / 26), Math.floor(wy / 5), 73); if (roll > .86 && wy % 5 === 2) { const s = ((wx + (Math.floor(wy / 5) % 3) * 9) % 26 + 26) % 26, long = 4 + (roll - .86) * 60; if (s > 6 && s < 6 + long) tone = deep < 2.9 ? water[5] : deep < 4.8 ? water[4] : water[3] }
        }
      } else {
        run[px] = 0
        const slip = (hash2(wx, wy, 77) - .5) * .8, k = kind[clamp(Math.round(fy + slip), 0, EH - 1) * EW + clamp(Math.round(fx - slip), 0, EW - 1)], l = LAWN[k], m = broad(px, py) + (((wx ^ wy) & 1) - .5) * .014
        tone = l.broad[m < .38 ? 0 : m < .45 ? 1 : m < .56 ? 2 : m < .64 ? 3 : 4]
        const cx = Math.floor(wx / 7), cy = Math.floor(wy / 6), pick = hash2(cx, cy, 61)
        if (pick < l.tufts) { const tx = wx - cx * 7 - 1 - Math.floor(pick * 9), ty = wy - cy * 6; if (ty === 4 && tx >= 0 && tx <= 2) tone = l.dark; else if (ty === 3 && (tx === 0 || tx === 2)) tone = l.stalk; else if (ty === 2 && tx === 1 && pick < .12) tone = l.tip }
        if (near) {
          const shore = four(beach[n], beach[n + 1], beach[n + EW], beach[n + EW + 1], u, v) + waver * .42, cold = COLD.has(k), r = cold ? pebble : sand
          if (shore > (cold ? .82 : .5)) { const grit = hash2(wx, wy, 78); tone = wet > .36 ? r[2] : grit > .985 ? r[5] : grit < .02 ? r[2] : m > .56 ? mix(r[3], r[4], .7) : r[3] } else if (!cold && shore > .44) tone = l.rim
        }
      }
      live[py * PXW + px] = tone
    }
  }

  // --- Rivers and trails, drawn as lines on top ------------------------------------------------------------------
  const line = new Float32Array(PXW * PXH)
  const dab = (x: number, y: number, r: number) => { const x0 = Math.max(0, Math.floor(x - r)), x1 = Math.min(PXW - 1, Math.ceil(x + r)), y0 = Math.max(0, Math.floor(y - r * .86)), y1 = Math.min(PXH - 1, Math.ceil(y + r * .86)); for (let py = y0; py <= y1; py++) for (let px = x0; px <= x1; px++) { const v = r - Math.hypot(px - x, (py - y) / .86); if (v > line[py * PXW + px]) line[py * PXW + px] = v } }
  const bend = (c: number) => { const { lat, lon } = bendOf(c), p = onPage(at, lat, lon); return { x: p.x * T, y: p.y * T } }, top = offPage(at, -2, -2), end = offPage(at, PW + 2, PH + 2), span = Math.ceil((PW + 4) * at.step / 360 * GW), first = Math.floor((top.lon + 180) / 360 * GW)
  for (let y = Math.max(1, Math.floor((90 - top.lat) / 180 * GH)); y <= Math.min(GH - 2, Math.ceil((90 - end.lat) / 180 * GH)); y++) for (let i = 0; i <= span; i++) {
    const c = y * GW + (first + i) % GW, size = globe.river[c]; if (!size) continue; const here = bend(c), next = bend(globe.down[c]), to = { x: (here.x + next.x) / 2, y: (here.y + next.y) / 2 }, wide = 1.3 + size * .42
    const x = c % GW, l = x ? c - 1 : c + GW - 1, r = x < GW - 1 ? c + 1 : c + 1 - GW, up = [l, r, c - GW, c + GW, l - GW, r - GW, l + GW, r + GW].filter(k => globe.river[k] && globe.down[k] === c)
    const starts = up.length ? up.map(k => { const p = bend(k); return { x: (p.x + here.x) / 2, y: (p.y + here.y) / 2, w: 1.3 + globe.river[k] * .42 } }) : [{ ...here, w: .7 }]
    for (const s of starts) for (let t = 0; t <= 1; t += .045) dab((1 - t) ** 2 * s.x + 2 * t * (1 - t) * here.x + t * t * to.x, (1 - t) ** 2 * s.y + 2 * t * (1 - t) * here.y + t * t * to.y, s.w + (wide - s.w) * t + 1.2)
    if (!globe.ground[globe.down[c]]) for (let t = 0; t <= 1; t += .1) dab(to.x + (next.x - to.x) * t, to.y + (next.y - to.y) * t, wide + 1.2)
  }
  yield
  for (let i = 0; i < line.length; i++) { const v = line[i]; if (!v) continue; const x = i % PXW, y = (i / PXW) | 0; if (afloat[i]) continue; const k = kind[cell(x >> 4, y >> 4)]; live[i] = v < 1.1 ? LAWN[k].rim : v < 2 && line[i - PXW] < 1.2 ? water[1] : v > 3 ? water[3] : water[4] }
  yield
  const river = line.slice(); line.fill(0)
  for (const way of ways) {
    const pts = way.map((p, i) => i === 0 || i === way.length - 1 ? p : { x: (way[i - 1].x + p.x * 2 + way[i + 1].x) / 4, y: (way[i - 1].y + p.y * 2 + way[i + 1].y) / 4 })
    for (let i = 0; i + 1 < pts.length; i++) for (let t = 0; t < 1; t += .08) { const x = pts[i].x + (pts[i + 1].x - pts[i].x) * t + .5, y = pts[i].y + (pts[i + 1].y - pts[i].y) * t + .5; dab(x * T + (noise2((x + at.from) * .7, y * .7, 5) - .5) * 9, y * T + (noise2((x + at.from) * .7, y * .7, 6) - .5) * 9, 5.4) }
  }
  yield
  for (let i = 0; i < line.length; i++) { const v = line[i] / 5.4 + (line[i] ? (hash2(i % PXW, (i / PXW) | 0, 8) - .5) * .22 : 0); if (v < .16) continue; if (afloat[i]) continue; const x = i % PXW, y = (i / PXW) | 0, grit = hash2(x, y, 9); live[i] = river[i] > 1.1 ? RAMPS.wood[(y % 4) === 3 ? 1 : v < .4 ? 5 : 3] : v < .3 ? mix(live[i], dirt[2], .55) : grit > .95 ? dirt[5] : grit < .06 ? dirt[3] : v > .62 ? dirt[4] : mix(dirt[4], dirt[3], .5) }
  yield

  // --- The same without its life, for wherever the brambles are --------------------------------------------------
  const pale = new Uint32Array(PXW * PXH), KEYS = 4096, was = new Uint32Array(KEYS), now = new Uint32Array(KEYS)
  for (let i = 0; i < pale.length; i++) { const tone = live[i]; if (afloat[i]) { pale[i] = tone; continue } const h = (Math.imul(tone, 0x9e3779b1) >>> 20) & (KEYS - 1); if (was[h] !== tone) { was[h] = tone; now[h] = hush(tone, HUSHED) } pale[i] = now[h] }
  yield
  for (const way of ways) for (const s of way) if (ground[s.y * PW + s.x] !== GROUND.sea) ground[s.y * PW + s.x] = GROUND.trail
  const rag = new Float32Array((PW * 2 + 1) * (PH * 2 + 1)); for (let j = 0; j <= PH * 2; j++) { if (j % 40 === 0) yield; for (let i = 0; i <= PW * 2; i++) { const { lat, lon } = offPage(at, i / 2, j / 2); rag[j * (PW * 2 + 1) + i] = ragAt(clamp(lat, -89, 89), lon) } }
  const cut = <X extends Uint8Array | Float32Array>(source: X) => Uint8Array.from({ length: PW * PH }, (_, i) => source === high as never ? Math.round(source[cell(i % PW, (i / PW) | 0)] * 100) : source[cell(i % PW, (i / PW) | 0)])
  return { at, ground, kind: cut(kind), high: cut(high), rag, live, pale }
}
