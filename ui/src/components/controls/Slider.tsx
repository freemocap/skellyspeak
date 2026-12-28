import { useRef, type InputHTMLAttributes } from 'react'

/** How far a finger goes, in CSS pixels, before it is clear where to. */
const SLOP = 8

interface Touch {
  x: number
  y: number
  way: 'along' | 'across' | null
  /** Where the browser has set the slider meanwhile. */
  value: number | null
}

/** A slider. The browser sets one as soon as a finger touches it, also when that finger is only on its way up or down
 * the page. Here a touch counts once it goes along the slider, or ends on it. One that goes across leaves it alone. */
export function Slider({ value, onTurn, onSettle, ...rest }: {
  value: number
  onTurn: (value: number) => void
  /** Once, where a hand lets go of it. */
  onSettle?: (value: number) => void
} & Pick<InputHTMLAttributes<HTMLInputElement>, 'id' | 'min' | 'max' | 'step' | 'disabled' | 'aria-label'>) {
  const touch = useRef<Touch | null>(null), turned = useRef<number | null>(null)
  const turn = (next: number) => { turned.current = next; onTurn(next) }
  const settle = () => {
    const last = turned.current
    turned.current = null
    if (last !== null) onSettle?.(last)
  }
  return <input {...rest} type="range" value={value}
    onPointerDown={event => {
      const finger = event.pointerType === 'touch' || event.pointerType === 'pen'
      touch.current = finger ? { x: event.clientX, y: event.clientY, way: null, value: null } : null
    }}
    onPointerMove={event => {
      const from = touch.current
      if (!from || from.way) return
      const along = Math.abs(event.clientX - from.x), across = Math.abs(event.clientY - from.y)
      if (Math.max(along, across) >= SLOP) from.way = along >= across ? 'along' : 'across'
    }}
    onPointerUp={() => {
      const from = touch.current
      touch.current = null
      if (from && !from.way && from.value !== null) turn(from.value)
      settle()
    }}
    onPointerCancel={() => { touch.current = null; settle() }}
    onKeyUp={settle} onBlur={settle}
    onChange={event => {
      const next = Number(event.target.value), from = touch.current
      if (!from || from.way === 'along') turn(next)
      else if (!from.way) from.value = next
    }} />
}
