import { bytesIn, letGo } from '../art/canvas'
import type { Color } from '../art/palette'
import { sprite, type Sprite } from '../art/pixels'

/** What lies over the map in the pixels of the map. Everything is painted on one sheet first, in whole blocks, and laid
 * over the map in one go: nothing shines through itself, and nothing is finer than the land under it. */

const BAYER = Float32Array.from([0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5], v => (v + 0.5) / 16)

export interface Spot { x: number; y: number }
/** Where the pixels of a sheet are on the screen: how large one is, and where the first begins, in those of the screen. */
export interface Grid { grain: number; left: number; top: number }

export class PixelSheet {
  /** So much of it is on the screen. */
  width = 0
  height = 0
  private grid: Grid = { grain: 1, left: 0, top: 0 }
  private art: Sprite = sprite(0, 0)
  private picture: ImageData | null = null
  private canvas: HTMLCanvasElement | null = null
  private paper: CanvasRenderingContext2D | null = null
  /** The part of it that somebody has painted on. */
  private painted = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity }

  /** An empty sheet for a screen of this size. */
  open(wide: number, tall: number, grid: Grid): void {
    this.wipe()
    this.grid = grid
    this.width = Math.ceil((wide - grid.left) / grid.grain)
    this.height = Math.ceil((tall - grid.top) / grid.grain)
    // While somebody zooms its size changes with every picture, so it only ever grows.
    const [across, down] = [Math.max(this.width, this.art.width), Math.max(this.height, this.art.height)]
    if (across > this.art.width || down > this.art.height) this.make(across, down)
  }
  private make(width: number, height: number): void {
    if (!this.canvas) {
      this.canvas = document.createElement('canvas')
      // Test environments have no canvas; what is painted can be read there all the same.
      this.paper = this.canvas.getContext('2d')
    }
    this.canvas.width = width
    this.canvas.height = height
    this.picture = this.paper?.createImageData(width, height) ?? null
    this.art = { width, height, data: this.picture ? new Uint32Array(this.picture.data.buffer) : new Uint32Array(width * height) }
  }
  private wipe(): void {
    const { x0, y0, x1, y1 } = this.painted, { width, data } = this.art
    for (let y = y0; y < y1; y += 1) data.fill(0, y * width + x0, y * width + x1)
    this.painted = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity }
  }

  /** How large one of its pixels is on the screen. */
  get grain(): number { return this.grid.grain }
  /** The same spot of the screen in the pixels of the sheet. */
  on({ x, y }: Spot): Spot { return { x: (x - this.grid.left) / this.grid.grain, y: (y - this.grid.top) / this.grid.grain } }
  /** What there is at a pixel. */
  at(x: number, y: number): Color { return x < 0 || y < 0 || x >= this.width || y >= this.height ? 0 : this.art.data[y * this.art.width + x] }

  /** Pixels from a corner on, so many across and down. Everything else is made of these. */
  box(left: number, top: number, wide: number, tall: number, tone: Color): void {
    const x0 = Math.max(0, left), y0 = Math.max(0, top), x1 = Math.min(this.width, left + wide), y1 = Math.min(this.height, top + tall)
    if (x0 >= x1 || y0 >= y1) return
    const { width, data } = this.art, { painted } = this
    for (let y = y0; y < y1; y += 1) data.fill(tone, y * width + x0, y * width + x1)
    painted.x0 = Math.min(painted.x0, x0)
    painted.y0 = Math.min(painted.y0, y0)
    painted.x1 = Math.max(painted.x1, x1)
    painted.y1 = Math.max(painted.y1, y1)
  }

  /** A square of so many pixels around a spot. */
  block(x: number, y: number, size: number, tone: Color): void { this.box(Math.floor(x - (size - 1) / 2), Math.floor(y - (size - 1) / 2), size, size, tone) }
  /** So many pixels to both sides of a spot, and the one it is on. */
  row(x: number, y: number, out: number, tone: Color): void { this.box(Math.floor(x) - out, Math.floor(y), out * 2 + 1, 1, tone) }
  disc(x: number, y: number, radius: number, tone: Color): void {
    for (let row = -radius; row <= radius; row += 1) this.row(x, y + row, Math.floor(Math.sqrt(radius * radius - row * row)), tone)
  }
  /** Light on the ground around a spot, in dots that get fewer the farther out and the weaker it is. `power` goes from 0 to 1. */
  glow(x: number, y: number, across: number, down: number, power: number, tone: Color, hidden: (x: number, y: number) => boolean): void {
    for (let row = Math.floor(y - down); row <= y + down; row += 1) for (let column = Math.floor(x - across); column <= x + across; column += 1) {
      const out = Math.hypot((column - x) / across, (row - y) / down)
      if (out < 1 && BAYER[(row & 3) * 4 + (column & 3)] < power * 1.6 * (1 - out * out) && !hidden(column, row)) this.box(column, row, 1, 1, tone)
    }
  }
  /** A diamond, as the marks of the map are. */
  gem(x: number, y: number, out: number, tone: Color): void {
    for (let row = -out; row <= out; row += 1) this.row(x, y + row, out - Math.abs(row), tone)
  }
  /** A ring of pixels, one wide. `gaps` leaves out every so manieth of them. */
  ring(x: number, y: number, radius: number, tone: Color, gaps = 0): void {
    const steps = Math.max(8, Math.round(radius * 2 * Math.PI))
    for (let step = 0; step < steps; step += 1) {
      if (gaps > 0 && step % gaps === 0) continue
      const turn = step / steps * 2 * Math.PI
      this.block(x + Math.cos(turn) * radius, y + Math.sin(turn) * radius, 1, tone)
    }
  }
  /** Four rays around a middle, as a small light has them. */
  sparkle(x: number, y: number, long: number, tone: Color, middle: Color = tone): void {
    this.row(x, y, long, tone)
    this.box(Math.floor(x), Math.floor(y) - long, 1, long * 2 + 1, tone)
    this.block(Math.floor(x), Math.floor(y), long > 1 ? 3 : 1, middle)
  }

  /** Lays it over the map. */
  lay(over: CanvasRenderingContext2D): void {
    const { x0, y0, x1, y1 } = this.painted, { grain, left, top } = this.grid
    if (x0 >= x1 || !this.canvas || !this.paper || !this.picture) return
    this.paper.putImageData(this.picture, 0, 0, x0, y0, x1 - x0, y1 - y0)
    over.imageSmoothingEnabled = false
    over.drawImage(this.canvas, x0, y0, x1 - x0, y1 - y0, left + x0 * grain, top + y0 * grain, (x1 - x0) * grain, (y1 - y0) * grain)
  }

  /** Blits the already-uploaded sheet without re-running `putImageData`. */
  drawCached(over: CanvasRenderingContext2D): void {
    const { x0, y0, x1, y1 } = this.painted, { grain, left, top } = this.grid
    if (x0 >= x1 || !this.canvas || !this.picture) return
    over.imageSmoothingEnabled = false
    over.drawImage(this.canvas, x0, y0, x1 - x0, y1 - y0, left + x0 * grain, top + y0 * grain, (x1 - x0) * grain, (y1 - y0) * grain)
  }

  get bytes(): number { return this.art.data.byteLength + bytesIn(this.canvas) }
  /** Gives back what it takes. It is there again with the next picture. */
  rest(): void {
    this.wipe()
    letGo(this.canvas)
    this.picture = null
    this.art = sprite(0, 0)
  }
}

/** Which part of a line is in sight, as two shares of it. */
function inSight(from: Spot, to: Spot, { width, height }: PixelSheet, beyond: number): readonly [number, number] | null {
  let [first, last] = [0, 1]
  for (const [start, by, end] of [[from.x, to.x - from.x, width], [from.y, to.y - from.y, height]]) {
    if (by === 0) { if (start < -beyond || start > end + beyond) return null; continue }
    const [one, other] = [(-beyond - start) / by, (end + beyond - start) / by]
    first = Math.max(first, Math.min(one, other))
    last = Math.min(last, Math.max(one, other))
  }
  return first < last ? [first, last] : null
}

/** A way over a sheet, gone pixel by pixel. */
export class Way {
  private readonly parts: { from: Spot; to: Spot; first: number; steps: number }[] = []
  /** How many pixels long it is. */
  readonly steps: number

  constructor(spots: readonly Spot[]) {
    let first = 0
    spots.slice(1).forEach((to, nth) => {
      const from = spots[nth], steps = Math.max(1, Math.round(Math.max(Math.abs(to.x - from.x), Math.abs(to.y - from.y))))
      this.parts.push({ from, to, first, steps })
      first += steps
    })
    this.steps = first
  }

  /** Calls at every pixel that is in sight, up to the `until`th, with how manieth it is. */
  go(sheet: PixelSheet, wide: number, visit: (x: number, y: number, step: number) => void, until = this.steps): void {
    for (const { from, to, first, steps } of this.parts) {
      if (first >= until) return
      const seen = inSight(from, to, sheet, wide)
      if (!seen) continue
      const last = Math.min(steps, Math.ceil(seen[1] * steps) + 1, Math.ceil(until - first))
      for (let step = Math.max(0, Math.floor(seen[0] * steps)); step < last; step += 1) {
        const share = step / steps
        visit(from.x + (to.x - from.x) * share, from.y + (to.y - from.y) * share, first + step)
      }
    }
  }
  /** Where one is after so many pixels. */
  at(step: number): Spot {
    const part = this.parts.find(({ first, steps }) => step < first + steps) ?? this.parts[this.parts.length - 1]
    const share = Math.min(1, Math.max(0, step - part.first) / part.steps)
    return { x: part.from.x + (part.to.x - part.from.x) * share, y: part.from.y + (part.to.y - part.from.y) * share }
  }
}

/** Draws a way with a dark edge around it. Where `tone` says 0 there is nothing: the way has gaps, and each piece its own
 * edge. */
export function pave(sheet: PixelSheet, way: Way, wide: number, edge: Color, tone: (step: number, x: number, y: number) => Color, until = way.steps): void {
  way.go(sheet, wide + 2, (x, y, step) => { if (tone(step, x, y) !== 0) sheet.block(x, y, wide + 2, edge) }, until)
  way.go(sheet, wide, (x, y, step) => { const shown = tone(step, x, y); if (shown !== 0) sheet.block(x, y, wide, shown) }, until)
}
