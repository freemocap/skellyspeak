import { vi } from 'vitest'

/// Test fixture only. jsdom has no canvas of its own. This gives every canvas a 2D context that keeps the pixels put on it
/// and copies them, whole and unsmoothed, which is all that the painters of the map ask of theirs. So a test can look at
/// what is on the screen the way a person would.

interface Picture { width: number; height: number; data: Uint8ClampedArray }

export class PixelPaper {
  globalAlpha = 1
  imageSmoothingEnabled = true
  private width = 0
  private height = 0
  private pixels = new Uint8ClampedArray(0)
  constructor(readonly canvas: HTMLCanvasElement) {}

  /** A canvas is empty again as soon as it gets another size. */
  private fit(): void {
    const { width, height } = this.canvas
    if (width === this.width && height === this.height) return
    Object.assign(this, { width, height, pixels: new Uint8ClampedArray(width * height * 4) })
  }
  createImageData(width: number, height: number): Picture {
    if (!(width > 0 && height > 0)) throw new DOMException(`No picture is ${width} by ${height}.`, 'IndexSizeError')
    return { width, height, data: new Uint8ClampedArray(width * height * 4) }
  }
  putImageData(picture: Picture, x: number, y: number, left = 0, top = 0, wide = picture.width, tall = picture.height): void {
    this.fit()
    for (let row = top; row < top + tall; row += 1) for (let column = left; column < left + wide; column += 1) {
      const [to, from] = [((y + row) * this.width + x + column) * 4, (row * picture.width + column) * 4]
      if (x + column < this.width && y + row < this.height) this.pixels.set(picture.data.subarray(from, from + 4), to)
    }
  }
  getImageData(x: number, y: number, width: number, height: number): Picture {
    const data = new Uint8ClampedArray(width * height * 4)
    for (let row = 0; row < height; row += 1) for (let column = 0; column < width; column += 1) data.set(this.at(x + column, y + row), (row * width + column) * 4)
    return { width, height, data }
  }
  drawImage(art: HTMLCanvasElement, left: number, top: number, wide: number, tall: number, x: number, y: number, width: number, height: number): void {
    this.fit()
    const from = art.getContext('2d') as unknown as PixelPaper
    for (let row = Math.max(0, Math.ceil(y - 0.5)); row + 0.5 < Math.min(this.height, y + height); row += 1) for (let column = Math.max(0, Math.ceil(x - 0.5)); column + 0.5 < Math.min(this.width, x + width); column += 1) {
      const [red, green, blue, alpha] = from.at(left + Math.floor((column + 0.5 - x) / width * wide), top + Math.floor((row + 0.5 - y) / height * tall)), much = alpha / 255 * this.globalAlpha
      const at = (row * this.width + column) * 4, under = this.pixels[at + 3] / 255, both = much + under * (1 - much)
      if (much === 0) continue
      ;[red, green, blue].forEach((tone, nth) => { this.pixels[at + nth] = (tone * much + this.pixels[at + nth] * under * (1 - much)) / both })
      this.pixels[at + 3] = both * 255
    }
  }
  /** Red, green, blue, and how much of it covers what is behind. */
  at(x: number, y: number): [number, number, number, number] {
    this.fit()
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return [0, 0, 0, 0]
    const at = (Math.floor(y) * this.width + Math.floor(x)) * 4
    return [this.pixels[at], this.pixels[at + 1], this.pixels[at + 2], this.pixels[at + 3]]
  }
}

/** Every canvas keeps its pixels from now on. Undo it with `vi.restoreAllMocks()`. */
export function keepPixels(): void {
  const papers = new WeakMap<HTMLCanvasElement, PixelPaper>()
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
    const paper = papers.get(this) ?? new PixelPaper(this)
    papers.set(this, paper)
    return paper as never
  })
}

/** A screen to paint on: its context as a painter gets it, and as a test looks at it. */
export function screenOf(width: number, height: number): { ctx: CanvasRenderingContext2D; seen: PixelPaper } {
  const canvas = Object.assign(document.createElement('canvas'), { width, height }), ctx = canvas.getContext('2d')!
  return { ctx, seen: ctx as unknown as PixelPaper }
}
