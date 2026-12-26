import { useEffect, useRef, useState, type PointerEvent, type ReactNode, type RefObject } from 'react'
import { unlockRewardAudio } from '../../../platform/audio/reward-sounds'
import type { TownEngine } from './engine'

/** How far a press may slip before it is a drag. */
const SLIP = 6
/** A hand that has rested for this long before it lets go has put the view down rather than pushed it. */
const RESTED = 80

interface Hand { x: number; y: number }
const between = (one: Hand, other: Hand) => ({ x: (one.x + other.x) / 2, y: (one.y + other.y) / 2, apart: Math.max(1, Math.hypot(one.x - other.x, one.y - other.y)) })

/** The ground of the village and whatever stands on it. A press on open ground is somewhere to
 * walk to; a drag, wherever it begins, moves the view. The wheel or two fingers bring it closer. */
export function Grounds({ canvas, engine, onPress, onZoomOut, children }: { canvas: RefObject<HTMLCanvasElement | null>; engine: TownEngine | null; onPress: (clientX: number, clientY: number) => void; onZoomOut?: () => void; children: ReactNode }) {
  const ground = useRef<HTMLDivElement>(null)
  /** Every finger that is down, or the mouse. */
  const hands = useRef(new Map<number, Hand>())
  const push = useRef({ x: 0, y: 0, at: 0 })
  const onZoomOutRef = useRef(onZoomOut)
  onZoomOutRef.current = onZoomOut
  /** A drag that began on a house must not also be a press on its door. */
  const dragged = useRef(false)
  const [dragging, setDragging] = useState(false)
  // React listens to the wheel without being able to keep the page from scrolling.
  useEffect(() => {
    const element = ground.current
    if (!element || !engine) return
    let last = 0
    let outBeyond = 0
    let outReset = 0
    const turn = (event: WheelEvent) => {
      event.preventDefault()
      // A touchpad sends dozens of these for one stroke.
      if (Math.abs(event.deltaY) < 3 || event.timeStamp - last < 180) return
      last = event.timeStamp
      const nearer = event.deltaY < 0
      const moved = engine.zoom(nearer, event.clientX, event.clientY)
      if (!nearer && !moved) {
        outBeyond += 1
        clearTimeout(outReset)
        outReset = window.setTimeout(() => { outBeyond = 0 }, 900)
        if (outBeyond >= 2) {
          outBeyond = 0
          onZoomOutRef.current?.()
        }
      } else {
        outBeyond = 0
      }
    }
    element.addEventListener('wheel', turn, { passive: false })
    return () => {
      clearTimeout(outReset)
      element.removeEventListener('wheel', turn)
    }
  }, [engine])
  const take = (event: PointerEvent<HTMLDivElement>) => {
    dragged.current = true
    setDragging(true)
    // From here on it goes on outside the village as well.
    event.currentTarget.setPointerCapture?.(event.pointerId)
  }
  /** Lets go of one hand, and of the view with the last of them. */
  const release = (event: PointerEvent<HTMLDivElement>, ran: boolean) => {
    if (!hands.current.delete(event.pointerId)) return
    if (hands.current.size === 1) { engine?.letGo(); push.current = { x: 0, y: 0, at: event.timeStamp } }
    if (hands.current.size > 0) return
    setDragging(false)
    if (ran && dragged.current && event.timeStamp - push.current.at < RESTED) engine?.fling(push.current.x, push.current.y)
  }
  return <div ref={ground} className="town-ground" data-dragging={dragging ? '' : undefined}
    onPointerDown={event => {
      if (event.button !== 0 || hands.current.size > 1) return
      unlockRewardAudio()
      hands.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
      if (hands.current.size === 1) { dragged.current = false; push.current = { x: 0, y: 0, at: event.timeStamp } }
      // Two of them never mean a place to go to.
      else take(event)
    }}
    onPointerMove={event => {
      const held = hands.current.get(event.pointerId)
      if (!held) return
      const now = { x: event.clientX, y: event.clientY }
      const other = [...hands.current].find(([id]) => id !== event.pointerId)?.[1]
      if (other) {
        const [was, is] = [between(held, other), between(now, other)]
        engine?.drag(is.x - was.x, is.y - was.y)
        engine?.pinch(is.apart / was.apart, is.x, is.y)
        hands.current.set(event.pointerId, now)
        return
      }
      const [across, down] = [now.x - held.x, now.y - held.y]
      if (!dragged.current) {
        if (Math.hypot(across, down) < SLIP) return
        take(event)
      }
      engine?.drag(across, down)
      hands.current.set(event.pointerId, now)
      // How fast it goes, smoothed over the last few moves.
      const seconds = Math.max(0.004, Math.min(0.05, (event.timeStamp - push.current.at) / 1000))
      push.current = { x: push.current.x * 0.6 + (across / seconds) * 0.4, y: push.current.y * 0.6 + (down / seconds) * 0.4, at: event.timeStamp }
    }}
    onPointerUp={event => { const pressed = hands.current.has(event.pointerId) && hands.current.size === 1 && !dragged.current && event.target === canvas.current; release(event, true); if (pressed) onPress(event.clientX, event.clientY) }}
    onPointerCancel={event => release(event, false)}
    onClickCapture={event => { if (!dragged.current) return; dragged.current = false; event.preventDefault(); event.stopPropagation() }}>
    <canvas ref={canvas} className="town-canvas" aria-hidden="true" />
    {children}
  </div>
}
