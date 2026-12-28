import { useLayoutEffect, useRef, type CSSProperties } from 'react'
import { toCanvas } from './art/canvas'
import { glyph, type GlyphName } from './art/glyphs'
import type { Sprite } from './art/pixels'

/** Whole screen pixels for every art pixel, at any display scaling. */
export function crispScale(scale: number): number {
  const ratio = window.devicePixelRatio || 1
  return Math.max(1, Math.round(scale * ratio)) / ratio
}

/** One drawing from the village, as part of the interface. It is decoration: the
 * control or text beside it says what it shows. */
export function PixelArt({ art, scale = 2, className = '', style }: { art: Sprite; scale?: number; className?: string; style?: CSSProperties }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const size = crispScale(scale)
  useLayoutEffect(() => {
    // It is painted once, and has to be there still if the graphics chip starts anew.
    const paint = canvas.current?.getContext('2d', { willReadFrequently: true })
    if (!paint) return
    paint.clearRect(0, 0, art.width, art.height)
    paint.drawImage(toCanvas(art), 0, 0)
  }, [art])
  return <canvas ref={canvas} className={`pixel-art ${className}`} width={art.width} height={art.height} style={{ width: art.width * size, height: art.height * size, ...style }} aria-hidden="true" />
}

export const Glyph = ({ name, scale = 2 }: { name: GlyphName; scale?: number }) => <PixelArt art={glyph(name)} scale={scale} />
