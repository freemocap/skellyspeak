import { GH, GW, type Globe } from '../../../domain/world/globe-grid'
import { DEG, KINDS, KM, RAD, ragAt, turned, type At } from '../../../domain/world/land'
import { hash2 } from '../../../domain/world/noise'
import { GLOBE, RAMPS, color, mix, type Color } from '../art/palette'
import { hush } from '../art/thorns'
import { brewWeather, paintSpace } from '../globe/planet'
import { LINE, Stage } from './ring-painter'

/** Paints the globe at any zoom level from full orbit down to the overland map handoff.
 * Same shores, same rings, same glowing light edge and language overlay as the sketch. */

export interface GlobeDisc extends At {
  r: number
  power: number
  flare: number
}

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(v => (v + 0.5) / 16 - 0.5)
const NIGHT = color('141a4a')
const LAND = 6
const BRAMBLE = LAND + KINDS.length * 3

const TONES: Color[] = [
  ...GLOBE.ocean,
  ...KINDS.flatMap(k => GLOBE.land[k].map(t => color(t))),
  RAMPS.bramble[0],
  RAMPS.bramble[1],
  RAMPS.bramble[2],
  RAMPS.bramble[3],
  mix(RAMPS.bramble[1], RAMPS.leaf[1], 0.5),
]

const STEPS = [0.62, 0.4, 0.2, 0, -1].map(k =>
  Uint32Array.from(TONES, t => (k > 0 ? mix(t, NIGHT, k) : k < 0 ? mix(t, color('fff6d8'), 0.1) : t)),
)

const CLOUD = [0.55, 0.34, 0.16, 0, 0].map(k =>
  Uint32Array.from([GLOBE.cloud[0], GLOBE.cloud[1], GLOBE.cloud[2]], t => mix(t, NIGHT, k)),
)

const PALE = KINDS.map(k => GLOBE.land[k].map(t => hush(color(t), 0.72)))
const JIG = Float32Array.from({ length: 64 * 64 * 3 }, (_, i) => hash2((i % 3) + 5, Math.floor(i / 3), 91))
const TUFT: readonly Color[] = [
  RAMPS.bramble[0],
  RAMPS.bramble[1],
  RAMPS.bramble[2],
  RAMPS.bramble[3],
  mix(RAMPS.bramble[1], RAMPS.leaf[2], 0.45),
]
const LIGHT = { x: -0.36, y: 0.42, z: 0.833 }
const GOLD_RIM: readonly Color[] = [RAMPS.gold[3], RAMPS.gold[4], RAMPS.gold[5], color('ffffff')]
const GOLD_BLEND = [0.34, 0.6, 0.8, 0.95] as const
const TONGUE_BRIGHT = color('fff6d8')
const TONGUE_WARM = color('ffb64a')

/** Seamless 256x256 mat of bramble stems woven over and under each other. */
const MAT = (() => {
  const round = (x: number, y: number, step: number, s: number) => {
    const n = 256 / step
    const i = Math.floor(x / step)
    const j = Math.floor(y / step)
    const ease = (t: number) => t * t * (3 - 2 * t)
    const u = ease(x / step - i)
    const v = ease(y / step - j)
    const at = (a: number, b: number) => hash2(a % n, b % n, s)
    return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v
  }
  return Uint8Array.from({ length: 256 * 256 }, (_, i) => {
    const x = i & 255
    const y = i >> 8
    const a = Math.abs(round(x, y, 4, 8) * 0.7 + round(x, y, 8, 9) * 0.3 - 0.5)
    const b = Math.abs(round(x, y, 4, 18) * 0.7 + round(x, y, 8, 19) * 0.3 - 0.5)
    return a < 0.045 ? 3 : b < 0.05 ? 2 : a < 0.09 ? 1 : hash2(x, y, 5) > 0.965 ? 4 : a > 0.2 || b > 0.24 ? 0 : 1
  })
})()

export class GlobePainter {
  readonly stage = new Stage()
  private readonly S = new Float32Array(GW * GH).fill(-99)
  private readonly rag = new Float32Array(GW * GH).fill(NaN)
  private readonly owner = new Uint8Array(GW * GH)
  private touched: number[] = []
  private discs: GlobeDisc[] = []
  private readonly weather = brewWeather(4)
  private space: { w: number; h: number; data: Uint32Array } | null = null
  /** Optional 0..255 language illumination grid from `reachOf()`. */
  tongue: Uint8Array | null = null

  constructor(private readonly globe: Globe) {}

  lay(discs: GlobeDisc[]): void {
    const { S, rag, owner } = this
    for (const n of this.touched) S[n] = -99
    this.touched = []
    this.discs = discs

    discs.forEach((d, index) => {
      if (d.r <= 0) return
      const reach = d.r + 7
      const up = reach * KM / DEG
      const y0 = Math.max(0, Math.floor((90 - d.lat - up) / 180 * GH))
      const y1 = Math.min(GH - 1, Math.ceil((90 - d.lat + up) / 180 * GH))
      for (let y = y0; y <= y1; y += 1) {
        const lat = 90 - (y + 0.5) / GH * 180
        const k = Math.cos(lat * RAD) * DEG / KM
        const dy = (lat - d.lat) * DEG / KM
        const half = Math.min(GW / 2 - 1, Math.ceil(reach / Math.max(0.01, k) / 360 * GW))
        const mid = Math.floor((d.lon + 180) / 360 * GW)
        for (let e = -half; e <= half; e += 1) {
          const x = ((mid + e) % GW + GW) % GW
          const n = y * GW + x
          const lon = (x + 0.5) / GW * 360 - 180
          const v = d.r - Math.hypot(turned(lon - d.lon) * k, dy)
          if (v < -7 || v <= S[n]) continue
          if (S[n] === -99) this.touched.push(n)
          S[n] = v
          owner[n] = index
        }
      }
    })

    for (const n of this.touched) {
      if (Number.isNaN(rag[n])) {
        rag[n] = ragAt(90 - (Math.floor(n / GW) + 0.5) / GH * 180, (n % GW + 0.5) / GW * 360 - 180)
      }
      S[n] += rag[n]
    }
  }

  /** Renders the globe into `this.stage.canvas` at art-pixel resolution `(vw, vh)`. */
  paint(
    eye: At,
    radius: number,
    vw: number,
    vh: number,
    cx: number,
    cy: number,
    clock: number,
    clouds: number,
  ): void {
    const { stage, S, owner, globe, weather, discs, tongue } = this
    stage.fit(vw, vh)
    const { out } = stage
    const stride = stage.w
    const sin = Math.sin(eye.lat * RAD)
    const cos = Math.cos(eye.lat * RAD)
    const home = (eye.lon + 180) / 360
    const rim = radius + Math.max(3, radius * 0.05)
    const full = radius * radius > (cx + 1) ** 2 + (cy + 1) ** 2
    const sharp = radius * Math.PI * 2 / GW
    const weave = Math.max(1, 2 ** Math.round(Math.log2(sharp / 1.2)))

    if (!full && (!this.space || this.space.w !== vw || this.space.h !== vh)) {
      this.space = { w: vw, h: vh, data: paintSpace(vw, vh, 9).data }
    }
    const sky = this.space?.data
    const { ground, relief, offshore } = globe
    const powers = discs.map(d => 0.1 + 0.9 * d.power ** 0.8)

    for (let py = 0; py < vh; py += 1) {
      const y = (cy - py - 0.5) / radius
      const o = py * stride
      const dots = (py & 3) * 4
      for (let px = 0; px < vw; px += 1) {
        const x = (px + 0.5 - cx) / radius
        const flat = x * x + y * y
        const dither = BAYER[dots + (px & 3)]
        if (flat >= 1) {
          const away = (Math.sqrt(flat) - 1) * radius
          const strength = ((x * LIGHT.x + y * LIGHT.y) * 0.8 + 0.5) * (1 - away / (rim - radius)) + dither * 0.4
          out[o + px] = away < rim - radius && strength > 0.12
            ? strength > 0.66
              ? GLOBE.air[1]
              : strength > 0.44
                ? GLOBE.air[2]
                : strength > 0.26
                  ? GLOBE.air[3]
                  : GLOBE.air[4]
            : sky
              ? sky[py * vw + px]
              : GLOBE.space
          continue
        }

        const z = Math.sqrt(1 - flat)
        const up = y * cos + z * sin
        const front = z * cos - y * sin
        const turn = Math.atan2(x, front) / (Math.PI * 2) + home
        const column = (turn - Math.floor(turn)) * GW
        const row = Math.min(GH - 1.001, (0.5 - Math.asin(up > 1 ? 1 : up < -1 ? -1 : up) / Math.PI) * GH)
        const n = (row | 0) * GW + (column | 0) % GW
        const day = x * LIGHT.x + y * LIGHT.y + z * LIGHT.z + dither * 0.09
        const step = day > 0.955 ? 4 : day > 0.6 ? 3 : day > 0.4 ? 2 : day > 0.16 ? 1 : 0

        let g = ground[n]
        let cell = n
        if (sharp > 1.6) {
          const fc = column - 0.5
          const fr = row - 0.5
          const i = Math.floor(fc)
          const j = Math.max(0, Math.min(GH - 2, Math.floor(fr)))
          const u = fc - i
          const v = fr - j
          const a = j * GW + (i + GW) % GW
          const b = j * GW + (i + 1) % GW
          const A = ground[a]
          const B = ground[b]
          const C = ground[a + GW]
          const D = ground[b + GW]
          if (!A !== !B || !B !== !C || !C !== !D) {
            const land = ((A ? 1 - u : 0) + (B ? u : 0)) * (1 - v) + ((C ? 1 - u : 0) + (D ? u : 0)) * v
            if (land > 0.5) {
              if (!g) {
                const best = [
                  [A, (1 - u) * (1 - v), a],
                  [B, u * (1 - v), b],
                  [C, (1 - u) * v, a + GW],
                  [D, u * v, b + GW],
                ].filter(k => k[0]).sort((p, q) => q[1] - p[1])[0]
                g = best[0]
                cell = best[2]
              }
            } else {
              g = 0
            }
          }
        }

        let tone: Color
        let s = S[n]
        if (s > -7) {
          const fc = column - 0.5
          const fr = row - 0.5
          const i = Math.floor(fc)
          const j = Math.max(0, Math.min(GH - 2, Math.floor(fr)))
          const u = fc - i
          const v = fr - j
          const a = j * GW + (i + GW) % GW
          const b = j * GW + (i + 1) % GW
          s = (S[a] * (1 - u) + S[b] * u) * (1 - v) + (S[a + GW] * (1 - u) + S[b + GW] * u) * v
        }
        const d = s - LINE

        if (!g) {
          const away = offshore[n] * 1.1 + dither * 2
          tone = STEPS[step][away < 2.2 ? 0 : away < 5 ? 1 : away < 10 ? 2 : away < 20 ? 3 : away < 38 ? 4 : 5]
        } else if (d > 0) {
          if (sharp > 1.2) {
            const m = (Math.min(GH - 1, Math.max(0, row + (hash2(px, py, 11) - 0.5) * 1.1)) | 0) * GW
              + ((column + (hash2(px, py, 12) - 0.5) * 1.1 + GW) | 0) % GW
            if (ground[m]) {
              cell = m
              g = ground[m]
            }
          }
          const high = relief[cell]
          tone = STEPS[step][LAND + (g - 1) * 3 + (high > 150 ? 2 : high > 70 || (high & 32) ? 1 : 0)]
        } else if (sharp > 3.2) {
          const tx = column * 1.02
          const ty = row * 1.24
          const i0 = Math.floor(tx - 0.5)
          const j0 = Math.floor(ty - 0.5)
          let best = 9
          let side = 0
          let lift = 0
          for (let j = j0; j <= j0 + 1; j += 1) {
            for (let i = i0; i <= i0 + 1; i += 1) {
              const h = ((j & 63) * 64 + (i & 63)) * 3
              if (JIG[h + 2] < 0.2) continue
              const dx = tx - i - 0.5 - (JIG[h] - 0.5) * 0.5
              const dy = ty - j - 0.5 - (JIG[h + 1] - 0.5) * 0.4
              const away = (dx * dx + dy * dy * 1.15) / (0.24 + JIG[h + 2] * 0.2)
              if (away < best) {
                best = away
                side = dx + dy
                lift = dy
              }
            }
          }
          const speck = hash2(Math.floor(column * weave), Math.floor(row * weave), 7)
          tone = best < 1
            ? TUFT[lift > 0.3 ? 0 : speck > 0.9 ? 4 : speck > 0.55 && side < 0.1 ? 3 : speck > 0.3 ? 2 : 1]
            : PALE[g - 1][relief[cell] > 150 ? 2 : (relief[cell] & 32) ? 1 : 0]
          if (best >= 1 && best < 1.5 && lift > 0) tone = mix(tone, NIGHT, 0.3)
        } else {
          tone = STEPS[step][BRAMBLE + MAT[((row * weave) & 255) << 8 | ((column * weave) & 255)]]
        }

        if (tongue && g && d < -1) {
          const much = tongue[n] / 255
          if (much > 0.05 && dither + 0.5 < 0.14 + much * 0.7) {
            tone = mix(tone, hash2(px, py, 3) > 0.82 ? TONGUE_BRIGHT : TONGUE_WARM, 0.8)
          }
        }

        if (d < 3 && d > -2.4) {
          const w = Math.max(0.55, 1.05 / (radius * KM / 6371))
          const power = powers[owner[n]] ?? 1
          const flare = discs[owner[n]]?.flare ?? 0
          const near = Math.abs(d)
          let l = (near < w
            ? 1.15
            : d > 0
              ? 0.8 * Math.max(0, 1 - (near - w) / 2) ** 1.6
              : 0.7 * Math.max(0, 1 - (near - w) / 1.4) ** 1.5)
            * power * (0.86 + 0.16 * Math.sin((px + py * 0.7) / 9 - clock * 2.4))
            + flare * 0.4 * Math.max(0, 1 - near / 2.4)
          if (!g) l *= 0.4
          const level = Math.min(4, Math.floor(l * 4 + dither + 0.45))
          if (level > 0) tone = mix(tone, GOLD_RIM[level - 1], GOLD_BLEND[level - 1])
        }

        if (clouds > 0 && s < -7) {
          const wind = turn + clock * 0.0011
          const sc = Math.floor((wind - Math.floor(wind)) * weather.width) % weather.width
          const sr = Math.min(weather.height - 1, Math.floor(row / GH * weather.height))
          const c = weather.cover[sr * weather.width + sc]
          const under = c === 1 && weather.cover[Math.max(0, sr - 2) * weather.width + sc] > 1
          if ((c > 1 || under) && dither + 0.5 < clouds) tone = CLOUD[step][under ? 2 : c === 3 ? 0 : 1]
        }

        if (z < 0.34) {
          const haze = (0.34 - z) * 1.9 * Math.max(0, day * 0.9 + 0.3) + dither * 0.14
          if (haze > 0.1) tone = mix(tone, GLOBE.air[haze > 0.42 ? 0 : 1], Math.min(0.6, haze))
        }

        out[o + px] = tone
      }
    }
    stage.paper.putImageData(stage.ground, 0, 0, 0, 0, vw, vh)
  }
}

/** Projects a geographic point onto the unit sphere disc centered on `eye`. */
export function seenAt(eye: At, at: At): { x: number; y: number; front: number } {
  const t = (at.lon - eye.lon) * RAD
  const l = Math.cos(at.lat * RAD)
  const up = Math.sin(at.lat * RAD)
  const out = l * Math.cos(t)
  const s = Math.sin(eye.lat * RAD)
  const c = Math.cos(eye.lat * RAD)
  return { x: l * Math.sin(t), y: -(up * c - out * s), front: up * s + out * c }
}

/** Unprojects a point `(x, y)` on the unit sphere disc back to `(lat, lon)`, or null outside. */
export function atSpot(eye: At, x: number, y: number): At | null {
  const flat = x * x + y * y
  if (flat >= 1) return null
  const z = Math.sqrt(1 - flat)
  const s = Math.sin(eye.lat * RAD)
  const c = Math.cos(eye.lat * RAD)
  const v = -y
  const up = v * c + z * s
  const out = z * c - v * s
  return {
    lat: Math.asin(Math.max(-1, Math.min(1, up))) / RAD,
    lon: turned(eye.lon + Math.atan2(x, out) / RAD),
  }
}
