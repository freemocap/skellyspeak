import type { Point } from '../../../domain/world/walker'

/** What lies over the drawn village: names, buttons, and the bubbles people speak in. All of
 * it rides on one layer that moves with the camera, so it never lags behind what it is for. */

/** Where something is, in world pixels. What has a box is covered by its element. Words that
 * lean stand beside whoever says them rather than over their head. */
export interface Spot extends Point { box?: { left: number; top: number; width: number; height: number }; leans?: 'left' | 'right' }

interface Pin { element: HTMLElement; spot: () => Spot | null | undefined; placed: string; lean: string }

export interface Pins {
  /** Keeps an element with something in the village, or lets go of it. */
  set: (key: string, element: HTMLElement | null, spot: Pin['spot']) => void
  /** How many CSS pixels a world pixel takes up. */
  scale: (unit: number) => void
  /** Moves everything along with the camera. `free` is the part of the view that nothing
   * covers, from its left to its right: names and words shift sideways to stay in it. */
  place: (eye: Point, free: { left: number; right: number }) => void
  clear: () => void
}

/** What stays free beside a label, and how far the widest one reaches, in CSS pixels. */
const GAP = 8
const REACH = 270
/** How far words lean over the head they come from, in world pixels. */
const OVER = 6

export function createPins(layer: HTMLElement): Pins {
  const pins = new Map<string, Pin>()
  let unit = 1
  let room = 0
  let layerTransform = ''

  /** Where a label starts, counted from what it belongs to. A percentage is of its own width. */
  const lean = (leans: Spot['leans'], left: number, right: number): string => {
    const from = leans === 'left' ? `calc(${OVER * unit}px - 100%)` : leans === 'right' ? `${-OVER * unit}px` : '-50%'
    const roomy = left > REACH && right > REACH || left < -REACH || right < -REACH
    return roomy ? from : `clamp(${GAP - Math.round(left)}px, ${from}, calc(${Math.round(right) - GAP}px - 100%))`
  }

  return {
    set(key, element, spot) { if (element) pins.set(key, { element, spot, placed: '', lean: '' }); else pins.delete(key) },
    scale(next) {
      unit = next
      layerTransform = ''
      layer.style.setProperty('--world-unit', `${unit}px`)
      for (const pin of pins.values()) pin.placed = ''
    },
    place(eye, free) {
      const nextTransform = `translate3d(${-eye.x * unit}px, ${-eye.y * unit}px, 0)`
      if (nextTransform !== layerTransform) { layerTransform = nextTransform; layer.style.transform = nextTransform }
      const wide = Math.max(0, Math.round((free.right - free.left) * unit) - 2 * GAP)
      if (wide !== room) { room = wide; layer.style.setProperty('--label-room', `${room}px`) }
      for (const pin of pins.values()) {
        const spot = pin.spot()
        if (!spot) continue
        const { style } = pin.element
        const { box } = spot
        const placed = `translate3d(${(spot.x + (box?.left ?? 0)) * unit}px, ${(spot.y + (box?.top ?? 0)) * unit}px, 0)`
        if (placed !== pin.placed) {
          pin.placed = placed
          style.transform = placed
          if (box) { style.width = `${box.width * unit}px`; style.height = `${box.height * unit}px` }
        }
        const middle = spot.x + (box ? box.left + box.width / 2 : 0)
        const stands = lean(spot.leans, (middle - free.left) * unit, (free.right - middle) * unit)
        if (stands !== pin.lean) { pin.lean = stands; style.setProperty('--label-lean', stands) }
      }
    },
    clear() { pins.clear() },
  }
}
