import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type RefObject } from 'react'
import { boxOf, fitted, hiddenBy, moved, NARROW, placeOf, pulled, standing, type Box, type Edge, type Place } from '../../domain/world/window-place'
import { NOTHING_COVERED, type Covered } from '../../features/world/covered'
import { reducedMotion } from '../../platform/appearance/motion'

const GROW = { duration: 420, easing: 'cubic-bezier(0.2, 0.9, 0.25, 1)' }
const TURN = { duration: 260, easing: 'cubic-bezier(0.2, 0.9, 0.25, 1)' }
const FOLD = { duration: 240, easing: 'cubic-bezier(0.5, 0, 0.8, 0.4)', fill: 'forwards' as const }
/** From this width on, the coach has room beside the conversation. */
const ROOMY = 900
/** Its wooden frame stands this far around it. */
const [MARGIN, MARGIN_NARROW] = [14, 9]

/** Where the learner has put it, for wide spaces and for narrow ones. */
interface Kept { wide: Place | null; narrow: Place | null; expanded: boolean }
const KEPT = 'skellyspeak:talk:window'
function kept(): Kept {
  const nowhere: Kept = { wide: null, narrow: null, expanded: false }
  const place = (value: unknown): Place | null => Array.isArray(value) && value.length === 4 && value.every(share => typeof share === 'number' && Number.isFinite(share)) ? value as unknown as Place : null
  try {
    const { wide, narrow, expanded } = JSON.parse(localStorage.getItem(KEPT) ?? '{}') as Record<string, unknown>
    return { wide: place(wide), narrow: place(narrow), expanded: expanded === true }
  } catch { return nowhere }
}

const framed = ({ left, top, width, height }: Box) => ({ left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px` })

export interface VisitWindow {
  /** On screen, which it still is while it folds away. */
  shown: boolean
  /** How much of the village it hides, so that those who are talking can stand clear of it. */
  covered: Covered
  /** Wide enough for the coach beside the conversation. */
  roomy: boolean
  expanded: boolean
  toggle: () => void
  /** Takes hold of a side or a corner, or of the whole window by its top. */
  grab: (edge: Edge | null) => (event: PointerEvent<HTMLElement>) => void
  /** Moves the side that faces the village, for whoever uses a keyboard. */
  nudge: (pixels: number) => void
}

/** A conversation held in the village is a window over it. It grows out of the card it was
 * opened from, `from`, and folds back towards it at the end. In between it can be carried,
 * pulled at every side and spread over all there is; where it is put, it will open again.
 *
 * It is moved by hand, straight on the element: a conversation is far too much to render
 * again for every step of a pointer. `here` is whether the village is on screen at all. */
export function useVisitWindow({ open, here, holder, from }: { open: boolean; here: boolean; holder: RefObject<HTMLElement | null>; from: RefObject<DOMRect | null> }): VisitWindow {
  const [shown, setShown] = useState(open)
  const [covered, setCovered] = useState<Covered>(NOTHING_COVERED)
  const [roomy, setRoomy] = useState(false)
  const places = useRef<Kept | null>(null)
  places.current ??= kept()
  const [expanded, setExpanded] = useState(places.current.expanded)
  const box = useRef<Box | null>(null)
  /** Being carried or growing: the village waits with making room for where it comes to rest. */
  const moving = useRef(false)
  if (open && !shown) setShown(true)

  /** The element, the view it is in, and the part of that it may use: below what the
   * village shows along the top, except where it is spread over a narrow one. */
  const room = useCallback(() => {
    const element = holder.current
    const view = element?.parentElement?.getBoundingClientRect()
    if (!element || !view || view.width === 0) return null
    const narrow = view.width < NARROW
    const margin = narrow ? MARGIN_NARROW : MARGIN
    const row = element.parentElement!.querySelector('.town-hud > *')?.getBoundingClientRect()
    const top = narrow && places.current!.expanded || !row ? margin : row.bottom - view.top + margin
    return { element, view: { left: 0, top: 0, width: view.width, height: view.height }, space: { left: margin, top, width: view.width - 2 * margin, height: view.height - top - margin }, narrow }
  }, [holder])
  const put = useCallback((element: HTMLElement, next: Box) => { box.current = next; Object.assign(element.style, framed(next)) }, [])
  const rest = useCallback(() => {
    const found = room()
    if (!found || !box.current || moving.current) return
    setCovered(before => { const now = hiddenBy(box.current!, found.view); return before.left === now.left && before.right === now.right && before.bottom === now.bottom ? before : now })
    setRoomy(!found.narrow && box.current.width >= ROOMY)
  }, [room])
  /** Puts it where it belongs: where it was left, spread out, or where it stands by itself. */
  const lay = useCallback(() => {
    const found = room()
    if (!found || moving.current) return
    const { element, space, narrow } = found
    const place = places.current![narrow ? 'narrow' : 'wide']
    put(element, places.current!.expanded ? space : place ? boxOf(place, space) : standing(space, getComputedStyle(element).direction === 'rtl'))
    rest()
  }, [room, put, rest])
  const keep = useCallback((change: Partial<Kept>) => {
    places.current = { ...places.current!, ...change }
    localStorage.setItem(KEPT, JSON.stringify(places.current))
    setExpanded(places.current.expanded)
  }, [])

  const present = open && shown && here
  useLayoutEffect(() => {
    const element = holder.current
    if (!present || !element) return
    lay()
    const start = from.current
    from.current = null
    const view = element.parentElement!.getBoundingClientRect()
    const growing = start && box.current && !reducedMotion()
      ? element.animate?.([framed({ left: start.left - view.left, top: start.top - view.top, width: start.width, height: start.height }), framed(box.current)], GROW) : undefined
    if (growing) { moving.current = true; growing.onfinish = growing.oncancel = () => { moving.current = false; rest() } }
    const watch = new ResizeObserver(lay)
    watch.observe(element.parentElement!)
    return () => { growing?.cancel(); moving.current = false; watch.disconnect() }
  }, [present, holder, from, lay, rest])

  useEffect(() => {
    if (open || !shown) return
    const element = holder.current
    const folding = here && element && !reducedMotion() ? element.animate?.([{}, { transform: 'translateY(24%) scale(0.86)', opacity: 0 }], FOLD) : undefined
    const gone = () => { setShown(false); setCovered(NOTHING_COVERED) }
    if (!folding) { gone(); return }
    folding.onfinish = () => { gone(); folding.cancel() }
    return () => { folding.onfinish = null; folding.cancel() }
  }, [open, shown, here, holder])
  // On a page of its own the conversation is no window, and nothing of one may stay on it.
  useLayoutEffect(() => {
    if (shown && here) return
    const element = holder.current
    if (element) for (const side of ['left', 'top', 'width', 'height'] as const) element.style[side] = ''
    box.current = null
  }, [shown, here, holder])

  /** To somewhere else at once, for the eye to follow. */
  const turn = useCallback((change: () => void) => {
    const [element, before] = [holder.current, box.current]
    change()
    lay()
    if (element && before && box.current && !reducedMotion()) element.animate?.([framed(before), framed(box.current)], TURN)
  }, [holder, lay])
  const toggle = useCallback(() => turn(() => keep({ expanded: !places.current!.expanded })), [turn, keep])

  const grab = useCallback((edge: Edge | null) => (event: PointerEvent<HTMLElement>) => {
    const found = room()
    if (event.button !== 0 || !found || !box.current) return
    const { element, space, narrow } = found
    const grip = event.currentTarget
    const [x, y] = [event.clientX, event.clientY]
    let start = box.current
    let going = false
    const move = (now: globalThis.PointerEvent) => {
      const [across, down] = [now.clientX - x, now.clientY - y]
      if (!going) {
        if (Math.hypot(across, down) < 5) return
        going = moving.current = true
        element.dataset.moving = ''
        // Carried away from being spread out, it goes back to a size that can be carried.
        if (!edge && places.current!.expanded && !narrow) {
          const place = places.current!.wide
          const { width, height } = place ? boxOf(place, space) : standing(space)
          start = fitted({ width: Math.min(width, space.width * 0.8), height: Math.min(height, space.height * 0.86), left: x - element.parentElement!.getBoundingClientRect().left - width * ((x - element.getBoundingClientRect().left) / start.width), top: start.top }, space)
        }
      }
      // Along the bottom of a narrow space there is one way to move it: up and down by its top.
      put(element, edge || narrow ? pulled(start, narrow ? 'n' : edge!, across, down, space) : moved(start, across, down, space))
    }
    const done = () => {
      grip.removeEventListener('pointermove', move); grip.removeEventListener('pointerup', done); grip.removeEventListener('pointercancel', done)
      if (!going) return
      moving.current = false
      delete element.dataset.moving
      keep({ [narrow ? 'narrow' : 'wide']: placeOf(box.current!, space), expanded: false })
      rest()
    }
    grip.setPointerCapture?.(event.pointerId)
    grip.addEventListener('pointermove', move); grip.addEventListener('pointerup', done); grip.addEventListener('pointercancel', done)
  }, [room, put, keep, rest])

  const nudge = useCallback((pixels: number) => {
    const found = room()
    if (!found || !box.current) return
    const { element, space, narrow } = found
    const onTheRight = 2 * box.current.left + box.current.width > space.width
    put(element, narrow ? pulled(box.current, 'n', 0, -pixels, space) : pulled(box.current, onTheRight ? 'w' : 'e', onTheRight ? -pixels : pixels, 0, space))
    keep({ [narrow ? 'narrow' : 'wide']: placeOf(box.current, space), expanded: false })
    rest()
  }, [room, put, keep, rest])

  return { shown, covered, roomy: roomy && here, expanded, toggle, grab, nudge }
}
