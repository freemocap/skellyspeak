import { MIDDLE, WIDE, lineAt, onSheet } from '../../../domain/world/flat'
import { GH, GW, type Globe } from '../../../domain/world/globe-grid'
import { DEG, sidesAt, type At } from '../../../domain/world/land'
import { babel } from '../../../domain/world/tongues'
import { bytesIn } from '../art/canvas'
import { RAMPS, type Color } from '../art/palette'
import { dotOf } from './babel-inks'
import { BAYER, BRAMBLE, LAND, TONES, blend, depthOf, heightOf } from './globe-tones'
import { WEAVE, weave } from './globe-weave'

/** Paints the whole world on a flat sheet, in the colors that the globe has by day: under brambles, without them, and where
 * languages are spoken. It is painted twice as a whole, once covered and once clear, so that any day can be put together
 * from both at once. */

const GOLD = RAMPS.gold[4]
/** How much of the color of a language there is on clear land and under brambles: nearly as much as on the globe, where one
 * does not have to tell the two apart by their color. */
const [ON_LAND, ON_BRAMBLES] = [0.76, 0.66]
/** Two of these four in a dot have to be land for it to be land. */
const POINTS = [0.25, 0.75] as const

const rowOf = (lat: number): number => Math.max(0, Math.min(GH - 1, Math.floor((90 - lat) / 180 * GH)))
/** A line of the sheet as the grid of the globe has it: which row that is, which column its left end would be in if it had
 * one, and how many there are to a dot. What is past its ends belongs to them. */
function gridOf(y: number, width: number): { half: number; row: number; from: number; step: number; first: number; last: number } {
  const { lat, half } = lineAt(y), step = GW / 2 / half / width, middle = (MIDDLE + 180) / 360 * GW
  return { half, row: rowOf(lat) * GW, from: middle - width / 2 * step, step, first: middle - GW / 2, last: middle + GW / 2 - 1e-6 }
}
const cellIn = ({ row, from, step, first, last }: ReturnType<typeof gridOf>, px: number): number => {
  const column = Math.max(first, Math.min(last, from + px * step))
  return row + Math.floor(column < 0 ? column + GW : column >= GW ? column - GW : column)
}

export class FlatPainter {
  private readonly paper: CanvasRenderingContext2D | null
  private image: ImageData | null = null
  private out = new Uint32Array(0)
  private covered = new Uint32Array(0)
  private clear = new Uint32Array(0)
  private held = new Uint8Array(0)
  private lines: { lat: number; half: number }[] = []

  constructor(private readonly globe: Globe, readonly canvas = document.createElement('canvas')) { this.paper = canvas.getContext('2d') }

  get bytes(): number { return bytesIn(this.canvas) + this.out.byteLength + this.covered.byteLength + this.clear.byteLength + this.held.byteLength }

  /** Paints all of it, so many dots wide. `inks` are the colors of all languages by their numbers, and `shown` says which of
   * them are there: null is all of them. */
  lay(width: number, shown: Uint8Array | null, inks: readonly Color[]): void {
    const height = Math.round(width / WIDE)
    if (this.lines.length !== height || this.canvas.width !== width) this.fit(width, height)
    const { covered, clear } = this, { ground, relief, offshore } = this.globe, all = babel()
    for (let py = 0, n = 0; py < height; py += 1) {
      const here = gridOf((py + 0.5) / height, width), [over, under] = POINTS.map(part => gridOf((py + part) / height, width))
      const talk = Math.floor(here.row / GW / GH * all.height) * all.width
      for (let px = 0; px < width; px += 1, n += 1) {
        if (Math.abs((px + 0.5) / width - 0.5) > here.half) { covered[n] = clear[n] = 0; continue }
        const cell = cellIn(here, px + 0.5), dither = BAYER[(py & 3) * 4 + (px & 3)]
        const [a, b, c, d] = [ground[cellIn(over, px + POINTS[0])], ground[cellIn(over, px + POINTS[1])], ground[cellIn(under, px + POINTS[0])], ground[cellIn(under, px + POINTS[1])]]
        if (Number(a > 0) + Number(b > 0) + Number(c > 0) + Number(d > 0) < 2) { covered[n] = clear[n] = TONES[depthOf(offshore[cell], dither)]; continue }
        const kind = ground[cell] || a || b || c || d
        const one = dotOf(all, talk + Math.floor((cell - here.row) / GW * all.width), dither, shown)
        const [bare, dark] = [TONES[LAND + (kind - 1) * 3 + heightOf(relief[cell])], TONES[BRAMBLE + weave[(py & WEAVE - 1) * WEAVE + (px & WEAVE - 1)]]]
        clear[n] = one ? blend(bare, inks[one], ON_LAND) : bare
        covered[n] = one ? blend(dark, inks[one], ON_BRAMBLES) : dark
      }
    }
  }

  /** Puts it together: clear within so many kilometers of these places, with a golden line around, and covered everywhere
   * else. */
  show(circles: readonly (At & { reachKm: number })[]): void {
    const { covered, clear, held, out, lines } = this, { width, height } = this.canvas, there: number[] = []
    const hold = (n: number) => { if (!held[n] && covered[n]) { held[n] = 1; there.push(n) } }
    for (const { reachKm, ...at } of circles) {
      const { x, y } = onSheet(at), up = reachKm / DEG
      // However small it is, one dot of it is there.
      hold(Math.min(height - 1, Math.floor(y * height)) * width + Math.min(width - 1, Math.floor(x * width)))
      const [top, bottom] = [Math.min(90, at.lat + up), Math.max(-90, at.lat - up)].map(lat => onSheet({ lat, lon: at.lon }).y * height)
      for (let py = Math.max(0, Math.floor(top)); py < Math.min(height, Math.ceil(bottom)); py += 1) {
        const { lat, half } = lines[py], sides = sidesAt(at, reachKm, lat) / 180
        if (sides < 0) continue
        // What goes over the edge of the sheet comes in again on the other side.
        const middle = (onSheet({ lat, lon: at.lon }).x - 0.5) / half
        for (const round of [-2, 0, 2]) {
          const from = Math.max(-1, middle - sides + round), to = Math.min(1, middle + sides + round)
          for (let px = Math.ceil((0.5 + from * half) * width - 0.5); px <= Math.floor((0.5 + to * half) * width - 0.5) && from < to; px += 1) hold(py * width + px)
        }
      }
    }
    out.set(covered)
    for (const n of there) {
      const inner = held[n - 1] && held[n + 1] && held[n - width] && held[n + width]
      out[n] = inner ? clear[n] : GOLD
    }
    for (const n of there) held[n] = 0
    if (this.image) this.paper?.putImageData(this.image, 0, 0)
  }

  private fit(width: number, height: number): void {
    this.canvas.width = width
    this.canvas.height = height
    this.image = this.paper?.createImageData(width, height) ?? null
    this.out = this.image ? new Uint32Array(this.image.data.buffer) : new Uint32Array(width * height)
    this.covered = new Uint32Array(width * height)
    this.clear = new Uint32Array(width * height)
    this.held = new Uint8Array(width * height)
    this.lines = Array.from({ length: height }, (_, py) => lineAt((py + 0.5) / height))
  }
}

/** Which languages are spoken at a spot, and whether that is land at all. */
export function spotOf({ ground }: Globe, { lat, lon }: At): { land: boolean; cell: number } {
  const [row, column] = [rowOf(lat), Math.min(GW - 1, Math.floor((lon + 180) / 360 * GW))], all = babel()
  return { land: ground[row * GW + column] > 0, cell: Math.floor(row / GH * all.height) * all.width + Math.floor(column / GW * all.width) }
}
