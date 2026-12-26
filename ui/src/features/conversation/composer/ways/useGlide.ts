import { useLayoutEffect, useRef, type RefObject } from 'react'
import { reducedMotion } from '../../../../platform/appearance/motion'

const placesOf = (area: HTMLElement | null) => new Map([...area?.querySelectorAll<HTMLElement>('[data-tile]') ?? []].map(node => [node.dataset.tile, node.getBoundingClientRect()]))

/** Lets tiles travel from where they were to where a change puts them. Pass the change to what this returns. One
 * that was not there before comes from the tile it names in `data-from`. */
export function useGlide(area: RefObject<HTMLElement | null>): (change: () => void) => void {
  const before = useRef<ReturnType<typeof placesOf> | null>(null)
  useLayoutEffect(() => {
    const from = before.current
    before.current = null
    if (!from || reducedMotion()) return
    for (const node of area.current?.querySelectorAll<HTMLElement>('[data-tile]') ?? []) {
      const was = from.get(node.dataset.tile) ?? from.get(node.dataset.from), is = node.getBoundingClientRect()
      if (!was || node.dataset.held !== undefined || !node.animate) continue
      const dx = was.left - is.left, dy = was.top - is.top
      // From the tray into the line it hops, and beside its neighbors it slides.
      if (dx || dy) node.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: `translate(${dx * 0.4}px, ${dy * 0.4 - (Math.abs(dy) > 20 ? 8 : 0)}px)`, offset: 0.55 }, { transform: 'none' }], { duration: 210, easing: 'ease-out' })
    }
  })
  return change => { before.current = placesOf(area.current); change() }
}
