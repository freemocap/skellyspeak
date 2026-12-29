import { vi } from 'vitest'

/// Test fixture only. jsdom has no canvas of its own, and the scenes run there without
/// drawing anything. This gives every canvas a 2D context that writes down what it is
/// asked to draw, so a test can look at a frame the way a person would.

interface Area { x: number; y: number; width: number; height: number }

export interface Stroke extends Area {
  kind: 'image' | 'rect' | 'pixels'
  /** The picture that was drawn, and which part of it. */
  art: HTMLCanvasElement | null
  part: Area
  alpha: number
  blend: string
  fill: string
}

const NOWHERE: Area = { x: 0, y: 0, width: 0, height: 0 }

class Recorder {
  globalAlpha = 1
  globalCompositeOperation = 'source-over'
  fillStyle = '#000000'
  imageSmoothingEnabled = true
  strokes: Stroke[] = []
  /** How the picture is turned over and moved: never turned at an angle or stretched. */
  private lay = { flipX: 1, flipY: 1, x: 0, y: 0 }

  constructor(readonly canvas: HTMLCanvasElement) {}

  setTransform(flipX: number, skewY: number, skewX: number, flipY: number, x: number, y: number) {
    if (skewX !== 0 || skewY !== 0 || Math.abs(flipX) !== 1 || Math.abs(flipY) !== 1) throw new Error('Pictures are only turned over and moved, which keeps their pixels whole.')
    this.lay = { flipX, flipY, x, y }
  }
  resetTransform() { this.lay = { flipX: 1, flipY: 1, x: 0, y: 0 } }
  translate(x: number, y: number) { const { flipX, flipY } = this.lay; this.lay = { ...this.lay, x: this.lay.x + flipX * x, y: this.lay.y + flipY * y } }
  private readonly kept: { alpha: number; blend: string; fill: string; lay: Recorder['lay'] }[] = []
  save() { this.kept.push({ alpha: this.globalAlpha, blend: this.globalCompositeOperation, fill: this.fillStyle, lay: this.lay }) }
  restore() { const was = this.kept.pop(); if (was) { this.globalAlpha = was.alpha; this.globalCompositeOperation = was.blend; this.fillStyle = was.fill; this.lay = was.lay } }
  /** What is cut away is written down all the same. */
  beginPath() {}
  rect() {}
  clip() {}

  private note(kind: Stroke['kind'], drawn: Area, art: HTMLCanvasElement | null = null, part: Area = NOWHERE) {
    const { flipX, flipY, x, y } = this.lay
    const area = { ...drawn, x: x + (flipX > 0 ? drawn.x : -drawn.x - drawn.width), y: y + (flipY > 0 ? drawn.y : -drawn.y - drawn.height) }
    this.strokes.push({ kind, ...area, art, part, alpha: this.globalAlpha, blend: this.globalCompositeOperation, fill: this.fillStyle })
  }

  drawImage(art: HTMLCanvasElement, ...at: number[]) {
    const whole = { x: 0, y: 0, width: art.width, height: art.height }
    if (at.length === 8) this.note('image', { x: at[4], y: at[5], width: at[6], height: at[7] }, art, { x: at[0], y: at[1], width: at[2], height: at[3] })
    else this.note('image', { x: at[0], y: at[1], width: at[2] ?? art.width, height: at[3] ?? art.height }, art, whole)
  }

  fillRect(x: number, y: number, width: number, height: number) { this.note('rect', { x, y, width, height }) }
  clearRect() {}
  putImageData(pixels: { width: number; height: number }, x: number, y: number) { this.note('pixels', { x, y, width: pixels.width, height: pixels.height }) }
}

/** Give every canvas a context that remembers. Undo it with `vi.restoreAllMocks()`
 * and `vi.unstubAllGlobals()`. */
export function recordCanvases() {
  const contexts = new WeakMap<HTMLCanvasElement, Recorder>()
  const contextOf = (canvas: HTMLCanvasElement) => {
    const known = contexts.get(canvas) ?? new Recorder(canvas)
    contexts.set(canvas, known)
    return known
  }
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) { return contextOf(this) as never })
  vi.stubGlobal('ImageData', class {
    constructor(readonly data: Uint8ClampedArray, readonly width: number, readonly height: number) {
      // As strict as a browser, which will not make a picture of nothing.
      if (!(width > 0) || data.length !== width * height * 4) throw new DOMException(`No picture is ${width} by ${height}.`, 'IndexSizeError')
    }
  })
  vi.stubGlobal('Path2D', class { rect() {} moveTo() {} lineTo() {} closePath() {} })
  return {
    /** Everything that has been drawn on a canvas. */
    on: (canvas: HTMLCanvasElement): readonly Stroke[] => contextOf(canvas).strokes,
    /** What was drawn on a canvas while something ran. */
    during(canvas: HTMLCanvasElement, run: () => void): Stroke[] {
      const context = contextOf(canvas)
      context.strokes = []
      run()
      return context.strokes
    },
  }
}

/** jsdom lays nothing out; this says how large an element is, and where. */
export function layOut<T extends HTMLElement>(element: T, { x = 0, y = 0, width, height }: Partial<Area> & Pick<Area, 'width' | 'height'>): T {
  for (const name of ['clientWidth', 'offsetWidth']) Object.defineProperty(element, name, { configurable: true, value: width })
  for (const name of ['clientHeight', 'offsetHeight']) Object.defineProperty(element, name, { configurable: true, value: height })
  element.getBoundingClientRect = () => new DOMRect(x, y, width, height)
  return element
}
