import { channels, type Color } from './palette'
import type { Sprite } from './pixels'

/** Finished sprites as something the browser can draw. Each sprite is uploaded
 * once, however many trees share its picture. */
const uploaded = new WeakMap<Sprite, HTMLCanvasElement>()

export function toCanvas(source: Sprite): HTMLCanvasElement {
  const known = uploaded.get(source)
  if (known) return known
  const canvas = document.createElement('canvas')
  canvas.width = source.width
  canvas.height = source.height
  const pixels = new Uint8ClampedArray(source.width * source.height * 4)
  new Uint32Array(pixels.buffer).set(source.data)
  // Test environments have no canvas; the scene's logic runs there without one.
  canvas.getContext('2d')?.putImageData(new ImageData(pixels, source.width, source.height), 0, 0)
  uploaded.set(source, canvas)
  return canvas
}

const edges = new WeakMap<HTMLCanvasElement, HTMLCanvasElement>()

/** The same picture filled with cream, drawn behind it to outline what is picked. */
export function edgeOf(art: HTMLCanvasElement): HTMLCanvasElement {
  const known = edges.get(art)
  if (known) return known
  const edge = document.createElement('canvas')
  edge.width = art.width
  edge.height = art.height
  const paint = edge.getContext('2d')
  if (paint) {
    paint.drawImage(art, 0, 0)
    paint.globalCompositeOperation = 'source-in'
    paint.fillStyle = 'cornsilk'
    paint.fillRect(0, 0, edge.width, edge.height)
  }
  edges.set(art, edge)
  return edge
}

/** Red, green and blue from 0 to 255, with or without an alpha, for the browser. */
export const cssFrom = (parts: readonly number[]): string => `#${parts.map(part => Math.round(part).toString(16).padStart(2, '0')).join('')}`
export const css = (tone: Color): string => cssFrom(channels(tone))

const waiting: (() => void)[] = []
let turnstile: MessageChannel | null = null

/** Give the page one turn. A posted message is not held back the way nested timers
 * are, and still arrives in a hidden window, where frames do not. */
export function breathe(): Promise<void> {
  if (!turnstile) {
    turnstile = new MessageChannel()
    turnstile.port1.onmessage = () => waiting.shift()?.()
  }
  const { port2 } = turnstile
  return new Promise(done => { waiting.push(done); port2.postMessage(null) })
}
