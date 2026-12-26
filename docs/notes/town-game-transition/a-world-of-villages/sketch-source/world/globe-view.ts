import { hash2 } from '@domain/noise'
import { GLOBE, RAMPS, color, mix, type Color } from '@art/palette'
import { brewWeather, paintSpace } from '@globe/planet'
import { hush } from '@art/thorns'
import { DEG, GH, GW, KINDS, KM, RAD, ragAt, turned, type At, type Globe } from './earth'
import { LINE, Stage } from './scene'

/** Throwaway: the globe at any size, from all of it down to where the map takes over. Same shores, same rings, same light. */
export interface GlobeDisc extends At { r: number; power: number; flare: number }
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(v => (v + .5) / 16 - .5), NIGHT = color('141a4a')
// Tones: six depths of sea, three for each kind of land, five of brambles.
const LAND = 6, BRAMBLE = LAND + KINDS.length * 3
const TONES: Color[] = [...GLOBE.ocean, ...KINDS.flatMap(k => GLOBE.land[k].map(t => color(t))), RAMPS.bramble[0], RAMPS.bramble[1], RAMPS.bramble[2], RAMPS.bramble[3], mix(RAMPS.bramble[1], RAMPS.leaf[1], .5)]
const STEPS = [.62, .4, .2, 0, -1].map(k => Uint32Array.from(TONES, t => k > 0 ? mix(t, NIGHT, k) : k < 0 ? mix(t, color('fff6d8'), .1) : t)), CLOUD = [.55, .34, .16, 0, 0].map(k => Uint32Array.from([GLOBE.cloud[0], GLOBE.cloud[1], GLOBE.cloud[2]], t => mix(t, NIGHT, k)))
/** Land the brambles have, seen from close by: a tuft here and there, and the hushed ground between them. */
const PALE = KINDS.map(k => GLOBE.land[k].map(t => hush(color(t), .72))), JIG = Float32Array.from({ length: 64 * 64 * 3 }, (_, i) => hash2(i % 3 + 5, Math.floor(i / 3), 91)), TUFT = [RAMPS.bramble[0], RAMPS.bramble[1], RAMPS.bramble[2], RAMPS.bramble[3], mix(RAMPS.bramble[1], RAMPS.leaf[2], .45)]
const LIGHT = { x: -.36, y: .42, z: .833 }
/** A mat of stems that wind over and under each other, as a pattern that repeats without a seam. */
const MAT = (() => {
  const round = (x: number, y: number, step: number, s: number) => { const n = 256 / step, i = Math.floor(x / step), j = Math.floor(y / step), ease = (t: number) => t * t * (3 - 2 * t), u = ease(x / step - i), v = ease(y / step - j), at = (a: number, b: number) => hash2(a % n, b % n, s); return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v }
  return Uint8Array.from({ length: 256 * 256 }, (_, i) => { const x = i & 255, y = i >> 8, a = Math.abs(round(x, y, 4, 8) * .7 + round(x, y, 8, 9) * .3 - .5), b = Math.abs(round(x, y, 4, 18) * .7 + round(x, y, 8, 19) * .3 - .5); return a < .045 ? 3 : b < .05 ? 2 : a < .09 ? 1 : hash2(x, y, 5) > .965 ? 4 : a > .2 || b > .24 ? 0 : 1 })
})()

export class GlobeView {
  readonly stage = new Stage(); private readonly S = new Float32Array(GW * GH).fill(-99); private readonly rag = new Float32Array(GW * GH).fill(NaN); private readonly owner = new Uint8Array(GW * GH); private touched: number[] = []; private discs: GlobeDisc[] = []
  private readonly weather = brewWeather(4); private space: { w: number; h: number; data: Uint32Array } | null = null
  /** Where one language is spoken, 0 to 255, to light it up. */
  tongue: Uint8Array | null = null
  constructor(private readonly globe: Globe) {}

  lay(discs: GlobeDisc[]): void {
    const { S, rag, owner } = this; for (const n of this.touched) S[n] = -99; this.touched = []; this.discs = discs
    discs.forEach((d, index) => {
      if (d.r <= 0) return; const reach = d.r + 7, up = reach * KM / DEG, y0 = Math.max(0, Math.floor((90 - d.lat - up) / 180 * GH)), y1 = Math.min(GH - 1, Math.ceil((90 - d.lat + up) / 180 * GH))
      for (let y = y0; y <= y1; y++) {
        const lat = 90 - (y + .5) / GH * 180, k = Math.cos(lat * RAD) * DEG / KM, dy = (lat - d.lat) * DEG / KM, half = Math.min(GW / 2 - 1, Math.ceil(reach / k / 360 * GW)), mid = Math.floor((d.lon + 180) / 360 * GW)
        for (let e = -half; e <= half; e++) { const x = ((mid + e) % GW + GW) % GW, n = y * GW + x, lon = (x + .5) / GW * 360 - 180, v = d.r - Math.hypot(turned(lon - d.lon) * k, dy); if (v < -7 || v <= S[n]) continue; if (S[n] === -99) this.touched.push(n); S[n] = v; owner[n] = index }
      }
    })
    for (const n of this.touched) { if (Number.isNaN(rag[n])) rag[n] = ragAt(90 - (Math.floor(n / GW) + .5) / GH * 180, (n % GW + .5) / GW * 360 - 180); S[n] += rag[n] }
  }

  /** \`radius\` in pixels of the art. */
  paint(eye: At, radius: number, vw: number, vh: number, cx: number, cy: number, clock: number, clouds: number): void {
    const { stage, S, owner, globe, weather, discs, tongue } = this; stage.fit(vw, vh)
    const { out } = stage, stride = stage.w, sin = Math.sin(eye.lat * RAD), cos = Math.cos(eye.lat * RAD), home = (eye.lon + 180) / 360, rim = radius + Math.max(3, radius * .05), full = radius * radius > (cx + 1) ** 2 + (cy + 1) ** 2, sharp = radius * Math.PI * 2 / GW, weave = Math.max(1, 2 ** Math.round(Math.log2(sharp / 1.2)))
    if (!full && (!this.space || this.space.w !== vw || this.space.h !== vh)) this.space = { w: vw, h: vh, data: paintSpace(vw, vh, 9).data }
    const sky = this.space?.data, { ground, relief, offshore } = globe, powers = discs.map(d => .1 + .9 * d.power ** .8)
    for (let py = 0; py < vh; py++) {
      const y = (cy - py - .5) / radius, o = py * stride, dots = (py & 3) * 4
      for (let px = 0; px < vw; px++) {
        const x = (px + .5 - cx) / radius, flat = x * x + y * y, dither = BAYER[dots + (px & 3)]
        if (flat >= 1) {
          const away = (Math.sqrt(flat) - 1) * radius, strength = ((x * LIGHT.x + y * LIGHT.y) * .8 + .5) * (1 - away / (rim - radius)) + dither * .4
          out[o + px] = away < rim - radius && strength > .12 ? strength > .66 ? GLOBE.air[1] : strength > .44 ? GLOBE.air[2] : strength > .26 ? GLOBE.air[3] : GLOBE.air[4] : sky ? sky[py * vw + px] : GLOBE.space; continue
        }
        const z = Math.sqrt(1 - flat), up = y * cos + z * sin, front = z * cos - y * sin, turn = Math.atan2(x, front) / (Math.PI * 2) + home, column = (turn - Math.floor(turn)) * GW, row = Math.min(GH - 1.001, (.5 - Math.asin(up > 1 ? 1 : up < -1 ? -1 : up) / Math.PI) * GH)
        const n = (row | 0) * GW + (column | 0) % GW, day = x * LIGHT.x + y * LIGHT.y + z * LIGHT.z + dither * .09, step = day > .955 ? 4 : day > .6 ? 3 : day > .4 ? 2 : day > .16 ? 1 : 0
        let g = ground[n], cell = n
        if (sharp > 1.6) {
          // Close up a shore runs between the cells, not along them.
          const fc = column - .5, fr = row - .5, i = Math.floor(fc), j = Math.max(0, Math.min(GH - 2, Math.floor(fr))), u = fc - i, v = fr - j, a = j * GW + (i + GW) % GW, b = j * GW + (i + 1) % GW, A = ground[a], B = ground[b], C = ground[a + GW], D = ground[b + GW]
          if (!A !== !B || !B !== !C || !C !== !D) { const land = ((A ? 1 - u : 0) + (B ? u : 0)) * (1 - v) + ((C ? 1 - u : 0) + (D ? u : 0)) * v; if (land > .5) { if (!g) { const best = [[A, (1 - u) * (1 - v), a], [B, u * (1 - v), b], [C, (1 - u) * v, a + GW], [D, u * v, b + GW]].filter(k => k[0]).sort((p, q) => q[1] - p[1])[0]; g = best[0]; cell = best[2] } } else g = 0 }
        }
        let tone: Color, s = S[n]
        if (s > -7) { const fc = column - .5, fr = row - .5, i = Math.floor(fc), j = Math.max(0, Math.min(GH - 2, Math.floor(fr))), u = fc - i, v = fr - j, a = j * GW + (i + GW) % GW, b = j * GW + (i + 1) % GW; s = (S[a] * (1 - u) + S[b] * u) * (1 - v) + (S[a + GW] * (1 - u) + S[b + GW] * u) * v }
        const d = s - LINE
        if (!g) { const away = offshore[n] * 1.1 + dither * 2; tone = STEPS[step][away < 2.2 ? 0 : away < 5 ? 1 : away < 10 ? 2 : away < 20 ? 3 : away < 38 ? 4 : 5] }
        else if (d > 0) { if (sharp > 1.2) { const m = (Math.min(GH - 1, Math.max(0, row + (hash2(px, py, 11) - .5) * 1.1)) | 0) * GW + ((column + (hash2(px, py, 12) - .5) * 1.1 + GW) | 0) % GW; if (ground[m]) { cell = m; g = ground[m] } } const high = relief[cell]; tone = STEPS[step][LAND + (g - 1) * 3 + (high > 150 ? 2 : high > 70 || (high & 32) ? 1 : 0)] }
        else if (sharp > 3.2) {
          const tx = column * 1.02, ty = row * 1.24, i0 = Math.floor(tx - .5), j0 = Math.floor(ty - .5); let best = 9, side = 0, lift = 0
          for (let j = j0; j <= j0 + 1; j++) for (let i = i0; i <= i0 + 1; i++) { const h = ((j & 63) * 64 + (i & 63)) * 3; if (JIG[h + 2] < .2) continue; const dx = tx - i - .5 - (JIG[h] - .5) * .5, dy = ty - j - .5 - (JIG[h + 1] - .5) * .4, away = (dx * dx + dy * dy * 1.15) / (.24 + JIG[h + 2] * .2); if (away < best) { best = away; side = dx + dy; lift = dy } }
          const speck = hash2(Math.floor(column * weave), Math.floor(row * weave), 7); tone = best < 1 ? TUFT[lift > .3 ? 0 : speck > .9 ? 4 : speck > .55 && side < .1 ? 3 : speck > .3 ? 2 : 1] : PALE[g - 1][relief[cell] > 150 ? 2 : (relief[cell] & 32) ? 1 : 0]
          if (best >= 1 && best < 1.5 && lift > 0) tone = mix(tone, NIGHT, .3)
        } else tone = STEPS[step][BRAMBLE + MAT[((row * weave) & 255) << 8 | ((column * weave) & 255)]]
        if (tongue && g && d < -1) { const much = tongue[n] / 255; if (much > .05 && dither + .5 < .14 + much * .7) tone = mix(tone, hash2(px, py, 3) > .82 ? 0xffd8f6ff : 0xff4ab6ff, .8) }
        if (d < 3 && d > -2.4) {
          // The light, at least a pixel wide however far off it is.
          const w = Math.max(.55, 1.05 / (radius * KM / 6371)), power = powers[owner[n]] ?? 1, flare = discs[owner[n]]?.flare ?? 0, near = Math.abs(d); let l = (near < w ? 1.15 : d > 0 ? .8 * Math.max(0, 1 - (near - w) / 2) ** 1.6 : .7 * Math.max(0, 1 - (near - w) / 1.4) ** 1.5) * power * (.86 + .16 * Math.sin((px + py * .7) / 9 - clock * 2.4)) + flare * .4 * Math.max(0, 1 - near / 2.4)
          if (!g) l *= .4; const level = Math.min(4, Math.floor(l * 4 + dither + .45)); if (level > 0) tone = mix(tone, [RAMPS.gold[3], RAMPS.gold[4], RAMPS.gold[5], 0xffffffff][level - 1], [.34, .6, .8, .95][level - 1])
        }
        if (clouds > 0 && s < -7) { const wind = turn + clock * .0011, sc = Math.floor((wind - Math.floor(wind)) * weather.width) % weather.width, sr = Math.min(weather.height - 1, Math.floor(row / GH * weather.height)), c = weather.cover[sr * weather.width + sc], under = c === 1 && weather.cover[Math.max(0, sr - 2) * weather.width + sc] > 1; if ((c > 1 || under) && dither + .5 < clouds) tone = CLOUD[step][under ? 2 : c === 3 ? 0 : 1] }
        if (z < .34) { const haze = (.34 - z) * 1.9 * Math.max(0, day * .9 + .3) + dither * .14; if (haze > .1) tone = mix(tone, GLOBE.air[haze > .42 ? 0 : 1], Math.min(.6, haze)) }
        out[o + px] = tone
      }
    }
    stage.paper.putImageData(stage.ground, 0, 0, 0, 0, vw, vh)
  }
}
/** Where a point of the globe is seen, in units of its radius from the middle; behind the edge when \`front\` is below 0. */
export function seenAt(eye: At, at: At): { x: number; y: number; front: number } { const t = (at.lon - eye.lon) * RAD, l = Math.cos(at.lat * RAD), up = Math.sin(at.lat * RAD), out = l * Math.cos(t), s = Math.sin(eye.lat * RAD), c = Math.cos(eye.lat * RAD); return { x: l * Math.sin(t), y: -(up * c - out * s), front: up * s + out * c } }
/** The other way round: which point of the globe is under a spot, or null beside it. */
export function atSpot(eye: At, x: number, y: number): At | null { const flat = x * x + y * y; if (flat >= 1) return null; const z = Math.sqrt(1 - flat), s = Math.sin(eye.lat * RAD), c = Math.cos(eye.lat * RAD), v = -y, up = v * c + z * s, out = z * c - v * s; return { lat: Math.asin(Math.max(-1, Math.min(1, up))) / RAD, lon: turned(eye.lon + Math.atan2(x, out) / RAD) } }
