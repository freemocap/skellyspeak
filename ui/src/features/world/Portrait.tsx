import { useEffect, useMemo, useState } from 'react'
import { seedFrom } from '../../domain/world/noise'
import type { PersonLook } from '../../generated/contracts'
import { useReducedMotion } from '../../platform/appearance/motion'
import { PORTRAIT_SIZE, portrait, type Expression } from './art/portraits'
import { crop, type Sprite } from './art/pixels'
import { crispScale, PixelArt } from './PixelArt'

const SPEAKING: Expression['mouth'][] = ['open', 'wide', 'open', 'closed']
/** The part of a portrait that is recognised at a glance. */
const FACE = [14, 10, 36, 36] as const
/** As much of a portrait, around the middle of its face, as fills a frame of so many pixels on this screen. */
export function framed(whole: Sprite, frame: number, scale: number): Sprite {
  const [left, top, width, height] = FACE, size = Math.min(PORTRAIT_SIZE, Math.ceil(frame / crispScale(scale)))
  const from = (middle: number) => Math.max(0, Math.min(PORTRAIT_SIZE - size, Math.round(middle - size / 2)))
  return crop(whole, from(left + width / 2), from(top + height / 2), size, size)
}
/** Where the face is in a portrait that shows the shoulders as well. */
export function faceIn(whole: DOMRect): DOMRect {
  const unit = whole.width / PORTRAIT_SIZE
  const [left, top, width, height] = FACE
  return new DOMRect(whole.left + left * unit, whole.top + top * unit, width * unit, height * unit)
}

/** Somebody's face. It blinks now and then, and its mouth moves while they speak.
 * `close` leaves out the shoulders, for one row of an interface, `frame` fills a frame of
 * so many pixels with the face, and `cutOut` leaves out the sky behind them, for somebody
 * who stands in a room. */
export function Portrait({ look, id, speaking = false, close = false, frame = 0, cutOut = false, scale = 2 }: { look: PersonLook; id: string; speaking?: boolean; close?: boolean; frame?: number; cutOut?: boolean; scale?: number }) {
  const still = useReducedMotion()
  const seed = seedFrom(id) % 1000
  const faces = useMemo(() => {
    const drawn = new Map<string, Sprite>()
    return (expression: Expression) => {
      const key = `${expression.mouth}${expression.blink}`
      const known = drawn.get(key)
      if (known) return known
      const whole = portrait(look, expression, seed, cutOut)
      const face = frame > 0 ? framed(whole, frame, scale) : close ? crop(whole, ...FACE) : whole
      drawn.set(key, face)
      return face
    }
  }, [look, seed, close, frame, scale, cutOut])
  const [mouth, setMouth] = useState(0)
  const [blink, setBlink] = useState(false)
  useEffect(() => {
    if (!speaking || still) return
    const talk = setInterval(() => setMouth(step => step + 1), 110)
    return () => clearInterval(talk)
  }, [speaking, still])
  useEffect(() => {
    if (still) return
    let timer: ReturnType<typeof setTimeout>
    const wait = () => { timer = setTimeout(() => { setBlink(true); timer = setTimeout(() => { setBlink(false); wait() }, 130) }, 2200 + Math.random() * 3200) }
    wait()
    return () => clearTimeout(timer)
  }, [still])
  return <span className="portrait"><PixelArt art={faces({ mouth: speaking && !still ? SPEAKING[mouth % SPEAKING.length] : 'closed', blink })} scale={scale} /></span>
}
