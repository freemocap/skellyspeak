import { CLEAR, mix, type Color, type Ramp } from './palette'

/** A small picture held as packed pixels. Everything in the world is drawn into
 * one of these by plain functions, so art can be rendered and tested without a
 * browser; the scenes turn finished sprites into canvases once. */
export interface Sprite {
  readonly width: number
  readonly height: number
  readonly data: Uint32Array
}

export const sprite = (width: number, height: number): Sprite =>
  ({ width, height, data: new Uint32Array(width * height) })

export const inside = (target: Sprite, x: number, y: number): boolean =>
  x >= 0 && y >= 0 && x < target.width && y < target.height

export const at = (target: Sprite, x: number, y: number): Color =>
  inside(target, x, y) ? target.data[y * target.width + x] : CLEAR

export function put(target: Sprite, x: number, y: number, tone: Color): void {
  if (inside(target, x, y)) target.data[y * target.width + x] = tone
}

/** Lay a translucent tone over what is already there. */
export function glaze(target: Sprite, x: number, y: number, tone: Color): void {
  const under = at(target, x, y)
  if (under === CLEAR) return
  const alpha = tone >>> 24
  put(target, x, y, mix(under, (tone | 0xff000000) >>> 0, alpha / 255))
}

export function rect(target: Sprite, x: number, y: number, width: number, height: number, tone: Color): void {
  for (let row = y; row < y + height; row += 1)
    for (let column = x; column < x + width; column += 1) put(target, column, row, tone)
}

export function line(target: Sprite, x1: number, y1: number, x2: number, y2: number, tone: Color): void {
  const steps = Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1), 1)
  for (let step = 0; step <= steps; step += 1)
    put(target, Math.round(x1 + ((x2 - x1) * step) / steps), Math.round(y1 + ((y2 - y1) * step) / steps), tone)
}

export function disc(target: Sprite, cx: number, cy: number, rx: number, ry: number, tone: Color): void {
  for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y += 1)
    for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x += 1)
      if (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1) put(target, x, y, tone)
}

/** A rectangle cut out of a larger picture. */
export function crop(source: Sprite, left: number, top: number, width: number, height: number): Sprite {
  const cut = sprite(width, height)
  for (let y = 0; y < height; y += 1) {
    const from = (top + y) * source.width + left
    cut.data.set(source.data.subarray(from, from + width), y * width)
  }
  return cut
}

/** Copy one sprite onto another, skipping clear pixels and blending translucent ones. */
export function stamp(target: Sprite, source: Sprite, x: number, y: number, flip = false): void {
  for (let row = 0; row < source.height; row += 1) {
    for (let column = 0; column < source.width; column += 1) {
      const tone = source.data[row * source.width + (flip ? source.width - 1 - column : column)]
      if (tone === CLEAR) continue
      if (tone >>> 24 === 255 || at(target, x + column, y + row) === CLEAR) put(target, x + column, y + row, tone)
      else glaze(target, x + column, y + row, tone)
    }
  }
}

/** The tone of a ramp at a brightness from 0 (outline shadow) to 1 (full light).
 * The outline tone itself is reserved, so shading never erases a silhouette. */
export function shade(ramp: Ramp, light: number): Color {
  return ramp[Math.max(1, Math.min(5, 1 + Math.floor(light * 5)))]
}

/** Trace the outside of a shape. Edges facing the light take the softer tone, so
 * the silhouette reads as lit rather than as a uniform sticker border. */
export function outline(target: Sprite, dark: Color, lit: Color = dark): void {
  const { width, height } = target
  const source = target.data.slice()
  const solid = (x: number, y: number) => x >= 0 && y >= 0 && x < width && y < height && source[y * width + x] >>> 24 === 255
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (solid(x, y)) continue
      const below = solid(x, y + 1)
      const right = solid(x + 1, y)
      if (below || right || solid(x, y - 1) || solid(x - 1, y))
        target.data[y * width + x] = (below || right) && !solid(x, y - 1) && !solid(x - 1, y) ? lit : dark
    }
  }
}

/** Parse hand-placed pixels: one character per pixel, looked up in `key`. */
export function fromRows(rows: readonly string[], key: Record<string, Color>): Sprite {
  const result = sprite(Math.max(...rows.map(row => row.length)), rows.length)
  rows.forEach((row, y) => [...row].forEach((letter, x) => {
    if (letter === '.' || letter === ' ') return
    const tone = key[letter]
    if (tone === undefined) throw new Error(`No colour for "${letter}" in pixel rows.`)
    put(result, x, y, tone)
  }))
  return result
}

/** The same in pixels that are `n` times as large. */
export function twice(s: Sprite, n = 2): Sprite {
  const out = sprite(s.width * n, s.height * n)
  for (let y = 0; y < out.height; y += 1) {
    for (let x = 0; x < out.width; x += 1) {
      put(out, x, y, at(s, Math.floor(x / n), Math.floor(y / n)))
    }
  }
  return out
}
