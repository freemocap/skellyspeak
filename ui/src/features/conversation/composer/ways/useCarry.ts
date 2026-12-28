import { useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from 'react'
import type { Placed } from '../../../../domain/conversation/building'

/** A word that is being pulled, and where it is on the screen. */
export interface Held { placed: Placed; left: number; top: number }

/** Lets a word be pulled into the line, along it and out of it. `onOver` says before how many other words it would
 * lie if it were let go now, or null where it is not over the line at all. */
export function useCarry({ area, row, rtl, disabled, onOver, onEnd }: {
  area: RefObject<HTMLElement | null>
  row: RefObject<HTMLElement | null>
  rtl: boolean
  disabled: boolean
  onOver: (placed: Placed, to: number | null) => void
  onEnd: (placed: Placed) => void
}) {
  const [held, setHeld] = useState<Held | null>(null)
  const pulled = useRef(false)
  /** `take` says which word it is, as soon as it really moves. */
  const carry = (take: () => Placed) => (down: ReactPointerEvent<HTMLElement>) => {
    if (down.button !== 0 || disabled) return
    const grip = (down.currentTarget.closest('[data-tile]') ?? down.currentTarget).getBoundingClientRect(), from = area.current!.getBoundingClientRect()
    let placed: Placed | null = null
    pulled.current = false
    const move = (event: PointerEvent) => {
      const dx = event.clientX - down.clientX, dy = event.clientY - down.clientY
      if (!placed && Math.hypot(dx, dy) < 6) return
      placed ??= take()
      pulled.current = true
      setHeld({ placed, left: grip.left - from.left + dx, top: grip.top - from.top + dy })
      const box = row.current!.getBoundingClientRect()
      const before = [...row.current!.querySelectorAll<HTMLElement>('[data-tile]')].filter(node => {
        const { left, width, top, bottom } = node.getBoundingClientRect(), middle = left + width / 2
        return node.dataset.tile !== placed!.key && (bottom < event.clientY || (top < event.clientY && (rtl ? middle > event.clientX : middle < event.clientX)))
      }).length
      onOver(placed, event.clientY < box.bottom + 14 && event.clientY > box.top - 40 ? before : null)
    }
    const up = () => {
      removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up)
      setHeld(null)
      if (placed) onEnd(placed)
      // The press that ends the pull is not one that adds or chooses the word.
      setTimeout(() => { pulled.current = false })
    }
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up)
  }
  return { held, carry, pulled }
}
