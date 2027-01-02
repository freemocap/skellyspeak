import { GH, GW, cellAt, type Globe } from '../../../domain/world/globe-grid'
import { KINDS, KM, LINE, RAD, turned, type At } from '../../../domain/world/land'
import { hash2, noise2 } from '../../../domain/world/noise'
import { eyeBasis, eyeQuat, toward, type LookEye } from '../../../domain/world/quat'
import { sunOverhead } from '../../../domain/world/sun'
import { babel } from '../../../domain/world/tongues'
import type { CloudCover } from '../../../platform/world/clouds'
import type { Thunder } from '../../../platform/world/weather'
import { globeRendererPreference, noteGlobeMode, noteRenderEvent, noteRenderPhase } from '../../../platform/diagnostics/render-perf'
import { bytesIn, letGo } from '../art/canvas'
import { GLOBE, RAMPS, color, mix, type Color } from '../art/palette'
import { Heavens, type SkyShows } from '../art/sky'
import { dusk } from '../art/thorns'
import { dotOf } from './babel-inks'
import { FINE, GlobeCells, INSIDE, LEAST, OFFSHORE, RELIEF, type GlobeDisc } from './globe-cells'
import { GlobeGL } from './globe-gl'
import { BAYER, BRAMBLE, LAND, NIGHT, STEPS, TONES, blend, depthOf, heightOf } from './globe-tones'
import { WEAVE, weave } from './globe-weave'
import { coming } from './motion'
import type { Coast } from './page-worker'
import { ROOMY } from './ring-painter'
import { Glimmer, activeLightning, type GlobeInPicture } from './weather-painter'

/** Paints the globe at any zoom level, from full orbit down to where the map begins that one walks on: the
 * land and its shores, day and night as they are at that moment, clouds and lightning as somebody has
 * seen them, what the brambles have, and where languages are spoken.
 *
 * There are up to half a million pixels in it. While it stands still only what moves by itself is drawn again: the
 * golden line, the lightning and the stars. While it turns or comes closer, every picture has one half of the pixels
 * anew, like the squares of one color on a chessboard, and the next one has the other half. */

/** Everywhere one language is spoken, and the color it glows in. */
export interface LitTongue {
  /** How strongly, from 0 to 255, for every cell of the globe. */
  reach: Uint8Array
  ink: Color
}

/** Brambles on their way over the whole world, on a grid of their own: when they get to each part of it, from 0
 * to 1, and how far along that is. */
export interface Outbreak { width: number; height: number; when: Float32Array; now: number }

const CLOUD = [0.55, 0.34, 0.16, 0, 0].map(k =>
  Uint32Array.from([GLOBE.cloud[0], GLOBE.cloud[1], GLOBE.cloud[2]], t => mix(t, NIGHT, k)),
)

/** Clouds that are lit from inside, and how much of that light shows: more of it by night, and in thicker clouds. */
const LIGHTNING = color('e6ecff')
const BY_NIGHT = [1, 0.9, 0.6, 0.38, 0.34] as const
const IN_CLOUDS = [0.1, 0.34, 0.46, 0.56] as const

const PALE = KINDS.map(k => GLOBE.land[k].map(t => dusk(color(t))))
const GOLD_RIM: readonly Color[] = [RAMPS.gold[3], RAMPS.gold[4], RAMPS.gold[5], color('ffffff')]
const GOLD_BLEND = [0.34, 0.6, 0.8, 0.95] as const

/** With fewer pixels than this to a cell, every second cell is enough. */
const FAR = 0.62
/** The rows of 74 degrees north and 62 degrees south, both of them mostly sea, so that nobody sees the seam. */
const NORTH = GH * 16 / 180, SOUTH = GH * 152 / 180

/** A cell of the globe, or by chance the one next to it: without this, its square edges would show. */
const beside = (row: number, column: number, px: number, py: number) =>
  (Math.min(GH - 1, Math.max(0, row + (hash2(px, py, 11) - 0.5) * 1.1)) | 0) * GW + ((column + (hash2(px, py, 12) - 0.5) * 1.1 + GW) | 0) % GW

/** The angle to a point, from 0 to an eighth of a turn, by how steep the way there is (Abramowitz and Stegun 4.4.49). It
 * is off by less than a hundredth of a cell, and ten times as fast as `Math.atan2()`. */
export const angle = (t: number): number => { const s = t * t; return t * (0.999866 + s * (-0.3302995 + s * (0.180141 + s * (-0.085133 + s * 0.0208351)))) }

/** The pixels of the golden line around what is free, in one half of the picture. */
class Rim {
  count = 0
  at = new Int32Array(2048)
  shine = new Float32Array(2048)
  flare = new Float32Array(2048)

  add(at: number, shine: number, flare: number): void {
    if (this.count === this.at.length) for (const key of ['at', 'shine', 'flare'] as const) {
      const more = key === 'at' ? new Int32Array(this.count * 2) : new Float32Array(this.count * 2)
      more.set(this[key])
      Object.assign(this, { [key]: more })
    }
    this.at[this.count] = at
    this.shine[this.count] = shine
    this.flare[this.count] = flare
    this.count += 1
  }
}

export class GlobePainter {
  /** CPU fallback canvas (always available, used in jsdom/headless and for rare modes like Babel/lightning). */
  private readonly cpuCanvas = document.createElement('canvas')
  private readonly paper = this.cpuCanvas.getContext('2d')
  /** Optional WebGL 1.0 GPU renderer (lazy-initialized on first paint; null if unavailable). */
  private gpu: GlobeGL | null | undefined = undefined
  private usingGpu = false
  private gpuPainted = false
  /** The picture is in its upper left corner. */
  get canvas(): HTMLCanvasElement { return this.usingGpu && this.gpu ? this.gpu.canvas : this.cpuCanvas }
  private image: ImageData | null = null
  /** How many pixels there is room for, across and down. */
  private wide = 0
  private tall = 0
  private out = new Uint32Array(0)
  /** The picture without anything that moves by itself. 0 is the sky. */
  private base = new Uint32Array(0)
  /** For each pixel how light it is there, and how thick the clouds are. */
  private air = new Uint8Array(0)
  private readonly rims = [new Rim(), new Rim()] as const
  /** Which half is next, how many of them are older than what is to be seen, and what they were painted from. */
  private turn = 0
  private behind = 0
  private from: readonly unknown[] = []
  private lastRimStep = -1
  private hadLightning = false
  private hasUploaded = false

  private readonly cells: GlobeCells
  private discs: readonly GlobeDisc[] = []
  private readonly heavens = new Heavens()
  private readonly glimmer = new Glimmer()
  /** Clouds as they were seen from above, while there are any to be had. */
  weather: CloudCover | null = null
  thunder: readonly Thunder[] = []
  /** What there is to see around the globe. */
  shows: SkyShows = { stars: true, planets: true, constellations: false }
  /** The moment that is looked at: it says where the sun is, and which stars stand behind the world. */
  moment = new Date()
  /** How many pixels of the picture one radian of the sky takes. */
  focal = 740
  /** Shows the world without any brambles. */
  bare = false
  /** Shows every language wherever it is spoken, each in its color, by the numbers of `babel()`. */
  babel: readonly Color[] | null = null
  /** Which of them, by their numbers. Null is all of them. */
  shown: Uint8Array | null = null
  /** The languages that glow, by where they are spoken (see `reachOf()`). */
  tongues: readonly LitTongue[] = []
  /** How much of that color shows, from 0 to 1. */
  tint = 1
  /** While they are still coming. Then nothing but this says where they are. */
  outbreak: Outbreak | null = null
  /** Leaves out the sky around the globe. */
  alone = false
  /** Where exactly the land is in the part that is looked at from close by. */
  coast: Coast | null = null

  constructor(globe: Globe) { this.cells = new GlobeCells(globe) }

  lay(discs: readonly GlobeDisc[]): void {
    this.discs = discs
    this.cells.lay(discs)
    if (this.gpu?.available) this.gpu.uploadClear(this.cells, discs)
    this.gpuPainted = false
  }

  /** Whether it has water at a spot: by the exact coast where that is known, and by its cells everywhere else. */
  isWater({ lat, lon }: At): boolean {
    if (this.coast) {
      const { window: { west, north, across, down, width, height }, land } = this.coast
      const a = turned(lon - west) / across - 0.5, b = (north - lat) / down - 0.5, i = Math.floor(a), j = Math.floor(b)
      if (i >= 0 && j >= 0 && i < width - 1 && j < height - 1) {
        const p = a - i, q = b - j, at = j * width + i
        return (land[at] * (1 - p) + land[at + 1] * p) * (1 - q) + (land[at + width] * (1 - p) + land[at + width + 1] * p) * q < 128
      }
    }
    return (this.cells.cells[cellAt(lat, lon)] & 15) === 0
  }

  /** What the picture takes, and everything that it is made in. */
  get bytes(): number { return bytesIn(this.cpuCanvas) + (this.gpu?.bytes ?? 0) + this.out.byteLength + this.base.byteLength + this.air.byteLength + this.rims.reduce((sum, { at }) => sum + at.byteLength * 3, 0) + this.heavens.bytes + this.glimmer.bytes + (this.coast?.land.byteLength ?? 0) }
  /** What it knows about every cell of the globe. */
  get cellBytes(): number { return this.cells.bytes }
  /** Lets go of the picture until somebody wants to see it again. */
  rest(): void {
    if (this.wide === 0 && !this.gpuPainted) return
    this.wide = this.tall = this.behind = 0
    this.image = null
    this.out = this.base = new Uint32Array(0)
    this.air = new Uint8Array(0)
    this.from = []
    this.lastRimStep = -1
    this.hadLightning = false
    this.hasUploaded = false
    this.gpuPainted = false
    this.usingGpu = false
    letGo(this.cpuCanvas)
    this.gpu?.rest()
    this.heavens.rest()
    this.glimmer.rest()
  }

  /** One half of the picture is older than the other, and wants to be painted once more. */
  get unfinished(): boolean { return this.behind > 0 }

  /** Paints the globe into `canvas`. `clock` moves what moves by itself, and `clouds` is how thick they are. With `whole`
   * there are no halves, for whoever sees only a single picture. */
  paint(picture: GlobeInPicture, clock: number, clouds: number, whole = false): void {
    const { width, height, cx, cy, radius, eye } = picture
    const { outbreak } = this
    const full = radius * radius > (cx + 1) ** 2 + (cy + 1) ** 2
    const wantsGpu = globeRendererPreference() === 'webgl'
    const canUseGpu = wantsGpu
      && this.babel === null
      && !(outbreak !== null && !this.alone && !full)

    if (canUseGpu && this.gpu === undefined) {
      this.gpu = GlobeGL.create(this.cells)
      if (this.gpu && this.discs.length > 0) this.gpu.uploadClear(this.cells, this.discs, true)
    }

    if (canUseGpu && this.gpu?.available) {
      const q = eyeQuat(eye)
      const from = [width, height, cx, cy, radius, q[0], q[1], q[2], q[3], clouds, this.tint, this.bare, this.alone, this.babel, this.shown, this.weather, this.coast, this.tongues, this.discs, outbreak, outbreak?.now, Math.floor(this.moment.getTime() / 60_000)]
      const moved = from.some((what, nth) => what !== this.from[nth])
      this.from = from
      const skyStart = performance.now()
      const sky = this.alone || full ? null : this.heavens.paint({ eye, at: this.moment, width, height, cx, cy, focal: this.focal, clock, shows: this.shows, behind: radius })
      if (sky !== null && this.heavens.changed) noteRenderPhase('sky', performance.now() - skyStart)
      const skyUpdated = sky !== null && this.heavens.changed
      const storms = clouds > 0 && this.thunder.length > 0 ? activeLightning(picture, this.thunder, clock || null) : []
      const lightningActive = storms.length > 0
      const lightningUpdated = lightningActive || this.hadLightning
      this.hadLightning = lightningActive
      const hasRims = !outbreak && !this.bare && this.discs.length > 0
      const rimStep = clock === 0 ? 0 : Math.floor(clock * 15)
      const rimsUpdated = hasRims && rimStep !== this.lastRimStep
      this.usingGpu = true
      this.behind = 0
      noteGlobeMode('webgl-1')
      if (!moved && !skyUpdated && !rimsUpdated && !lightningUpdated && this.gpuPainted) return
      if (hasRims) this.lastRimStep = rimStep
      this.gpu.paint({
        picture,
        clock,
        clouds,
        sun: seenAt(eye, sunOverhead(this.moment)),
        tint: this.tint,
        bare: this.bare,
        alone: this.alone,
        sky,
        skyUpdated,
        weather: this.weather,
        storms,
        coast: this.coast,
        tongues: this.tongues,
        outbreak,
      })
      if (this.gpu.available) {
        this.gpuPainted = true
        return
      }
    }

    const switchedFromGpu = this.usingGpu
    if (switchedFromGpu) {
      // Switching back from WebGL -> CPU must repaint both checkerboard halves from scratch
      // so unpainted `0` pixels never leave a dot grid or reveal sky blocks through the globe.
      this.from = []
      this.hasUploaded = false
      this.behind = 0
      noteRenderEvent('gpu_cpu_fallback', {
        wantsGpu,
        babel: this.babel !== null,
        tongues: this.tongues.length,
        thunder: this.thunder.length,
        clouds: Math.round(clouds * 100) / 100,
      })
    }
    this.usingGpu = false
    this.gpuPainted = false
    noteGlobeMode('cpu-2d')
    const sized = switchedFromGpu || !this.hasUploaded || this.from[0] !== width || this.from[1] !== height
    if (width > this.wide || height > this.tall || this.wide * this.tall > width * height * ROOMY) {
      const [wide, tall] = [Math.max(this.wide, width), Math.max(this.tall, height)]
      if (wide * tall < width * height * ROOMY) this.fit(wide, tall); else this.fit(width, height)
    }
    const q = eyeQuat(eye)
    const from = [width, height, cx, cy, radius, q[0], q[1], q[2], q[3], clouds, this.tint, this.bare, this.alone, this.babel, this.shown, this.weather, this.coast, this.tongues, this.discs, outbreak, outbreak?.now, Math.floor(this.moment.getTime() / 60_000)]
    const moved = switchedFromGpu || !this.hasUploaded || from.some((what, nth) => what !== this.from[nth])
    this.from = from
    let baseUpdated = false
    if (moved && (whole || sized)) { this.look(picture, clouds, 0); this.look(picture, clouds, 1); this.behind = 0; baseUpdated = true }
    else if (moved || this.behind > 0) {
      this.look(picture, clouds, this.turn)
      this.turn = 1 - this.turn
      this.behind = moved ? 1 : 0
      baseUpdated = true
    }

    const { base, out, air, wide: stride } = this
    const skyStart = performance.now()
    const sky = this.alone || full ? null : this.heavens.paint({ eye, at: this.moment, width, height, cx, cy, focal: this.focal, clock, shows: this.shows, behind: radius })
    if (sky !== null && this.heavens.changed) noteRenderPhase('sky', performance.now() - skyStart)
    const skyUpdated = sky !== null && this.heavens.changed
    const lightning = clouds <= 0 || this.thunder.length === 0 ? null : this.glimmer.cast(picture, this.thunder, clock || null)
    const hasRims = this.rims[0].count > 0 || this.rims[1].count > 0
    const rimStep = clock === 0 ? 0 : Math.floor(clock * 15)
    const rimsUpdated = hasRims && rimStep !== this.lastRimStep
    const fullComposite = baseUpdated || skyUpdated || lightning !== null || this.hadLightning || !this.hasUploaded

    // Stationary globe with no sky, lightning, or rim tick change: reuse the existing canvas without copying or uploading.
    if (!fullComposite && !rimsUpdated) return

    if (fullComposite) {
      if (sky) {
        if (stride === width) {
          for (let n = 0, len = width * height; n < len; n += 1) out[n] = base[n] || sky[n]
        } else {
          for (let py = 0; py < height; py += 1) for (let n = py * stride, end = n + width, s = py * width; n < end; n += 1, s += 1) out[n] = base[n] || sky[s]
        }
      } else out.set(base)
    }

    let rimMinY = height, rimMaxY = -1
    if (hasRims && (fullComposite || rimsUpdated)) {
      this.lastRimStep = rimStep
      for (const { count, at, shine, flare } of this.rims) for (let nth = 0; nth < count; nth += 1) {
        const n = at[nth], px = n % stride, py = (n / stride) | 0
        const light = shine[nth] * (0.86 + 0.16 * Math.sin((px + py * 0.7) / 18 - clock * 2.4)) + flare[nth]
        const level = Math.min(4, Math.floor(light * 4 + BAYER[(py & 3) * 4 + (px & 3)] + 0.45))
        out[n] = level > 0 ? blend(base[n], GOLD_RIM[level - 1], GOLD_BLEND[level - 1]) : base[n]
        if (py < rimMinY) rimMinY = py
        if (py > rimMaxY) rimMaxY = py
      }
    }

    // It goes with the clouds that it is in, as one comes closer.
    this.hadLightning = lightning !== null
    if (lightning) for (let py = 0, s = 0; py < height; py += 1) for (let px = 0; px < width; px += 1, s += 1) {
      const lit = lightning[s]
      if (lit <= 0.03) continue
      const n = py * stride + px, cloudy = air[n] >> 3
      // The picture of the clouds is a day old. Where it has none, the light shows a little of the one that is there.
      const inside = cloudy > 0 ? IN_CLOUDS[cloudy] : IN_CLOUDS[0] + 0.16 * noise2(px / 9, py / 9, 91)
      out[n] = blend(out[n], LIGHTNING, Math.max(0, lit + BAYER[(py & 3) * 4 + (px & 3)] * 0.16) * inside * BY_NIGHT[air[n] & 7] * Math.min(1, clouds * 3))
    }
    if (this.image) {
      if (fullComposite) this.paper?.putImageData(this.image, 0, 0, 0, 0, width, height)
      else if (rimMaxY >= rimMinY) this.paper?.putImageData(this.image, 0, 0, 0, rimMinY, width, rimMaxY - rimMinY + 1)
      this.hasUploaded = true
    }
  }

  private fit(width: number, height: number): void {
    this.wide = this.cpuCanvas.width = width
    this.tall = this.cpuCanvas.height = height
    this.image = this.paper?.createImageData(width, height) ?? null
    this.out = this.image ? new Uint32Array(this.image.data.buffer) : new Uint32Array(width * height)
    this.base = new Uint32Array(width * height)
    this.air = new Uint8Array(width * height)
    this.hasUploaded = false
  }

  /** Paints one half of the pixels of everything that stands still. */
  private look({ eye, radius, width, height, cx, cy }: GlobeInPicture, clouds: number, half: number): void {
    const { base, air, discs, tongues, tint, bare, shown, weather, outbreak } = this, { cells, half: every2nd, owner } = this.cells
    const rim = this.rims[half]
    rim.count = 0
    const stride = this.wide
    // How many pixels there are to a cell. What the globe looks like at a zoom level was made for pixels twice as large.
    const sharp = radius * Math.PI * 2 / GW, near = sharp / 2, smooth = sharp > 1.6
    const far = sharp < FAR
    const fine = this.coast && sharp > 1.2 ? this.coast : null, shores = fine?.window
    // Where the exact coast begins, in cells of the globe, and how many of its own there are to one of those.
    const shoresFrom = shores ? (shores.west + 180) / 360 - Math.floor((shores.west + 180) / 360) : 0
    const [acrossIn, downIn, northIn] = shores ? [360 / GW / shores.across, 180 / GH / shores.down, (shores.north - 90) / shores.down - 0.5] : [0, 0, 0]
    const { right: [rx, ry, rz], up: [ux, uy, uz], front: [fx, fy, fz] } = eyeBasis(eye)
    const air0 = Math.max(6, radius * 0.05), beyond = ((radius + air0) / radius) ** 2, per = 1 / radius
    // The pattern of the brambles gets finer as one comes closer, one step after the other, and each step fades into the next.
    const steps = Math.max(0, Math.log2(near / 1.2)), dense = 2 * 2 ** Math.floor(steps), finer = steps === 0 ? 0 : coming(steps % 1, 0.25, 0.75)
    const through = Math.max(0, Math.min(0.85, (near - 1) / 2.2))
    const over = seenAt(eye, sunOverhead(this.moment))
    const sunX = over.x, sunY = -over.y, sunZ = over.front
    const powers = discs.map(d => 0.1 + 0.9 * d.power ** 0.8)
    const all = this.babel ? babel() : null
    const inks = this.babel ?? []
    // Closer by, the land shows through between them, as it looks on the map one walks on: every kind of it, low, hilly and
    // high, under both dark tones.
    const shows = through > 0 ? STEPS.map(tones => Uint32Array.from({ length: PALE.length * 6 }, (_, nth) => blend(tones[BRAMBLE + Math.floor(nth / PALE.length / 3)], PALE[Math.floor(nth / 3) % PALE.length][nth % 3], through))) : null
    const soft = weather !== null && radius * Math.PI * 2 / weather.width > 1.5
    const golden = !outbreak && !bare, thick = Math.max(0.55, 2.1 / (radius * KM / 6371))
    const halfPi = Math.PI * 0.5, invTwoPi = 1 / (Math.PI * 2), invPi = 1 / Math.PI
    const maxRow = GH - 1.001, halfGw = GW / 2, hasTongues = tongues.length > 0 && tint > 0

    for (let py = 0; py < height; py += 1) {
      const y = (cy - py - 0.5) * per, yy = y * y
      const o = py * stride
      if (yy >= beyond) {
        base.fill(0, o, o + width)
        continue
      }
      const span = Math.sqrt(beyond - yy) * radius
      const pxMin = Math.max(0, Math.floor(cx - span))
      const pxMax = Math.min(width, Math.ceil(cx + span) + 1)
      if (pxMin > 0) base.fill(0, o, o + pxMin)
      if (pxMax < width) base.fill(0, o + pxMax, o + width)
      const yux = y * ux, yuy = y * uy, yuz = y * uz
      const dots = (py & 3) * 4
      const parity = (py + half) & 1
      const pxStart = pxMin + (((pxMin & 1) !== parity) ? 1 : 0)
      for (let px = pxStart; px < pxMax; px += 2) {
        const x = (px + 0.5 - cx) * per, flat = x * x + yy
        if (flat >= 1) {
          if (flat >= beyond) { base[o + px] = 0; continue }
          const away = (Math.sqrt(flat) - 1) * radius
          const strength = Math.max(0, (x * sunX + y * sunY) * 0.8 + sunZ * 0.25 + 0.42) * (1 - away / air0) + BAYER[dots + (px & 3)] * 0.4
          base[o + px] = strength <= 0.12 ? 0 : GLOBE.air[strength > 0.66 ? 1 : strength > 0.44 ? 2 : strength > 0.26 ? 3 : 4]
          continue
        }
        const dither = BAYER[dots + (px & 3)]
        const z = Math.sqrt(1 - flat)
        const wx = x * rx + yux + z * fx
        const wy = x * ry + yuy + z * fy
        const wz = x * rz + yuz + z * fz

        // Where on the globe that is (full quaternion basis, singularity-free at both poles).
        const ax = wx < 0 ? -wx : wx, ay = wy < 0 ? -wy : wy
        let turn = ax + ay < 1e-12 ? 0 : ay > ax ? halfPi - angle(ax / ay) : angle(ay / ax)
        if (wx < 0) turn = Math.PI - turn
        let column = ((wy < 0 ? -turn : turn) * invTwoPi + 0.5) * GW
        if (column < 0) column += GW
        else if (column >= GW) column -= GW
        const out = Math.sqrt(wx * wx + wy * wy), high = wz < 0 ? -wz : wz
        const tilt = out + high < 1e-12 ? 0 : high > out ? halfPi - angle(out / high) : angle(high / out)
        const row = Math.min(maxRow, (0.5 - (wz < 0 ? -tilt : tilt) * invPi) * GH)
        const n = (row | 0) * GW + (column | 0)

        // How high the sun stands there. Dusk is a broad band, as it is on the real one.
        const day = x * sunX + y * sunY + z * sunZ + dither * 0.09
        const step = day > 0.97 ? 4 : day > 0.26 ? 3 : day > 0.09 ? 2 : day > -0.1 ? 1 : 0

        // The cell it is in, and from close by the four around it, between which everything changes little by little.
        let cell = far ? every2nd[(row >> 1) * halfGw + (column >> 1)] : cells[n]
        let ground = cell & 15
        let s = (cell >>> INSIDE) / FINE + LEAST, offshore = cell >>> OFFSHORE & 255
        let A = 0, B = 0, C = 0, D = 0, u = 0, v = 0
        const corners = smooth || s > -7
        if (corners) {
          const fc = column - 0.5, fr = row - 0.5, i = Math.floor(fc), j = Math.max(0, Math.min(GH - 2, Math.floor(fr)))
          u = fc - i
          v = fr - j
          const a = j * GW + (i < 0 ? i + GW : i), b = j * GW + (i + 1 === GW ? 0 : i + 1)
          A = cells[a]
          B = cells[b]
          C = cells[a + GW]
          D = cells[b + GW]
          if (s > -7) s = (((A >>> INSIDE) * (1 - u) + (B >>> INSIDE) * u) * (1 - v) + ((C >>> INSIDE) * (1 - u) + (D >>> INSIDE) * u) * v) / FINE + LEAST
          if (smooth) offshore = ((A >>> OFFSHORE & 255) * (1 - u) + (B >>> OFFSHORE & 255) * u) * (1 - v) + ((C >>> OFFSHORE & 255) * (1 - u) + (D >>> OFFSHORE & 255) * u) * v
        }

        let known = false
        if (fine && shores) {
          let across = column - shoresFrom * GW
          if (across < -GW / 2) across += GW
          else if (across >= GW / 2) across -= GW
          const a = across * acrossIn - 0.5, b = row * downIn + northIn
          const i = Math.floor(a), j = Math.floor(b)
          if (i >= 0 && j >= 0 && i < shores.width - 1 && j < shores.height - 1) {
            known = true
            const p = a - i, q = b - j, at = j * shores.width + i
            const land = (fine.land[at] * (1 - p) + fine.land[at + 1] * p) * (1 - q) + (fine.land[at + shores.width] * (1 - p) + fine.land[at + shores.width + 1] * p) * q
            if (land < 128) ground = 0
            else if (!ground) {
              // Land that is only water in the larger cells of the grid is like the land beside it.
              for (let reach = 1; reach < 4 && !ground; reach += 1) for (let down = -reach; down <= reach && !ground; down += 1) for (let side = -reach; side <= reach && !ground; side += 1) {
                const other = cells[Math.max(0, Math.min(GH - 1, (row | 0) + down)) * GW + ((column | 0) + side + GW) % GW]
                if (other & 15) { ground = other & 15; cell = other }
              }
              if (!ground) ground = 4
            }
          }
        }
        if (!known && smooth && (!(A & 15) !== !(B & 15) || !(B & 15) !== !(C & 15) || !(C & 15) !== !(D & 15))) {
          const wa = (1 - u) * (1 - v), wb = u * (1 - v), wc = (1 - u) * v, wd = u * v
          if ((A & 15 ? wa : 0) + (B & 15 ? wb : 0) + (C & 15 ? wc : 0) + (D & 15 ? wd : 0) <= 0.5) ground = 0
          else if (!ground) {
            let most = -1
            if (A & 15 && wa > most) { most = wa; cell = A }
            if (B & 15 && wb > most) { most = wb; cell = B }
            if (C & 15 && wc > most) { most = wc; cell = C }
            if (D & 15 && wd > most) cell = D
            ground = cell & 15
          }
        }

        let tone: Color
        const d = bare ? 9 : outbreak ? (outbreak.when[Math.max(0, Math.min(outbreak.height - 1, row / GH * outbreak.height + dither | 0)) * outbreak.width + Math.max(0, Math.min(outbreak.width - 1, column / GW * outbreak.width + dither | 0))] - outbreak.now + dither * 0.02) * 60 : s - LINE
        if (!ground) {
          tone = STEPS[step][depthOf(offshore, dither)]
        } else if (d > 0) {
          if (sharp > 1.2) {
            const other = cells[beside(row, column, px, py)]
            if (other & 15) { cell = other; ground = other & 15 }
          }
          tone = STEPS[step][LAND + (ground - 1) * 3 + heightOf(cell >>> RELIEF & 255)]
        } else {
          // Around the poles, where all the columns meet, the pattern lies flat on the ice instead.
          let across = column, down = row
          if (row < NORTH || row > SOUTH) { const off = row < NORTH ? row : GH - row, way = column / GW * Math.PI * 2; across = off * Math.cos(way); down = off * Math.sin(way) }
          const coarse = finer < 1 ? weave[(down * dense & WEAVE - 1) * WEAVE + (across * dense & WEAVE - 1)] : -1, next = finer > 0 ? weave[(down * dense * 2 & WEAVE - 1) * WEAVE + (across * dense * 2 & WEAVE - 1)] : -1
          const tones = STEPS[step]
          let one = coarse < 0 ? 0 : tones[BRAMBLE + coarse], two = next < 0 ? 0 : tones[BRAMBLE + next]
          if (shows && ((coarse >= 0 && coarse < 2) || (next >= 0 && next < 2))) {
            const other = cells[beside(row, column, px, py)], under = other & 15 ? other : cell, relief = under >>> RELIEF & 255
            const land = (((under & 15) || ground) - 1) * 3 + (relief > 150 ? 2 : relief > 80 ? 1 : 0)
            if (coarse >= 0 && coarse < 2) one = shows[step][coarse * PALE.length * 3 + land]
            if (next >= 0 && next < 2) two = shows[step][next * PALE.length * 3 + land]
          }
          tone = next < 0 ? one : coarse < 0 || one === two ? two : blend(one, two, finer)
        }

        if (ground && all) {
          const spoken = Math.min(all.height - 1, (row / GH * all.height + dither) | 0) * all.width + ((column / GW * all.width + dither + all.width) | 0) % all.width
          const one = dotOf(all, spoken, dither, shown)
          // As strong as the learner's own languages glow without the others, and one still sees the brambles.
          if (one) tone = blend(tone, inks[one], step < 2 ? 0.6 : 0.78)
        } else if (ground && (bare || d < -1) && hasTongues) {
          // Where several of them are spoken, their colors stand side by side, dot by dot.
          let most = 0, ink = 0
          for (let t = 0; t < tongues.length; t += 1) {
            const reachVal = tongues[t].reach[n]
            if (reachVal === 0) continue
            const much = reachVal / 255 * (0.62 + 0.76 * hash2(px, py, 21 + t))
            if (much > most) { most = much; ink = tongues[t].ink }
          }
          if (most > 0.04) tone = blend(tone, ink, Math.min(0.86, 0.34 + most * 0.62) * (step < 2 ? 0.72 : 1) * tint)
        }
        if (outbreak && ground && d > -2.2 && d <= 0) tone = blend(tone, TONES[BRAMBLE + 2 + (d > -1.1 ? 1 : 0)], 0.75)

        let cloudy = 0
        if (weather && clouds > 0 && (bare || outbreak || s <= -7)) {
          const { cover, width: across, height: down } = weather
          let much
          if (soft) {
            // A cell of theirs is larger than a pixel, so that they pass into each other.
            const a = column / GW * across - 0.5, b = Math.max(0, Math.min(down - 1.001, row / GH * down - 0.5)), i = Math.floor(a), j = Math.floor(b), p = a - i, q = b - j
            const one = j * across + (i < 0 ? i + across : i), two = j * across + (i + 1 >= across ? 0 : i + 1)
            much = (cover[one] * (1 - p) + cover[two] * p) * (1 - q) + (cover[one + across] * (1 - p) + cover[two + across] * p) * q
          } else much = cover[Math.min(down - 1, row / GH * down | 0) * across + Math.min(across - 1, column / GW * across | 0)]
          if (much * 0.5 + dither > 0.45) { cloudy = Math.max(1, Math.round(much)); tone = blend(tone, CLOUD[step][much > 2.5 ? 0 : 1], clouds * Math.min(1, 0.3 + much * 0.25)) }
        }
        air[o + px] = step | cloudy << 3

        let hazy = 0
        if (z < 0.34) {
          const haze = (0.34 - z) * 1.9 * Math.max(0, day * 0.9 + 0.3) + dither * 0.14
          if (haze > 0.1) { hazy = Math.min(0.6, haze); tone = blend(tone, GLOBE.air[haze > 0.42 ? 0 : 1], hazy) }
        }
        base[o + px] = tone

        if (golden && d < 3 && d > -2.4) {
          const off = d < 0 ? -d : d, whose = owner[n], wet = (ground ? 1 : 0.4) * (1 - hazy)
          let rimBase = 0
          if (off < thick) rimBase = 1.15
          else if (d > 0) {
            const f = 1 - (off - thick) * 0.5
            if (f > 0) rimBase = 0.8 * f * Math.sqrt(f)
          } else {
            const f = 1 - (off - thick) / 1.4
            if (f > 0) rimBase = 0.7 * f * Math.sqrt(f)
          }
          const shine = rimBase * (powers[whose] ?? 1) * wet
          const flare = (discs[whose]?.flare ?? 0) * 0.4 * Math.max(0, 1 - off / 2.4) * wet
          if (shine + flare > 0.01) rim.add(o + px, shine, flare)
        }
      }
    }
  }
}

/** Projects a geographic point onto the unit sphere disc centered on `eye`. */
export function seenAt(eye: LookEye, at: At): { x: number; y: number; front: number } {
  const { right, up, front } = eyeBasis(eye)
  const [wx, wy, wz] = toward(at)
  return {
    x: wx * right[0] + wy * right[1] + wz * right[2],
    y: -(wx * up[0] + wy * up[1] + wz * up[2]),
    front: wx * front[0] + wy * front[1] + wz * front[2],
  }
}

/** Unprojects a point `(x, y)` on the unit sphere disc back to `(lat, lon)`, or null outside. */
export function atSpot(eye: LookEye, x: number, y: number): At | null {
  const flat = x * x + y * y
  if (flat >= 1) return null
  const z = Math.sqrt(1 - flat)
  const v = -y
  const { right, up, front } = eyeBasis(eye)
  const wx = x * right[0] + v * up[0] + z * front[0]
  const wy = x * right[1] + v * up[1] + z * front[1]
  const wz = x * right[2] + v * up[2] + z * front[2]
  return {
    lat: Math.asin(Math.max(-1, Math.min(1, wz))) / RAD,
    lon: Math.hypot(wx, wy) > 1e-9 ? turned(Math.atan2(wy, wx) / RAD) : turned(eye.lon),
  }
}
