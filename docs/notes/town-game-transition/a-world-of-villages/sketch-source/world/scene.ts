import { hash2 } from '@domain/noise'
import { RAMPS, channels, color, type Color } from '@art/palette'
import { toCanvas } from '@art/canvas'
import type { Sprite } from '@art/pixels'
import { hushed, thicket } from '@art/thorns'
import { groundShadow } from '@art/furniture'

/** Throwaway: draws land with a ring on it, whether that is a page of the map or a piece of wilderness. The same light runs
 * along the edge of both. */
export const T = 16
/** Where the light runs, in tiles from the edge of the free land. */
export const LINE = -.35
const canvasOf = (art: Sprite) => toCanvas(art)
const pales = new WeakMap<Sprite, Sprite>(), paleOf = (art: Sprite) => { const p = pales.get(art) ?? hushed(art); pales.set(art, p); return p }

// --- Thorns, and the hedge they turn into -------------------------------------------------------------------------
interface Tuft { art: HTMLCanvasElement; ax: number; ay: number; /** With the shade under it. */ whole: HTMLCanvasElement }
interface Hedge { art: HTMLCanvasElement[]; ax: number; ay: number }
const PETALS = [RAMPS.pink, RAMPS.gold, RAMPS.white], DRY = [0, .35, .65, .9]
const browned = (art: Sprite, amount: number): Sprite => amount === 0 ? art : { ...art, data: art.data.map(t => { if (!t) return t; const [r, g, b, a] = channels(t), l = (r * .35 + g * .5 + b * .15) / 255, to = [58 + 143 * l, 42 + 126 * l, 51 + 68 * l]; return ((a << 24) | (Math.round(b + (to[2] - b) * amount) << 16) | (Math.round(g + (to[1] - g) * amount) << 8) | Math.round(r + (to[0] - r) * amount)) >>> 0 }) }
const HEDGES: Hedge[][] = PETALS.map(p => Array.from({ length: 9 }, (_, i) => { const t = thicket('low', i, p); return { art: DRY.map(d => canvasOf(browned(t.art, d))), ax: t.anchor.x, ay: t.anchor.y } }))
const shades = new Map<number, HTMLCanvasElement>()
export const shadeOf = (w: number) => { const k = shades.get(w) ?? canvasOf(groundShadow(w, Math.round(w * .3) + 2)); shades.set(w, k); return k }

const tufts = (kind: 'low' | 'high'): Tuft[] => Array.from({ length: 9 }, (_, i) => { const t = thicket(kind, i), art = canvasOf(t.art), whole = document.createElement('canvas'), s = shadeOf(kind === 'high' ? 40 : 22); whole.width = art.width; whole.height = art.height; const p = whole.getContext('2d')!; p.drawImage(s, t.anchor.x - (s.width >> 1) + 2, t.anchor.y - (s.height >> 1)); p.drawImage(art, 0, 0); return { art, ax: t.anchor.x, ay: t.anchor.y, whole } })
const THORNS = { low: tufts('low'), high: tufts('high') }

export interface Bush { kind: 'bush'; x: number; y: number; tx: number; ty: number; v: number; roll: number; /** Keeps the way or a face clear. */ thin: boolean; high: boolean; /** 0 nothing, 1 thorns, 2 in flower. */ now: 0 | 1 | 2; want: 0 | 1 | 2; g: number; /** Something else stands there now. */ gone?: boolean }
export interface Standing { kind: 'stands'; x: number; y: number; tx: number; ty: number; frames: HTMLCanvasElement[]; pale: HTMLCanvasElement | null; ax: number; ay: number; shade: number; /** How fast its pictures change, a second. */ pace: number; gone?: boolean }
export const stands = (art: Sprite | Sprite[], x: number, y: number, ax: number, ay: number, shade: number, pace = 0): Standing => { const list = Array.isArray(art) ? art : [art]; return { kind: 'stands', x, y, tx: x / T, ty: (y - 3) / T, frames: list.map(canvasOf), pale: canvasOf(paleOf(list[0])), ax, ay, shade, pace } }
/** Anything that moves or changes, drawn among the rest by where its feet are. */
export interface Actor { y: number; draw: (paper: CanvasRenderingContext2D, cx: number, cy: number) => void }
export interface Disc { x: number; y: number; r: number; ring: number }
export interface Light { /** How bright, from 0 to 1. */ power: number; flare: number; /** How dried up the hedge is, 0 to 3. */ dry: number }

/** The canvases a scene is drawn on, one pixel to a pixel of the art. They only grow. */
export class Stage {
  readonly canvas = document.createElement('canvas'); readonly paper = this.canvas.getContext('2d')!
  readonly lit = document.createElement('canvas'); readonly light = this.lit.getContext('2d')!
  ground!: ImageData; over!: ImageData; out!: Uint32Array; top!: Uint32Array; w = 0; h = 0; dirty: [number, number] | null = null
  fit(w: number, h: number): void {
    if (w <= this.w && h <= this.h) return; this.w = Math.max(this.w, w); this.h = Math.max(this.h, h); this.dirty = null
    for (const c of [this.canvas, this.lit]) { c.width = this.w; c.height = this.h } this.ground = this.paper.createImageData(this.w, this.h); this.over = this.light.createImageData(this.w, this.h); this.out = new Uint32Array(this.ground.data.buffer); this.top = new Uint32Array(this.over.data.buffer)
  }
}

const GLOW: Color[] = [RAMPS.gold[3], RAMPS.gold[4], RAMPS.gold[5], color('ffffff')], BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(v => (v + .5) / 16)
const shine = (d: number): number => Math.abs(d) < .1 ? 1.25 : d > 0 ? d < 2.3 ? .86 * (1 - d / 2.3) ** 1.7 : 0 : d > -1.25 ? .8 * (1 + d / 1.25) ** 1.5 : 0
const TINT = [.3, .5, .68, .9]

export interface Plan { w: number; h: number; live: Uint32Array; pale: Uint32Array; /** 1 where there is water, by tile. */ wet: Uint8Array; /** Half tiles: how far the edge is moved here. */ rag: Float32Array; /** How much narrower the land is drawn on each half row. */ squeeze?: Float32Array; things: (Bush | Standing)[]; /** Rows below the picture that can still reach into it. */ tall: number; /** How close to the edge thorns stand, and how far in the hedge. */ edge?: { thorns: number; hedge: number } }
export class Scene {
  readonly w: number; readonly h: number; readonly pw: number; readonly ph: number; lights: Light[] = []; discs: Disc[] = []
  private readonly rows: (Bush | Standing)[][]; private readonly S: Float32Array; private readonly owner: Uint8Array; private readonly mode: Uint8Array; private readonly stirring = new Set<Bush>(); private rim: { x: number; y: number }[] = []; private readonly gw: number; private readonly gh: number
  constructor(readonly plan: Plan) {
    this.w = plan.w; this.h = plan.h; this.pw = plan.w * T; this.ph = plan.h * T; this.gw = plan.w * 2 + 1; this.gh = plan.h * 2 + 1
    this.S = new Float32Array(this.gw * this.gh).fill(-99); this.owner = new Uint8Array(this.gw * this.gh); this.mode = new Uint8Array(plan.w * 2 * plan.h * 2)
    this.rows = Array.from({ length: plan.h + 2 }, () => []); for (const t of plan.things) this.rows[Math.max(0, Math.min(plan.h + 1, Math.floor(t.y / T)))].push(t); for (const row of this.rows) row.sort((a, b) => a.y - b.y || a.x - b.x)
  }
  /** How far inside free land a point is, in tiles. */
  at(x: number, y: number): number { return this.S[Math.max(0, Math.min(this.gh - 1, Math.round(y * 2))) * this.gw + Math.max(0, Math.min(this.gw - 1, Math.round(x * 2)))] }
  lightAt(x: number, y: number): Light | undefined { return this.lights[this.owner[Math.max(0, Math.min(this.gh - 1, Math.round(y * 2))) * this.gw + Math.max(0, Math.min(this.gw - 1, Math.round(x * 2)))]] }
  /** Who holds which land. Only the land around each of them is looked at. */
  lay(discs: Disc[], lights: Light[], quick = false): void {
    this.discs = discs; this.lights = lights; const { S, owner, gw, gh, mode } = this, { rag, squeeze } = this.plan; S.fill(-99)
    for (const d of discs) {
      if (d.r <= 0) continue; const reach = d.r + 6, y0 = Math.max(0, Math.floor((d.y - reach) * 2)), y1 = Math.min(gh - 1, Math.ceil((d.y + reach) * 2))
      for (let j = y0; j <= y1; j++) { const k = squeeze ? squeeze[j] : 1, dy = j / 2 - d.y, x0 = Math.max(0, Math.floor((d.x - reach / k) * 2)), x1 = Math.min(gw - 1, Math.ceil((d.x + reach / k) * 2)); for (let i = x0; i <= x1; i++) { const v = d.r - Math.hypot((i / 2 - d.x) * k, dy), n = j * gw + i; if (v > S[n]) { S[n] = v; owner[n] = d.ring } } }
    }
    for (let n = 0; n < S.length; n++) if (S[n] > -90) S[n] += rag[n]
    for (let j = 0; j < gh - 1; j++) for (let i = 0; i < gw - 1; i++) { const n = j * gw + i, a = S[n], b = S[n + 1], c = S[n + gw], d = S[n + gw + 1], low = Math.min(a, b, c, d), high = Math.max(a, b, c, d); mode[j * (gw - 1) + i] = high < LINE - 1.4 ? 0 : low > LINE + 2.5 ? 1 : 2 }
    this.rim = []; for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) if (!this.plan.wet[y * this.w + x] && Math.abs(this.at(x + .5, y + .5) - LINE) <= 1) this.rim.push({ x, y })
    const { thorns, hedge } = this.plan.edge ?? { thorns: -1.55, hedge: 1.55 }
    for (const row of this.rows) for (const b of row) if (b.kind === 'bush') {
      const s = this.at(b.tx, b.ty), south = Math.max(s, this.at(b.tx, b.ty - 1.5) - .2)
      b.want = s > .25 && s < hedge ? b.roll > .16 && !b.thin ? 2 : 0 : south < thorns && b.roll > (b.thin ? .82 : .36) ? 1 : 0
      if (quick) { b.now = b.want; b.g = b.now ? 1 : 0; this.stirring.delete(b) } else if (b.want !== b.now || (b.now && b.g < 1)) this.stirring.add(b)
    }
  }
  /** Makes room for something new, in tiles around a point. */
  clear(x: number, y: number, r: number): void { for (let j = Math.max(0, Math.floor(y - r)); j <= Math.min(this.h + 1, Math.ceil(y + r)); j++) for (const t of this.rows[j]) if (Math.hypot(t.x / T - x, t.y / T - y) < r) t.gone = true }
  tick(dt: number): void { for (const b of this.stirring) { if (b.want === b.now) { b.g = b.now ? Math.min(1, b.g + dt * 2.6) : 0; if (b.g === 1 || !b.now) this.stirring.delete(b) } else if (b.now === 1 && b.want === 2) b.now = 2; else { b.g -= dt * 2.6; if (b.g <= 0) { b.g = 0; b.now = b.want } } } }

  /** Draws what can be seen from (cx, cy) on. Beyond the land it leaves the canvas clear, for whatever lies behind it. */
  paint(stage: Stage, cx: number, cy: number, vw: number, vh: number, clock: number, actors: Actor[]): void {
    const { paper, light, out, top } = stage, { live, pale, wet } = this.plan, { S, owner, mode, gw, pw, ph, lights } = this, stride = stage.w
    if (stage.dirty) { top.fill(0, stage.dirty[0] * stride, (stage.dirty[1] + 1) * stride); light.clearRect(0, stage.dirty[0], stride, stage.dirty[1] - stage.dirty[0] + 1) } stage.dirty = null
    const x0 = Math.max(0, -cx), x1 = Math.min(vw, pw - cx), y0 = Math.max(0, -cy), y1 = Math.min(vh, ph - cy); let first = -1, last = -1
    for (let py = 0; py < vh; py++) {
      const o = py * stride; if (py < y0 || py >= y1 || x1 <= x0) { out.fill(0, o, o + vw); continue } if (x0 > 0) out.fill(0, o, o + x0); if (x1 < vw) out.fill(0, o + x1, o + vw)
      const wy = cy + py, j = wy >> 3, v = (wy & 7) / 8, base = wy * pw + cx, row = j * (gw - 1), dotRow = (wy & 3) * 4
      for (let px = x0; px < x1;) {
        const i = (cx + px) >> 3, m = mode[row + i], e = Math.min(x1, ((i + 1) << 3) - cx)
        if (m === 0) { for (; px < e; px++) out[o + px] = pale[base + px] } else if (m === 1) { for (; px < e; px++) out[o + px] = live[base + px] } else {
          const n = j * gw + i, a = S[n], b = S[n + 1], c = S[n + gw], d2 = S[n + gw + 1], lit = lights[owner[n]], power = lit ? .1 + .9 * lit.power ** .8 : 0, flare = lit ? lit.flare : 0
          for (; px < e; px++) {
            const wx = cx + px, u = (wx & 7) / 8, s = (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d2 * u) * v, dots = BAYER[dotRow + (wx & 3)], water = wet[(wy >> 4) * this.w + (wx >> 4)] === 1, d = s - LINE
            let tone = d + (dots - .5) * .22 > 0 ? live[base + px] : pale[base + px]
            if (d < 2.4 && d > -1.3) {
              let l = shine(d) * power * (.84 + .2 * Math.sin((wx + wy * .7) / 19 - clock * 2.4)) + flare * .5 * Math.max(0, 1 - Math.abs(d) / 2.2); if (water) l *= .34
              const level = Math.min(4, Math.floor(l * 4 + dots * .95))
              if (level > 0) { const g = GLOW[level - 1], k = TINT[level - 1], r0 = tone & 255, g0 = (tone >>> 8) & 255, b0 = (tone >>> 16) & 255; tone = (0xff000000 | (Math.round(b0 + (((g >>> 16) & 255) - b0) * k) << 16) | (Math.round(g0 + (((g >>> 8) & 255) - g0) * k) << 8) | Math.round(r0 + ((g & 255) - r0) * k)) >>> 0 }
              if (l > .12) { top[o + px] = ((Math.min(255, Math.round(l * 120)) << 24) | 0x0062c8ff) >>> 0; if (first < 0) first = py; last = py }
            }
            out[o + px] = tone
          }
        }
      }
    }
    paper.putImageData(stage.ground, 0, 0, 0, 0, vw, vh); if (first >= 0) { light.putImageData(stage.over, 0, 0, 0, first, vw, last - first + 1); stage.dirty = [first, last] }
    // A few crests that come and go, on open water.
    paper.fillStyle = '#baeaf1'
    for (let ty = Math.max(0, cy >> 4); ty <= Math.min(this.h - 1, (cy + vh) >> 4); ty++) for (let tx = Math.max(0, cx >> 4); tx <= Math.min(this.w - 1, (cx + vw) >> 4); tx++) { if (!wet[ty * this.w + tx] || hash2(tx, ty, 201) < .9) continue; const turn = clock * .35 + hash2(tx, ty, 202) * 7, u = turn % 1, long = Math.round(Math.sin(u * Math.PI) * 7); if (long > 1) paper.fillRect(tx * T - cx + 8 - (long >> 1) + Math.round(u * 5), ty * T - cy + 8, long, 1) }

    const from = Math.max(0, (cy >> 4) - 1), to = Math.min(this.rows.length - 1, ((cy + vh) >> 4) + this.plan.tall), left = cx - 70, right = cx + vw + 70; actors.sort((a, b) => a.y - b.y); let next = 0
    while (next < actors.length && actors[next].y < from * T) actors[next++].draw(paper, cx, cy)
    for (let r = from; r <= to; r++) for (const t of this.rows[r]) {
      while (next < actors.length && actors[next].y <= t.y) actors[next++].draw(paper, cx, cy)
      if (t.x < left || t.x > right || t.gone) continue
      if (t.kind === 'bush') {
        if (!t.now || t.g <= 0) continue
        const x = Math.round(t.x - cx), y = Math.round(t.y - cy); let art: HTMLCanvasElement, ax: number, ay: number
        if (t.now === 1) { const k = (t.high ? THORNS.high : THORNS.low)[t.v % 9]; if (t.g >= 1) { paper.drawImage(k.whole, x - k.ax, y - k.ay); continue } art = k.art; ax = k.ax; ay = k.ay } else { const k = HEDGES[t.v % 3][(t.v >> 2) % 9]; art = k.art[this.lightAt(t.tx, t.ty)?.dry ?? 0]; ax = k.ax; ay = k.ay }
        const s = shadeOf(t.high ? 40 : 22); paper.drawImage(s, x - (s.width >> 1) + 2, y - (s.height >> 1)); const h = t.g >= 1 ? art.height : Math.round(art.height * t.g); if (h > 0) paper.drawImage(art, 0, 0, art.width, h, x - ax, y - ay + art.height - h, art.width, h)
      } else {
        const x = Math.round(t.x - cx), y = Math.round(t.y - cy), open = this.at(t.tx, t.ty) > LINE; if (t.shade) { const s = shadeOf(t.shade); paper.drawImage(s, x - (s.width >> 1) + 2, y - (s.height >> 1)) }
        paper.drawImage(open || !t.pale ? t.frames[t.pace ? Math.floor(clock * t.pace + t.x) % t.frames.length : 0] : t.pale, x - t.ax, y - t.ay)
      }
    }
    while (next < actors.length) actors[next++].draw(paper, cx, cy)
    if (first >= 0) { paper.globalCompositeOperation = 'lighter'; paper.drawImage(stage.lit, 0, first, vw, last - first + 1, 0, first, vw, last - first + 1); paper.globalCompositeOperation = 'source-over' }

    // Sparks rise from the line and go out again; each time around they start somewhere else.
    for (const { x: tx, y: ty } of this.rim) {
      const sx = tx * T - cx, sy = ty * T - cy; if (sx < -T || sy < -T || sx > vw || sy > vh + T) continue; const lit = this.lightAt(tx + .5, ty + .5); if (!lit) continue
      for (let n = 0; n < 2; n++) {
        const span = 1.3 + hash2(tx, ty, 70 + n) * 1.1, turn = clock / span + hash2(tx, ty, 80 + n) * 9, round = Math.floor(turn), u = turn - round; if (hash2(tx, ty * 7 + n, round) > (.1 + .9 * lit.power ** .8) * .95 + lit.flare) continue
        let bx = 0, by = 0, least = 9; for (let q = 0; q < 4; q++) { const x = tx + hash2(tx + q, ty, round + 90 + n), y = ty + hash2(tx, ty + q, round + 95 + n), d = Math.abs(this.at(x, y) - LINE); if (d < least) { least = d; bx = x; by = y } }
        if (least < .45) spark(paper, Math.round(bx * T - cx), Math.round(by * T - cy - 2 - u * 13), u < .15 || u > .85 ? 0 : u < .3 || u > .65 ? 1 : 2 + (hash2(tx, ty, round) > .6 ? 1 : 0), u > .7 ? '#ffd75e' : '#fff6cf')
      }
    }
  }
}
export function spark(paper: CanvasRenderingContext2D, x: number, y: number, size: number, tone: string): void {
  paper.fillStyle = tone; paper.fillRect(x, y, 1, 1); if (size > 0) { paper.fillRect(x - 1, y, 3, 1); paper.fillRect(x, y - 1, 1, 3) }
  if (size > 1) { paper.fillStyle = '#fff'; paper.fillRect(x - 2, y, 5, 1); paper.fillRect(x, y - 2, 1, 5) } if (size > 2) { paper.fillStyle = '#ffe58a'; paper.fillRect(x - 3, y, 1, 1); paper.fillRect(x + 3, y, 1, 1); paper.fillRect(x, y - 3, 1, 1); paper.fillRect(x, y + 3, 1, 1) }
}
