import { countsFor } from '../../../platform/diagnostics/resources'
import { channels, type Color } from './palette'
import type { Sprite } from './pixels'

/** How much canvases take: four bytes for each pixel. */
export const bytesIn = (...canvases: readonly (HTMLCanvasElement | null | undefined)[]): number => canvases.reduce((sum, canvas) => sum + (canvas ? canvas.width * canvas.height * 4 : 0), 0)
/** Gives back at once what they take. Otherwise the browser keeps it for as long as it likes, however long their scene
 * has been gone. */
export function letGo(...canvases: readonly (HTMLCanvasElement | null | undefined)[]): void {
  for (const canvas of canvases) if (canvas && canvas.width > 0) canvas.width = canvas.height = 0
}

/** How many bytes there are in drawings that somebody still has. */
let drawings = 0
const forgotten = new FinalizationRegistry<number>(bytes => { drawings -= bytes })
countsFor('sprites', () => drawings)

/** A canvas to draw something on once and to copy from ever after. It stays in ordinary memory. There are hundreds of
 * them, and each would otherwise be a surface of its own on the graphics chip, where phones have little room, and where
 * all of it is lost whenever the chip starts anew. */
export function blank(width: number, height: number): { art: HTMLCanvasElement; paint: CanvasRenderingContext2D | null } {
  const art = document.createElement('canvas')
  art.width = width
  art.height = height
  // Test environments have no canvas; the scene's logic runs there without one.
  return { art, paint: art.getContext('2d', { willReadFrequently: true }) }
}
/** The same for something small that may be copied from many times, and that is counted among the sprites. */
export function drawing(width: number, height: number): ReturnType<typeof blank> {
  const made = blank(width, height)
  drawings += width * height * 4
  forgotten.register(made.art, width * height * 4)
  return made
}
/** A picture that belongs to one scene, which counts it and lets go of it. */
export function sheetOf(source: Sprite): HTMLCanvasElement {
  const { art, paint } = blank(source.width, source.height)
  paint?.putImageData(pixelsOf(source), 0, 0)
  return art
}
/** So many pixels are put on a canvas at once. All of a whole countryside would hold up a phone for longer than a frame. */
const BAND = 400_000
/** The same for a large one, a band at a time. */
export async function largeSheetOf({ width, height, data }: Sprite, breathe: () => Promise<void>): Promise<HTMLCanvasElement> {
  const { art, paint } = blank(width, height), rows = Math.max(1, Math.floor(BAND / width))
  for (let y = 0; y < height; y += rows) {
    if (y > 0) await breathe()
    const high = Math.min(rows, height - y)
    paint?.putImageData(pixelsOf({ width, height: high, data: data.subarray(y * width, (y + high) * width) }), 0, y)
  }
  return art
}

/** Finished sprites as something the browser can draw. Each sprite is uploaded
 * once, however many trees share its picture. */
const uploaded = new WeakMap<Sprite, HTMLCanvasElement>()

export function toCanvas(source: Sprite): HTMLCanvasElement {
  const known = uploaded.get(source)
  if (known) return known
  const { art, paint } = drawing(source.width, source.height)
  paint?.putImageData(pixelsOf(source), 0, 0)
  uploaded.set(source, art)
  return art
}
const pixelsOf = ({ width, height, data }: Sprite): ImageData => {
  const pixels = new Uint8ClampedArray(width * height * 4)
  new Uint32Array(pixels.buffer).set(data.length === width * height ? data : data.subarray(0, width * height))
  return new ImageData(pixels, width, height)
}

const edges = new WeakMap<HTMLCanvasElement, HTMLCanvasElement>()

/** The same picture filled with cream, drawn behind it to outline what is picked. */
export function edgeOf(art: HTMLCanvasElement): HTMLCanvasElement {
  const known = edges.get(art)
  if (known) return known
  const { art: edge, paint } = drawing(art.width, art.height)
  if (paint) {
    paint.drawImage(art, 0, 0)
    paint.globalCompositeOperation = 'source-in'
    paint.fillStyle = 'cornsilk'
    paint.fillRect(0, 0, edge.width, edge.height)
  }
  edges.set(art, edge)
  return edge
}

const mirrors = new WeakMap<HTMLCanvasElement, HTMLCanvasElement>()

/** The same picture the other way round. */
export function mirrorOf(art: HTMLCanvasElement): HTMLCanvasElement {
  const known = mirrors.get(art)
  if (known) return known
  const { art: mirror, paint } = drawing(art.width, art.height)
  if (paint) { paint.setTransform(-1, 0, 0, 1, art.width, 0); paint.drawImage(art, 0, 0) }
  mirrors.set(art, mirror)
  return mirror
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
