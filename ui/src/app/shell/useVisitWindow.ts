import { useEffect, useLayoutEffect, useState, type RefObject } from 'react'
import { NOTHING_COVERED, type Covered } from '../../features/world/covered'
import { reducedMotion } from '../../platform/appearance/motion'

const GROW = { duration: 420, easing: 'cubic-bezier(0.2, 0.9, 0.25, 1)' }
const FOLD = { duration: 240, easing: 'cubic-bezier(0.5, 0, 0.8, 0.4)', fill: 'forwards' as const }

/** Where a box lies inside another, measured in from each side. */
const within = (box: DOMRect, view: DOMRect) => ({ top: `${box.top - view.top}px`, right: `${view.right - box.right}px`, bottom: `${view.bottom - box.bottom}px`, left: `${box.left - view.left}px`, width: 'auto', height: 'auto' })

/** How much of the village a window hides: one end of it where there is room beside the
 * window, and otherwise its foot. */
function hidden(box: DOMRect, view: DOMRect): Covered {
  const beside = box.width < view.width * 0.6
  const onTheLeft = box.left + box.right < view.left + view.right
  return { left: beside && onTheLeft ? box.right - view.left : 0, right: beside && !onTheLeft ? view.right - box.left : 0, bottom: beside ? 0 : view.bottom - box.top }
}

/** A conversation held in the village is a window over it. It grows out of the card it was
 * opened from, `from`, and folds back towards it at the end; meanwhile the village is told
 * how much of it is hidden, so it can keep the two who are talking in view. */
export function useVisitWindow(open: boolean, holder: RefObject<HTMLElement | null>, from: RefObject<DOMRect | null>): { shown: boolean; covered: Covered } {
  const [shown, setShown] = useState(open)
  const [covered, setCovered] = useState<Covered>(NOTHING_COVERED)
  if (open && !shown) setShown(true)

  useLayoutEffect(() => {
    const element = holder.current
    const view = element?.parentElement
    if (!open || !shown || !element || !view) return
    let settled = true
    const measure = () => {
      const [box, room] = [element.getBoundingClientRect(), view.getBoundingClientRect()]
      if (settled && room.width > 0) setCovered(hidden(box, room))
    }
    measure()
    const start = from.current
    from.current = null
    const growing = start && !reducedMotion() ? element.animate?.([within(start, view.getBoundingClientRect()), within(element.getBoundingClientRect(), view.getBoundingClientRect())], GROW) : undefined
    if (growing) { settled = false; growing.onfinish = growing.oncancel = () => { settled = true; measure() } }
    const watch = new ResizeObserver(measure)
    watch.observe(element)
    watch.observe(view)
    return () => { growing?.cancel(); watch.disconnect() }
  }, [open, shown, holder, from])

  useEffect(() => {
    if (open || !shown) return
    const element = holder.current
    const folding = element && !reducedMotion() ? element.animate?.([{}, { transform: 'translateY(24%) scale(0.86)', opacity: 0 }], FOLD) : undefined
    const gone = () => { setShown(false); setCovered(NOTHING_COVERED) }
    if (!folding) { gone(); return }
    folding.onfinish = () => { gone(); folding.cancel() }
    return () => { folding.onfinish = null; folding.cancel() }
  }, [open, shown, holder])
  return { shown, covered }
}
