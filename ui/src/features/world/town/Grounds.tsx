import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { unlockRewardAudio } from '../../../platform/audio/reward-sounds'
import type { TownEngine } from './engine'

/** How far a press may slip before it is a drag. */
const SLIP = 6

/** The ground of the village and whatever stands on it. A press on open ground is somewhere to
 * walk to; a drag, wherever it begins, moves the view, and the wheel brings it closer. */
export function Grounds({ canvas, engine, onPress, onZoomOut, children }: { canvas: RefObject<HTMLCanvasElement | null>; engine: TownEngine | null; onPress: (clientX: number, clientY: number) => void; onZoomOut?: () => void; children: ReactNode }) {
  const ground = useRef<HTMLDivElement>(null)
  const hand = useRef<{ x: number; y: number } | null>(null)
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
  const release = () => { hand.current = null; setDragging(false) }
  return <div ref={ground} className="town-ground" data-dragging={dragging ? '' : undefined}
    onPointerDown={event => { if (event.button !== 0) return; unlockRewardAudio(); dragged.current = false; hand.current = { x: event.clientX, y: event.clientY } }}
    onPointerMove={event => {
      const held = hand.current
      if (!held) return
      const [across, down] = [event.clientX - held.x, event.clientY - held.y]
      if (!dragged.current) {
        if (Math.hypot(across, down) < SLIP) return
        dragged.current = true
        setDragging(true)
        // From here on it goes on outside the village as well.
        event.currentTarget.setPointerCapture?.(event.pointerId)
      }
      engine?.drag(across, down)
      hand.current = { x: event.clientX, y: event.clientY }
    }}
    onPointerUp={event => { const pressed = hand.current !== null && !dragged.current && event.target === canvas.current; release(); if (pressed) onPress(event.clientX, event.clientY) }}
    onPointerCancel={release}
    onClickCapture={event => { if (!dragged.current) return; dragged.current = false; event.preventDefault(); event.stopPropagation() }}>
    <canvas ref={canvas} className="town-canvas" aria-hidden="true" />
    {children}
  </div>
}
