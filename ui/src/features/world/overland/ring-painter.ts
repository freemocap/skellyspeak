import { DEG, KINDS, KM, LINE, RAD } from '../../../domain/world/land'
import { hash2, noise2 } from '../../../domain/world/noise'
import { noteRenderEvent, noteRenderScene } from '../../../platform/diagnostics/render-perf'
import { bytesIn, css, drawing, letGo, toCanvas } from '../art/canvas'
import { groundShadow } from '../art/furniture'
import { RAMPS, channels, color, type Color } from '../art/palette'
import { sprite, type Sprite } from '../art/pixels'
import { hushed, sunk, thicket } from '../art/thorns'
import { WOODS, footOf, groveAt, hillOf, isWest, mountainOn, plantsOf, treesIn } from './growth'
import { coming } from './motion'
import { GROUND, PH, PW, T, type Page } from './page'

/** Draws overland terrain with glowing ring borders, flowering/withered hedges,
 * pixel sparkles, trees, peaks, and sorted actors. */

export { T }

const pales = new WeakMap<Sprite, Sprite>()
const paleOf = (art: Sprite): Sprite => {
  const existing = pales.get(art)
  if (existing) return existing
  const made = hushed(art)
  pales.set(art, made)
  return made
}

interface Tuft {
  art: HTMLCanvasElement
  ax: number
  ay: number
  whole: HTMLCanvasElement
}

interface Hedge {
  art: HTMLCanvasElement[]
  ax: number
  ay: number
}

const PETALS = [RAMPS.pink, RAMPS.gold, RAMPS.white]
const SHAPES = 14
const DRY = [0, 0.35, 0.65, 0.9]

const browned = (art: Sprite, amount: number): Sprite =>
  amount === 0
    ? art
    : {
      ...art,
      data: art.data.map(t => {
        if (!t) return t
        const [r, g, b, a] = channels(t)
        const l = (r * 0.35 + g * 0.5 + b * 0.15) / 255
        const to = [58 + 143 * l, 42 + 126 * l, 51 + 68 * l]
        return (
          (a << 24)
          | (Math.round(b + (to[2] - b) * amount) << 16)
          | (Math.round(g + (to[1] - g) * amount) << 8)
          | Math.round(r + (to[0] - r) * amount)
        ) >>> 0
      }),
    }

const shades = new Map<number, HTMLCanvasElement>()
export function shadeOf(w: number): HTMLCanvasElement {
  const existing = shades.get(w)
  if (existing) return existing
  const made = toCanvas(groundShadow(w, Math.round(w * 0.3) + 2))
  shades.set(w, made)
  return made
}

const glowing = new Map<number, HTMLCanvasElement>()
/** Light that falls on the ground around a house, in three steps with rough edges. */
function glowOf(wide: number): HTMLCanvasElement {
  const existing = glowing.get(wide)
  if (existing) return existing
  const [width, height] = [wide, Math.round(wide * 0.62)]
  const art = sprite(width, height)
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
    const away = Math.hypot((x + 0.5) / width * 2 - 1, (y + 0.5) / height * 2 - 1)
    const level = Math.floor((1 - away) * 3.4 + BAYER[(y & 3) * 4 + (x & 3)])
    if (level > 0) art.data[y * width + x] = SHINE[Math.min(SHINE.length, level) - 1]
  }
  const made = toCanvas(art)
  glowing.set(wide, made)
  return made
}

let hedgesCache: Hedge[][] | null = null
/** From a sprig to a great thicket. */
let thornsCache: readonly [Tuft[], Tuft[], Tuft[]] | null = null

function getHedges(): Hedge[][] {
  if (hedgesCache) return hedgesCache
  hedgesCache = PETALS.map(p =>
    Array.from({ length: 9 }, (_, i) => {
      const t = thicket('low', i, p)
      return { art: DRY.map(d => toCanvas(browned(t.art, d))), ax: t.anchor.x, ay: t.anchor.y }
    }),
  )
  return hedgesCache
}

/** The brambles of the open land. They are what everything else stands in front of, so they are half sunk into
 * the dusk: a place, and whatever holds it, is always the brighter thing. */
function getThorns(): readonly [Tuft[], Tuft[], Tuft[]] {
  if (thornsCache) return thornsCache
  const build = (kind: 'sprig' | 'low' | 'high'): Tuft[] =>
    Array.from({ length: SHAPES }, (_, i) => {
      const t = thicket(kind, i)
      const art = toCanvas(sunk(t.art))
      const { art: whole, paint } = drawing(art.width, art.height)
      const s = shadeOf({ sprig: 13, low: 22, high: 40 }[kind])
      paint?.drawImage(s, t.anchor.x - (s.width >> 1) + 2, t.anchor.y - (s.height >> 1))
      paint?.drawImage(art, 0, 0)
      return { art, ax: t.anchor.x, ay: t.anchor.y, whole }
    })
  thornsCache = [build('sprig'), build('low'), build('high')]
  return thornsCache
}

export interface Bush {
  kind: 'bush'
  /** One of those that brambles may stand on: far enough apart for each to be seen as one. */
  apart: boolean
  /** From 0 to 1: the higher, the closer one has to be to see it. */
  part: number
  /** Which of the brambles it is, never the one that its neighbor is. */
  shape: number
  x: number
  y: number
  tx: number
  ty: number
  v: number
  roll: number
  thin: boolean
  /** How much of a thicket it is, from a sprig on. */
  size: 0 | 1 | 2
  /** How likely brambles are to stand there at all: they grow in thickets, with open land between them. */
  wild: number
  now: 0 | 1 | 2
  want: 0 | 1 | 2
  g: number
  gone?: boolean
}

export interface Standing {
  kind: 'stands'
  x: number
  y: number
  tx: number
  ty: number
  frames: HTMLCanvasElement[]
  pale: HTMLCanvasElement | null
  ax: number
  ay: number
  shade: number
  pace: number
  gone?: boolean
}

export function stands(
  art: Sprite | Sprite[],
  x: number,
  y: number,
  ax: number,
  ay: number,
  shade: number,
  pace = 0,
): Standing {
  const list = Array.isArray(art) ? art : [art]
  return {
    kind: 'stands',
    x,
    y,
    tx: x / T,
    ty: (y - 3) / T,
    frames: list.map(toCanvas),
    pale: toCanvas(paleOf(list[0])),
    ax,
    ay,
    shade,
    pace,
  }
}

export interface Actor {
  /** Where it stands, for whoever draws it elsewhere than on the map itself. */
  x?: number
  foot?: number
  /** Whatever is lower down is in front of it. */
  y: number
  draw: (paper: CanvasRenderingContext2D, cx: number, cy: number) => void
}

export interface Disc {
  x: number
  y: number
  r: number
  ring: number
}

export interface Light {
  /** Brightness in [0, 1]. */
  power: number
  flare: number
  /** Hedge dryness step 0..3. */
  dry: number
}

/** A round hole in whole pixels, and everything else on the paper. */
function holeAt(x: number, y: number, reach: number, width: number, height: number): { x: number; y: number; reach: number; inside: Path2D; around: Path2D } {
  const inside = new Path2D()
  for (let row = -reach; row < reach; row += 1) { const half = Math.round(Math.sqrt(reach * reach - (row + 0.5) ** 2)); inside.rect(x - half, y + row, half * 2, 1) }
  const around = new Path2D(inside)
  around.rect(0, 0, width, height)
  return { x, y, reach, inside, around }
}

/** Offscreen 1:1 art-pixel canvas pair. It only gets larger while somebody moves over the map, unless that would be much
 * more than there is to see. */
export class Stage {
  readonly canvas = document.createElement('canvas')
  readonly paper = this.canvas.getContext('2d')!
  readonly rimCanvas = document.createElement('canvas')
  readonly rimPaper = this.rimCanvas.getContext('2d')!
  readonly lit = document.createElement('canvas')
  readonly light = this.lit.getContext('2d')!
  rimImg!: ImageData
  over!: ImageData
  rimBuf!: Uint32Array
  top!: Uint32Array
  w = 0
  h = 0
  dirty: [number, number, number, number] | null = null
  rimDirty: [number, number, number, number] | null = null
  rimScene: RingScene | null = null
  rimLights: Light[] | null = null
  rimVersion = -1
  rimKey = ''

  get bytes(): number { return bytesIn(this.canvas, this.rimCanvas, this.lit) + this.w * this.h * 8 }
  /** Lets go of all of it until there is something to draw again. */
  rest(): void {
    if (this.w === 0) return
    this.w = this.h = 0
    letGo(this.canvas, this.rimCanvas, this.lit)
    this.rimScene = null
    this.rimLights = null
    this.rimVersion = -1
    this.rimKey = ''
    this.rimDirty = null
    Object.assign(this, { rimImg: null, over: null, rimBuf: null, top: null, dirty: null })
  }

  fit(w: number, h: number): void {
    if (w <= this.w && h <= this.h && this.w * this.h < w * h * ROOMY) return
    const [wide, tall] = [Math.max(this.w, w), Math.max(this.h, h)]
    ;[this.w, this.h] = wide * tall < w * h * ROOMY ? [wide, tall] : [w, h]
    this.dirty = null
    this.rimDirty = null
    this.rimKey = ''
    for (const c of [this.canvas, this.rimCanvas, this.lit]) {
      c.width = this.w
      c.height = this.h
    }
    this.rimImg = this.rimPaper.createImageData(this.w, this.h)
    this.over = this.light.createImageData(this.w, this.h)
    this.rimBuf = new Uint32Array(this.rimImg.data.buffer)
    this.top = new Uint32Array(this.over.data.buffer)
  }
}

/** How much more room than is needed there may be on something to draw on, before it is made anew. */
export const ROOMY = 2.6
const GLOW: readonly Color[] = [RAMPS.gold[3], RAMPS.gold[4], RAMPS.gold[5], color('ffffff')]
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(v => (v + 0.5) / 16)
const SHINE_MIN = -1.25
const SHINE_MAX = 2.3
const SHINE_STEPS = 256
const SHINE_SCALE = SHINE_STEPS / (SHINE_MAX - SHINE_MIN)
const SHINE_LUT = Float32Array.from({ length: SHINE_STEPS + 1 }, (_, i) => {
  const d = SHINE_MIN + (i / SHINE_STEPS) * (SHINE_MAX - SHINE_MIN)
  return Math.abs(d) < 0.1
    ? 1.25
    : d > 0
      ? d < 2.3 ? 0.86 * (1 - d / 2.3) ** 1.7 : 0
      : d > -1.25 ? 0.8 * (1 + d / 1.25) ** 1.5 : 0
})
const shine = (d: number): number =>
  d <= SHINE_MIN || d >= SHINE_MAX
    ? 0
    : Math.abs(d) < 0.1
      ? 1.25
      : SHINE_LUT[((d - SHINE_MIN) * SHINE_SCALE + 0.5) | 0]
const TINT = [0.3, 0.5, 0.68, 0.9] as const
/** Pre-alpha-packed gold rim colors so source-over compositing matches `blend(base, GLOW[i], TINT[i])` exactly. */
const GLOW_ALPHA = Uint32Array.from(GLOW, (g, i) => ((Math.round(TINT[i] * 255) << 24) | (g & 0x00ffffff)) >>> 0)
const SHINE: readonly Color[] = [color('ffb45a', 44), color('ffc46a', 84), color('ffd98c', 128)]

const WAVE_CSS = css(RAMPS.water[5])
const SPARK_WARM_CSS = css(color('ffd75e'))
const SPARK_BRIGHT_CSS = css(color('fff6cf'))
const SPARK_CORE_CSS = css(color('ffffff'))
const SPARK_HALO_CSS = css(color('ffe58a'))

export interface Plan {
  w: number
  h: number
  /** Which color each pixel has, and those colors on free land and under brambles (see `Page`). */
  tones: Uint16Array
  live: Uint32Array
  pale: Uint32Array
  wet: Uint8Array
  rag: Float32Array
  squeeze?: Float32Array
  things: (Bush | Standing)[]
  tall: number
  edge?: { thorns: number; hedge: number }
}

export class RingScene {
  readonly w: number
  readonly h: number
  readonly pw: number
  readonly ph: number
  lights: Light[] = []
  discs: Disc[] = []
  groundVersion = 0
  private readonly rows: (Bush | Standing)[][]
  private readonly S: Float32Array
  private readonly owner: Uint8Array
  private readonly mode: Uint8Array
  private readonly prevMode: Uint8Array
  private readonly stirring = new Set<Bush>()
  private rim: { x: number; y: number }[] = []
  /** Flat pairs [i, j, ...] of 8x8 blocks on the shimmering border (`mode === 2`). */
  private rimBlocks: number[] = []
  private readonly gw: number
  private readonly gh: number
  /** Pre-baked static terrain canvas (pale + live + static border edge), updated incrementally in `lay()`. */
  private baked: HTMLCanvasElement | null = null
  private bakedCtx: CanvasRenderingContext2D | null = null
  private bakedInit = false
  private bakedDirty = true

  constructor(readonly plan: Plan) {
    this.w = plan.w
    this.h = plan.h
    this.pw = plan.w * T
    this.ph = plan.h * T
    this.gw = plan.w * 2 + 1
    this.gh = plan.h * 2 + 1
    this.S = new Float32Array(this.gw * this.gh).fill(-99)
    this.owner = new Uint8Array(this.gw * this.gh)
    this.mode = new Uint8Array(plan.w * 2 * plan.h * 2)
    this.prevMode = new Uint8Array(plan.w * 2 * plan.h * 2).fill(255)
    this.rows = Array.from({ length: plan.h + 2 }, () => [])
    for (const t of plan.things) {
      this.rows[Math.max(0, Math.min(plan.h + 1, Math.floor(t.y / T)))].push(t)
    }
    for (const row of this.rows) row.sort((a, b) => a.y - b.y || a.x - b.x)
  }

  /** Its grids, baked ground canvas, and about 200 bytes for each thing that stands on it. */
  get bytes(): number { return this.S.byteLength + this.owner.byteLength + this.mode.byteLength + this.plan.wet.byteLength + bytesIn(this.baked) + this.plan.things.length * 200 }

  /** Releases the offscreen baked ground canvas when the map is not visible or evicted. */
  rest(): void {
    if (!this.baked) return
    letGo(this.baked)
    this.baked = null
    this.bakedCtx = null
    this.bakedInit = false
    this.bakedDirty = true
  }

  get isStirring(): boolean {
    return this.stirring.size > 0
  }

  at(x: number, y: number): number {
    const r = Math.max(0, Math.min(this.gh - 1, Math.round(y * 2)))
    const c = Math.max(0, Math.min(this.gw - 1, Math.round(x * 2)))
    return this.S[r * this.gw + c]
  }

  /** Whether brambles have the land at a tile. */
  covered(x: number, y: number): boolean {
    return x > 0 && y > 0 && x < this.w && y < this.h && !this.plan.wet[Math.floor(y) * this.w + Math.floor(x)] && this.at(x, y) < LINE
  }

  lightAt(x: number, y: number): Light | undefined {
    const r = Math.max(0, Math.min(this.gh - 1, Math.round(y * 2)))
    const c = Math.max(0, Math.min(this.gw - 1, Math.round(x * 2)))
    return this.lights[this.owner[r * this.gw + c]]
  }

  lay(discs: Disc[], lights: Light[], quick = false): void {
    this.discs = discs
    this.lights = lights
    this.groundVersion += 1
    const { S, owner, gw, gh, mode } = this
    const { rag, squeeze } = this.plan
    S.fill(-99)

    for (const d of discs) {
      if (d.r <= 0) continue
      const reach = d.r + 6
      const y0 = Math.max(0, Math.floor((d.y - reach) * 2))
      const y1 = Math.min(gh - 1, Math.ceil((d.y + reach) * 2))
      for (let j = y0; j <= y1; j += 1) {
        const k = squeeze ? squeeze[j] : 1
        const dy = j / 2 - d.y
        const x0 = Math.max(0, Math.floor((d.x - reach / k) * 2))
        const x1 = Math.min(gw - 1, Math.ceil((d.x + reach / k) * 2))
        for (let i = x0; i <= x1; i += 1) {
          const v = d.r - Math.hypot((i / 2 - d.x) * k, dy)
          const n = j * gw + i
          if (v > S[n]) {
            S[n] = v
            owner[n] = d.ring
          }
        }
      }
    }

    for (let n = 0; n < S.length; n += 1) if (S[n] > -90) S[n] += rag[n]

    this.rimBlocks = []
    for (let j = 0; j < gh - 1; j += 1) {
      const rowOff = j * (gw - 1)
      for (let i = 0; i < gw - 1; i += 1) {
        const n = j * gw + i
        const a = S[n]
        const b = S[n + 1]
        const c = S[n + gw]
        const d = S[n + gw + 1]
        const low = Math.min(a, b, c, d)
        const high = Math.max(a, b, c, d)
        const m = high < LINE - 1.4 ? 0 : low > LINE + 2.5 ? 1 : 2
        mode[rowOff + i] = m
        if (m === 2) this.rimBlocks.push(i, j)
      }
    }
    this.bakedDirty = true

    this.rim = []
    for (let y = 0; y < this.h; y += 1) {
      for (let x = 0; x < this.w; x += 1) {
        if (!this.plan.wet[y * this.w + x] && Math.abs(this.at(x + 0.5, y + 0.5) - LINE) <= 1) {
          this.rim.push({ x, y })
        }
      }
    }

    const { thorns, hedge } = this.plan.edge ?? { thorns: -1.55, hedge: 1.55 }
    for (const row of this.rows) {
      for (const b of row) {
        if (b.kind !== 'bush') continue
        const s = this.at(b.tx, b.ty)
        const south = Math.max(s, this.at(b.tx, b.ty - 1.5) - 0.2)
        b.want = s > 0.25 && s < hedge
          ? b.roll > 0.62 && !b.thin ? 2 : 0
          : south < thorns && b.apart && !b.thin && b.roll < b.wild ? 1 : 0
        if (quick) {
          b.now = b.want
          b.g = b.now ? 1 : 0
          this.stirring.delete(b)
        } else if (b.want !== b.now || (b.now && b.g < 1)) {
          this.stirring.add(b)
        }
      }
    }
  }

  clear(x: number, y: number, r: number): void {
    for (let j = Math.max(0, Math.floor(y - r)); j <= Math.min(this.h + 1, Math.ceil(y + r)); j += 1) {
      for (const t of this.rows[j]) {
        if (Math.hypot(t.x / T - x, t.y / T - y) < r) t.gone = true
      }
    }
  }

  tick(dt: number): void {
    for (const b of this.stirring) {
      if (b.want === b.now) {
        b.g = b.now ? Math.min(1, b.g + dt * 2.6) : 0
        if (b.g === 1 || !b.now) this.stirring.delete(b)
      } else if (b.now === 1 && b.want === 2) {
        b.now = 2
      } else {
        b.g -= dt * 2.6
        if (b.g <= 0) {
          b.g = 0
          b.now = b.want
        }
      }
    }
  }

  /** Bakes static pale/live terrain onto `this.baked` incrementally without retaining a permanent 6.5 MB ImageData buffer. */
  private ensureBaked(): void {
    if (!this.bakedDirty && this.baked) return
    this.bakedDirty = false
    const bakeStart = performance.now()
    if (!this.baked) {
      const canvas = document.createElement('canvas')
      canvas.width = this.pw
      canvas.height = this.ph
      this.baked = canvas
      this.bakedCtx = canvas.getContext('2d')
    }
    const { bakedCtx } = this
    if (!bakedCtx) return
    const { tones, live, pale } = this.plan
    const { S, mode, prevMode, gw, gh, pw } = this
    const blocksW = gw - 1, blocksH = gh - 1

    if (!this.bakedInit) {
      this.bakedInit = true
      const img = bakedCtx.createImageData(pw, this.ph)
      const out = new Uint32Array(img.data.buffer)
      for (let p = 0, len = pw * this.ph; p < len; p += 1) out[p] = pale[tones[p]]
      prevMode.fill(0)
      for (let j = 0; j < blocksH; j += 1) {
        const rowOff = j * blocksW
        for (let i = 0; i < blocksW; i += 1) {
          const m = mode[rowOff + i]
          if (m === 0) continue
          prevMode[rowOff + i] = m
          this.bakeBlock(i, j, m, out, pw, 0, 0, tones, live, pale, S, gw, pw)
        }
      }
      bakedCtx.putImageData(img, 0, 0)
      noteRenderScene({ rimBlocks: this.rimBlocks.length >> 1 })
      noteRenderEvent('ring_bake', { full: true, ms: Math.round((performance.now() - bakeStart) * 10) / 10, rimBlocks: this.rimBlocks.length >> 1 })
      return
    }

    let minI = blocksW, maxI = -1, minJ = blocksH, maxJ = -1
    for (let j = 0; j < blocksH; j += 1) {
      const rowOff = j * blocksW
      for (let i = 0; i < blocksW; i += 1) {
        const idx = rowOff + i
        const m = mode[idx]
        if (m === prevMode[idx] && m !== 2) continue
        if (i < minI) minI = i
        if (i > maxI) maxI = i
        if (j < minJ) minJ = j
        if (j > maxJ) maxJ = j
      }
    }
    if (maxI >= minI && maxJ >= minJ) {
      const ox = minI << 3, oy = minJ << 3
      const rw = (maxI - minI + 1) << 3, rh = (maxJ - minJ + 1) << 3
      const subImg = bakedCtx.createImageData(rw, rh)
      const subOut = new Uint32Array(subImg.data.buffer)
      for (let j = minJ; j <= maxJ; j += 1) {
        const rowOff = j * blocksW
        for (let i = minI; i <= maxI; i += 1) {
          const idx = rowOff + i
          const m = mode[idx]
          prevMode[idx] = m
          this.bakeBlock(i, j, m, subOut, rw, ox, oy, tones, live, pale, S, gw, pw)
        }
      }
      bakedCtx.putImageData(subImg, ox, oy)
      noteRenderScene({ rimBlocks: this.rimBlocks.length >> 1 })
    }
  }

  private bakeBlock(
    i: number,
    j: number,
    m: number,
    out: Uint32Array,
    outStride: number,
    ox: number,
    oy: number,
    tones: Uint16Array,
    live: Uint32Array,
    pale: Uint32Array,
    S: Float32Array,
    gw: number,
    pw: number,
  ): void {
    const x0 = i << 3, y0 = j << 3
    if (m === 0) {
      for (let dy = 0; dy < 8; dy += 1) {
        const srcRow = (y0 + dy) * pw + x0
        const dstRow = (y0 + dy - oy) * outStride + (x0 - ox)
        for (let dx = 0; dx < 8; dx += 1) out[dstRow + dx] = pale[tones[srcRow + dx]]
      }
    } else if (m === 1) {
      for (let dy = 0; dy < 8; dy += 1) {
        const srcRow = (y0 + dy) * pw + x0
        const dstRow = (y0 + dy - oy) * outStride + (x0 - ox)
        for (let dx = 0; dx < 8; dx += 1) out[dstRow + dx] = live[tones[srcRow + dx]]
      }
    } else {
      const n = j * gw + i
      const a = S[n], b = S[n + 1], c = S[n + gw], d2 = S[n + gw + 1]
      for (let dy = 0; dy < 8; dy += 1) {
        const wy = y0 + dy
        const v = dy * 0.125
        const srcRow = wy * pw + x0
        const dstRow = (wy - oy) * outStride + (x0 - ox)
        const dotRow = (wy & 3) * 4
        for (let dx = 0; dx < 8; dx += 1) {
          const u = dx * 0.125
          const s = (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d2 * u) * v
          const dots = BAYER[dotRow + ((x0 + dx) & 3)]
          out[dstRow + dx] = (s - LINE + (dots - 0.5) * 0.22 > 0 ? live : pale)[tones[srcRow + dx]]
        }
      }
    }
  }

  /** `xray` is where the brambles are seen through, around somebody who walks behind them: they stay where they
   * are. `share` is how many of them are shown, `glows` are the places, in tiles, that light the ground, and
   * `standing` is how much there is of everything that stands on it. */
  paint(stage: Stage, cx: number, cy: number, vw: number, vh: number, clock: number, actors: Actor[], { xray = null, share = 1, glows = [], standing = 1 }: { xray?: { x: number; y: number; reach: number } | null; share?: number; glows?: readonly { x: number; y: number; wide: number; much?: number }[]; standing?: number } = {}): void {
    const { paper, rimPaper, light, rimBuf, top } = stage
    const { wet } = this.plan
    const { S, owner, gw, pw, ph, lights } = this
    const stride = stage.w
    const thorns = getThorns()
    const hedges = getHedges()

    this.ensureBaked()

    const x0 = Math.max(0, -cx)
    const x1 = Math.min(vw, pw - cx)
    const y0 = Math.max(0, -cy)
    const y1 = Math.min(vh, ph - cy)

    if (x0 > 0 || y0 > 0 || x1 < vw || y1 < vh) paper.clearRect(0, 0, vw, vh)
    if (this.baked && x1 > x0 && y1 > y0) {
      paper.drawImage(this.baked, cx + x0, cy + y0, x1 - x0, y1 - y0, x0, y0, x1 - x0, y1 - y0)
    }

    const rimStep = this.rimBlocks.length === 0 || clock === 0 ? 0 : Math.floor(clock * 15)
    const rimKey = `${cx}|${cy}|${vw}|${vh}|${rimStep}`
    const rimCached = stage.rimScene === this
      && stage.rimLights === lights
      && stage.rimVersion === this.groundVersion
      && stage.rimKey === rimKey

    let lx0 = vw, ly0 = vh, lx1 = -1, ly1 = -1
    if (rimCached) {
      if (stage.rimDirty) {
        const [rx0, ry0, rx1, ry1] = stage.rimDirty
        paper.drawImage(stage.rimCanvas, rx0, ry0, rx1 - rx0 + 1, ry1 - ry0 + 1, rx0, ry0, rx1 - rx0 + 1, ry1 - ry0 + 1)
      }
      if (stage.dirty) { [lx0, ly0, lx1, ly1] = stage.dirty }
    } else {
      if (stage.rimDirty) {
        const [px0, py0, px1, py1] = stage.rimDirty
        for (let y = py0; y <= py1; y += 1) rimBuf.fill(0, y * stride + px0, y * stride + px1 + 1)
        rimPaper.clearRect(px0, py0, px1 - px0 + 1, py1 - py0 + 1)
      }
      stage.rimDirty = null
      if (stage.dirty) {
        const [px0, py0, px1, py1] = stage.dirty
        for (let y = py0; y <= py1; y += 1) top.fill(0, y * stride + px0, y * stride + px1 + 1)
        light.clearRect(px0, py0, px1 - px0 + 1, py1 - py0 + 1)
      }
      stage.dirty = null

      let rx0 = vw, ry0 = vh, rx1 = -1, ry1 = -1
      const blocks = this.rimBlocks
      if (blocks.length > 0 && x1 > x0 && y1 > y0) {
        const lightPowers = new Float32Array(lights.length)
        for (let li = 0; li < lights.length; li += 1) lightPowers[li] = 0.1 + 0.9 * lights[li].power ** 0.8
        const minI = (cx + x0) >> 3, maxI = (cx + x1 - 1) >> 3
        const minJ = (cy + y0) >> 3, maxJ = (cy + y1 - 1) >> 3

        for (let bi = 0; bi < blocks.length; bi += 2) {
          const i = blocks[bi], j = blocks[bi + 1]
          if (i < minI || i > maxI || j < minJ || j > maxJ) continue
          const n = j * gw + i
          const a = S[n], b = S[n + 1], c = S[n + gw], d2 = S[n + gw + 1]
          const ownerIdx = owner[n]
          const lit = lights[ownerIdx]
          const power = lit ? lightPowers[ownerIdx] : 0
          const flare = lit ? lit.flare : 0
          const bx0 = Math.max(x0, (i << 3) - cx), bx1 = Math.min(x1, ((i + 1) << 3) - cx)
          const by0 = Math.max(y0, (j << 3) - cy), by1 = Math.min(y1, ((j + 1) << 3) - cy)
          const water = wet[(j >> 1) * this.w + (i >> 1)] === 1

          for (let py = by0; py < by1; py += 1) {
            const wy = cy + py
            const v = (wy & 7) * 0.125
            const o = py * stride
            const dotRow = (wy & 3) * 4
            for (let px = bx0; px < bx1; px += 1) {
              const wx = cx + px
              const u = (wx & 7) * 0.125
              const s = (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d2 * u) * v
              const d = s - LINE
              if (d >= 2.4 || d <= -1.3) continue
              let l = shine(d) * power * (0.84 + 0.2 * Math.sin((wx + wy * 0.7) / 19 - clock * 2.4))
                + flare * 0.5 * Math.max(0, 1 - (d < 0 ? -d : d) / 2.2)
              if (water) l *= 0.34
              const dots = BAYER[dotRow + (wx & 3)]
              const level = Math.min(4, Math.floor(l * 4 + dots * 0.95))
              if (level > 0) {
                rimBuf[o + px] = GLOW_ALPHA[level - 1]
                if (px < rx0) rx0 = px
                if (px > rx1) rx1 = px
                if (py < ry0) ry0 = py
                if (py > ry1) ry1 = py
              }
              if (l > 0.12) {
                top[o + px] = ((Math.min(255, (l * 120 + 0.5) | 0) << 24) | 0x0062c8ff) >>> 0
                if (px < lx0) lx0 = px
                if (px > lx1) lx1 = px
                if (py < ly0) ly0 = py
                if (py > ly1) ly1 = py
              }
            }
          }
        }
      }

      if (rx1 >= rx0 && ry1 >= ry0) {
        const rw = rx1 - rx0 + 1, rh = ry1 - ry0 + 1
        rimPaper.putImageData(stage.rimImg, 0, 0, rx0, ry0, rw, rh)
        paper.drawImage(stage.rimCanvas, rx0, ry0, rw, rh, rx0, ry0, rw, rh)
        stage.rimDirty = [rx0, ry0, rx1, ry1]
      }
      if (lx1 >= lx0 && ly1 >= ly0) {
        light.putImageData(stage.over, 0, 0, lx0, ly0, lx1 - lx0 + 1, ly1 - ly0 + 1)
        stage.dirty = [lx0, ly0, lx1, ly1]
      }
      stage.rimScene = this
      stage.rimLights = lights
      stage.rimVersion = this.groundVersion
      stage.rimKey = rimKey
    }

    // Open-water crests
    paper.fillStyle = WAVE_CSS
    for (let ty = Math.max(0, cy >> 4); ty <= Math.min(this.h - 1, (cy + vh) >> 4); ty += 1) {
      for (let tx = Math.max(0, cx >> 4); tx <= Math.min(this.w - 1, (cx + vw) >> 4); tx += 1) {
        if (!wet[ty * this.w + tx] || hash2(tx, ty, 201) < 0.9) continue
        const turn = clock * 0.35 + hash2(tx, ty, 202) * 7
        const u = turn % 1
        const long = Math.round(Math.sin(u * Math.PI) * 7)
        if (long > 1) paper.fillRect(tx * T - cx + 8 - (long >> 1) + Math.round(u * 5), ty * T - cy + 8, long, 1)
      }
    }

    for (const { x, y, wide, much = 1 } of glows) {
      const [gx, gy] = [Math.round(x * T - cx), Math.round(y * T - cy)]
      if (gx < -wide || gy < -wide || gx > vw + wide || gy > vh + wide) continue
      const art = glowOf(wide)
      paper.globalAlpha = much * standing
      paper.drawImage(art, gx - (art.width >> 1), gy - (art.height >> 1) - 2)
    }
    paper.globalAlpha = 1

    const hole = xray && holeAt(Math.round(xray.x - cx), Math.round(xray.y - cy), xray.reach, vw, vh)
    /** Puts a bramble there, or what is left of it where it is seen through. */
    const grow = (art: HTMLCanvasElement, x: number, y: number) => {
      if (!hole || x > hole.x + hole.reach || x + art.width < hole.x - hole.reach || y > hole.y + hole.reach || y + art.height < hole.y - hole.reach) { paper.drawImage(art, x, y); return }
      for (const [cut, shows] of [[hole.around, 1], [hole.inside, 0.2]] as const) {
        paper.save()
        paper.clip(cut, 'evenodd')
        paper.globalAlpha = shows
        paper.drawImage(art, x, y)
        paper.restore()
      }
    }
    const from = Math.max(0, (cy >> 4) - 1)
    const to = Math.min(this.rows.length - 1, ((cy + vh) >> 4) + this.plan.tall)
    const left = cx - 70
    const right = cx + vw + 70
    actors.sort((a, b) => a.y - b.y)
    let next = 0
    while (next < actors.length && actors[next].y < from * T) actors[next++].draw(paper, cx, cy)

    for (let r = from; r <= to; r += 1) {
      for (const t of this.rows[r]) {
        while (next < actors.length && actors[next].y <= t.y) actors[next++].draw(paper, cx, cy)
        if (t.x < left || t.x > right || t.gone) continue
        if (t.kind === 'bush') {
          if (!t.now || t.g <= 0) continue
          const x = Math.round(t.x - cx)
          const y = Math.round(t.y - cy)
          let art: HTMLCanvasElement
          let ax: number
          let ay: number
          let grown = t.g
          if (t.now === 1) {
            // The closer one comes, the more of them grow out of the ground. None of them is there all of a sudden.
            grown = Math.min(grown, standing, coming(share, t.part * 0.86, t.part * 0.86 + 0.14))
            if (grown <= 0) continue
            const k = thorns[t.size][t.shape]
            if (grown >= 1) {
              grow(k.whole, x - k.ax, y - k.ay)
              continue
            }
            art = k.art
            ax = k.ax
            ay = k.ay
          } else {
            const k = hedges[t.v % 3][(t.v >> 2) % 9]
            art = k.art[this.lightAt(t.tx, t.ty)?.dry ?? 0]
            ax = k.ax
            ay = k.ay
          }
          const s = shadeOf(t.now === 1 ? [13, 22, 40][t.size] : 22)
          paper.globalAlpha = Math.min(1, grown * 2)
          paper.drawImage(s, x - (s.width >> 1) + 2, y - (s.height >> 1))
          const h = grown >= 1 ? art.height : Math.round(art.height * grown)
          if (h > 0) paper.drawImage(art, 0, 0, art.width, h, x - ax, y - ay + art.height - h, art.width, h)
          paper.globalAlpha = 1
        } else if (standing > 0) {
          const x = Math.round(t.x - cx)
          const y = Math.round(t.y - cy)
          const open = this.at(t.tx, t.ty) > LINE
          paper.globalAlpha = standing
          if (t.shade) {
            const s = shadeOf(t.shade)
            paper.drawImage(s, x - (s.width >> 1) + 2, y - (s.height >> 1))
          }
          paper.drawImage(
            open || !t.pale ? t.frames[t.pace ? Math.floor(clock * t.pace + t.x) % t.frames.length : 0] : t.pale,
            x - t.ax,
            y - t.ay,
          )
          paper.globalAlpha = 1
        }
      }
    }
    while (next < actors.length) actors[next++].draw(paper, cx, cy)

    if (lx1 >= lx0 && ly1 >= ly0) {
      const lw = lx1 - lx0 + 1, lh = ly1 - ly0 + 1
      paper.globalCompositeOperation = 'lighter'
      paper.drawImage(stage.lit, lx0, ly0, lw, lh, lx0, ly0, lw, lh)
      paper.globalCompositeOperation = 'source-over'
    }

    this.sparks(clock, cx / T, cy / T, (cx + vw) / T, (cy + vh) / T, (x, y, up, size, tone) => spark(paper, Math.round(x * T - cx), Math.round(y * T - cy - up), size, tone))
  }

  /** The sparks that rise from the glowing edge in a part of the map: where each is, in tiles, and how far above that. */
  sparks(clock: number, left: number, top: number, right: number, bottom: number, draw: (x: number, y: number, up: number, size: number, tone: string) => void): void {
    for (const { x: tx, y: ty } of this.rim) {
      if (tx < left - 1 || ty < top - 1 || tx > right || ty > bottom + 1) continue
      const lit = this.lightAt(tx + 0.5, ty + 0.5)
      if (!lit) continue
      for (let n = 0; n < 2; n += 1) {
        const span = 1.3 + hash2(tx, ty, 70 + n) * 1.1
        const turn = clock / span + hash2(tx, ty, 80 + n) * 9
        const round = Math.floor(turn)
        const u = turn - round
        if (hash2(tx, ty * 7 + n, round) > (0.1 + 0.9 * lit.power ** 0.8) * 0.95 + lit.flare) continue
        let bx = 0
        let by = 0
        let least = 9
        for (let q = 0; q < 4; q += 1) {
          const x = tx + hash2(tx + q, ty, round + 90 + n)
          const y = ty + hash2(tx, ty + q, round + 95 + n)
          const d = Math.abs(this.at(x, y) - LINE)
          if (d < least) {
            least = d
            bx = x
            by = y
          }
        }
        if (least < 0.45) {
          draw(
            bx,
            by,
            2 + u * 13,
            u < 0.15 || u > 0.85 ? 0 : u < 0.3 || u > 0.65 ? 1 : 2 + (hash2(tx, ty, round) > 0.6 ? 1 : 0),
            u > 0.7 ? SPARK_WARM_CSS : SPARK_BRIGHT_CSS,
          )
        }
      }
    }
  }
}

export function spark(paper: CanvasRenderingContext2D, x: number, y: number, size: number, tone: string): void {
  paper.fillStyle = tone
  paper.fillRect(x, y, 1, 1)
  if (size > 0) {
    paper.fillRect(x - 1, y, 3, 1)
    paper.fillRect(x, y - 1, 1, 3)
  }
  if (size > 1) {
    paper.fillStyle = SPARK_CORE_CSS
    paper.fillRect(x - 2, y, 5, 1)
    paper.fillRect(x, y - 2, 1, 5)
  }
  if (size > 2) {
    paper.fillStyle = SPARK_HALO_CSS
    paper.fillRect(x - 3, y, 1, 1)
    paper.fillRect(x + 3, y, 1, 1)
    paper.fillRect(x, y - 3, 1, 1)
    paper.fillRect(x, y + 3, 1, 1)
  }
}

// --- Populating flora, peaks and bushes on a map page ---
/** `places` are in tiles, with half of how wide each of them is. */
export function sceneOfPage(page: Page, places: readonly { x: number; y: number; wide?: number }[]): RingScene {
  const { at, ground, kind, high } = page
  const things: (Bush | Standing)[] = []
  const near = new Uint8Array(PW * PH)
  const west = isWest(at.lon)

  for (const p of places) {
    // The larger a place, the more room there is around it.
    const half = p.wide ?? 1
    const [aside, over] = [half + 1.7, 1.9 + half * 0.35]
    for (let y = Math.floor(p.y - over) - 1; y <= p.y + over + 1; y += 1) {
      for (let x = Math.floor(p.x - aside) - 1; x <= p.x + aside + 1; x += 1) {
        if (x >= 0 && y >= 0 && x < PW && y < PH) {
          const d = Math.hypot((x + 0.5 - p.x) / aside, (y + 0.9 - p.y) / over)
          if (d < 1) near[y * PW + x] = Math.max(near[y * PW + x], d < 0.84 ? 2 : 1)
        }
      }
    }
  }

  const trail = (x: number, y: number) => x >= 0 && y >= 0 && x < PW && y < PH && ground[y * PW + x] === GROUND.trail

  for (let y = 0; y < PH; y += 1) {
    for (let x = 0; x < PW; x += 1) {
      const n = y * PW + x
      if (ground[n] === GROUND.sea) continue
      const X = x + at.from
      const Y = y + at.row * 777
      const c = hash2(X, Y, 61)
      const { x: px, y: py } = footOf(x, y, X, Y)
      const [row, column] = [Y >> 1, Math.floor((X + ((Y >> 1) & 1)) / 3)]

      const wild = noise2(X / 9, Y / 7, 71)
      const size = wild > 0.68 && hash2(X, Y, 67) < 0.4 ? 2 : wild > 0.5 || hash2(X, Y, 67) > 0.86 ? 1 : 0
      things.push({
        kind: 'bush',
        apart: Y % 2 === 0 && (X + ((Y >> 1) & 1)) % 3 === 0,
        part: hash2(X, Y, 65),
        shape: (((column * 3 + Math.floor(hash2(row, 0, 66) * SHAPES)) % SHAPES) + SHAPES) % SHAPES,
        x: px,
        y: py + 4,
        tx: x + 0.5,
        ty: y + 0.8,
        v: Math.floor(c * 9000),
        roll: hash2(X, Y, 62),
        thin: trail(x, y) || near[n] > 1,
        size,
        wild: wild > 0.68 ? 0.9 : wild > 0.5 ? 0.62 : wild > 0.38 ? 0.26 : 0.1,
        now: 0,
        want: 0,
        g: 0,
      })

      if (
        ground[n] !== GROUND.land
        || near[n]
        || trail(x, y)
        || trail(x + 1, y)
        || trail(x - 1, y)
        || trail(x, y + 1)
        || trail(x, y - 1)
      ) {
        continue
      }

      const landKind = KINDS[kind[n]], up = high[n] / 100
      const hill = mountainOn(landKind, up, x, y, X, Y)
      if (hill) {
        const { art, ax, ay } = hillOf(hill)
        things.push(stands(art, hill.x, hill.y, ax, ay, 0))
      } else if (c < (groveAt(X, Y) > 0.55 ? WOODS[landKind].grove : WOODS[landKind].open)) {
        const list = treesIn(landKind, west)
        const { art, ax, ay } = plantsOf(list[Math.floor(hash2(X, Y, 63) * list.length)])[Math.floor(hash2(X, Y, 64) * 4)]
        things.push(stands(art, px, py, ax, ay, 13))
      }
    }
  }

  const cos = Math.cos(at.lat * RAD)
  const squeeze = Float32Array.from({ length: PH * 2 + 1 }, (_, j) =>
    Math.max(0.02, Math.cos(Math.max(-89, Math.min(89, at.lat - (j / 2 - PH / 2) * KM / DEG)) * RAD)) / cos,
  )

  return new RingScene({
    w: PW,
    h: PH,
    tones: page.tones,
    live: page.live,
    pale: page.pale,
    wet: Uint8Array.from(ground, g => (g === GROUND.sea ? 1 : 0)),
    rag: page.rag,
    squeeze,
    things,
    tall: 4,
  })
}
