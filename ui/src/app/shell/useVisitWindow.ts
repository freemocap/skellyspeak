import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type RefObject } from 'react'
import { boxOf, fitted, hiddenBy, moved, NARROW, placeOf, pulled, standing, type Box, type Edge, type Place } from '../../domain/world/window-place'
import { NOTHING_COVERED, type Covered } from '../../features/world/covered'
import { reducedMotion } from '../../platform/appearance/motion'

const GROW = { duration: 420, easing: 'cubic-bezier(0.2, 0.9, 0.25, 1)' }
const TURN = { duration: 260, easing: 'cubic-bezier(0.2, 0.9, 0.25, 1)' }
/** On a phone the whole screen changes, which takes the eye a little longer. */
const UNFOLD = { duration: 520, easing: 'cubic-bezier(0.22, 0.9, 0.24, 1)' }
const FOLD = { duration: 240, easing: 'cubic-bezier(0.5, 0, 0.8, 0.4)', fill: 'forwards' as const }
/** From this width on, the coach has room beside the conversation. */
const ROOMY = 900
/** How far it keeps from the edges, and how far its wooden frame stands out around it. On a
 * narrow screen the frame runs off the edges. */
const [MARGIN, FRAME] = [14, 6]
const withFrame = ({ left, top, width, height }: Box): Box => ({ left: left - FRAME, top: top - FRAME, width: width + 2 * FRAME, height: height + 2 * FRAME })
/** Below this height the village's own top row makes way as well (features/world/town.css). */
const LOW = 550

/** Where the learner has put it, on a screen wide enough for a choice. */
interface Kept { wide: Place | null; expanded: boolean }
const KEPT = 'skellyspeak:talk:window'
function kept(): Kept {
  const place = (value: unknown): Place | null => Array.isArray(value) && value.length === 4 && value.every(share => typeof share === 'number' && Number.isFinite(share)) ? value as unknown as Place : null
  try {
    const { wide, expanded } = JSON.parse(localStorage.getItem(KEPT) ?? '{}') as Record<string, unknown>
    return { wide: place(wide), expanded: expanded === true }
  } catch { return { wide: null, expanded: false } }
}

/** What a conversation is opened from: a card, and where on it somebody's face is. */
export interface Opening { card: DOMRect; face: DOMRect | null }

const framed = ({ left, top, width, height }: Box) => ({ left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px` })

export interface VisitWindow {
  /** On screen, which it still is while it folds away. */
  shown: boolean
  /** How much of the village it hides, so that those who are talking can stand clear of it. */
  covered: Covered
  /** Wide enough for the coach beside the conversation. */
  roomy: boolean
  expanded: boolean
  /** It can be carried and pulled. On a narrow screen it cannot: it has nearly all of it. */
  movable: boolean
  toggle: () => void
  /** Takes hold of a side or a corner, or of the whole window by its top. */
  grab: (edge: Edge | null) => (event: PointerEvent<HTMLElement>) => void
  /** Moves the side that faces the village, for whoever uses a keyboard. */
  nudge: (pixels: number) => void
}

/** The paper of the card unfolds over the screen, and the face on it goes to its place at the
 * top. Nothing in between is laid out again, so a phone keeps up with it. */
function unfold(element: HTMLElement, { card, face }: Opening): Animation | undefined {
  const to = element.getBoundingClientRect()
  const edges = [card.top - to.top, to.right - card.right, to.bottom - card.bottom, card.left - to.left].map(edge => `${Math.max(0, edge)}px`)
  const place = element.querySelector<HTMLElement>('.talk-face > .portrait')
  if (face && place) {
    const at = place.getBoundingClientRect()
    if (at.width > 0) place.animate([{ transform: `translate(${face.left - at.left}px, ${face.top - at.top}px) scale(${face.width / at.width})`, transformOrigin: '0 0' }, { transform: 'none', transformOrigin: '0 0' }], UNFOLD)
  }
  return element.animate([{ clipPath: `inset(${edges.join(' ')})` }, { clipPath: 'inset(0px)' }], UNFOLD)
}

/** A conversation held in the village is a window over it. It grows out of the card it was
 * opened from, `from`, and folds back towards it at the end. In between it can be carried,
 * pulled at every side and spread over all there is; where it is put, it will open again.
 *
 * It is moved by hand, straight on the element: a conversation is far too much to render
 * again for every step of a pointer. `here` is whether the village is on screen at all. */
export function useVisitWindow({ open, here, holder, from }: { open: boolean; here: boolean; holder: RefObject<HTMLElement | null>; from: RefObject<Opening | null> }): VisitWindow {
  const [shown, setShown] = useState(open)
  const [covered, setCovered] = useState<Covered>(NOTHING_COVERED)
  const [roomy, setRoomy] = useState(false)
  const [movable, setMovable] = useState(true)
  /** On a phone it lies over the app's own bar as well, as long as nothing has to be read between them. */
  const [overBar, setOverBar] = useState(false)
  const places = useRef<Kept | null>(null)
  places.current ??= kept()
  const [expanded, setExpanded] = useState(places.current.expanded)
  const box = useRef<Box | null>(null)
  /** Being carried or growing: the village waits with making room for where it comes to rest. */
  const moving = useRef(false)
  if (open && !shown) setShown(true)

  /** The element, the view it is in, and the part of that it may use: below what the
   * village shows along the top, and on a narrow screen all of it, with the app's own bar
   * above it as well: there is nothing in that for somebody who is talking. */
  const room = useCallback(() => {
    const element = holder.current
    const view = element?.parentElement?.getBoundingClientRect()
    if (!element || !view || view.width === 0) return null
    const narrow = view.width < NARROW
    const all = { left: 0, top: 0, width: view.width, height: view.height }
    if (narrow) {
      const bar = document.querySelector('.topbar')?.getBoundingClientRect()
      // Something else to read may stand between them, and that has to stay in sight.
      const above = bar && Math.abs(bar.bottom - view.top) < 1 ? bar.height : 0
      return { element, view: all, space: { ...all, top: -above, height: view.height + above }, narrow }
    }
    const low = window.innerHeight <= LOW
    const row = low ? null : element.parentElement!.querySelector('.town-hud > *')?.getBoundingClientRect()
    const below = low ? FRAME : MARGIN
    const top = row ? row.bottom - view.top + MARGIN : below
    return { element, view: all, space: { left: MARGIN, top, width: view.width - 2 * MARGIN, height: view.height - top - below }, narrow }
  }, [holder])
  const put = useCallback((element: HTMLElement, next: Box) => { box.current = next; Object.assign(element.style, framed(next)) }, [])
  const rest = useCallback((arriving = false) => {
    const found = room()
    if (!found || !box.current || moving.current) return
    setCovered(before => {
      const { whole, ...now } = hiddenBy(withFrame(box.current!), found.view)
      // While it unfolds, the village around it is still there to see.
      return before.left === now.left && before.right === now.right && before.bottom === now.bottom && before.whole === (whole && !arriving) ? before : { ...now, whole: whole && !arriving }
    })
    setRoomy(!found.narrow && box.current.width >= ROOMY)
  }, [room])
  /** Puts it where it belongs: where it was left, spread out, or where it stands by itself. */
  const lay = useCallback((arriving = false) => {
    const found = room()
    if (!found || moving.current) return
    const { element, space, narrow } = found
    const place = narrow ? null : places.current!.wide
    put(element, places.current!.expanded ? space : place ? boxOf(place, space) : standing(space, getComputedStyle(element).direction === 'rtl'))
    setOverBar(space.top < 0)
    rest(arriving)
  }, [room, put, rest])
  const keep = useCallback((change: Partial<Kept>) => {
    places.current = { ...places.current!, ...change }
    localStorage.setItem(KEPT, JSON.stringify(places.current))
    setExpanded(places.current.expanded)
  }, [])

  // Known before it opens, because what unfolds has to be laid out for the place it is going to.
  useLayoutEffect(() => {
    const view = holder.current?.parentElement
    if (!view) return
    const measure = () => { const { width } = view.getBoundingClientRect(); if (width > 0) setMovable(width >= NARROW) }
    measure()
    const watch = new ResizeObserver(measure)
    watch.observe(view)
    return () => watch.disconnect()
  }, [holder])

  const present = open && shown && here
  useLayoutEffect(() => {
    const element = holder.current
    if (!present || !element) return
    const start = from.current
    from.current = null
    const grows = start !== null && !reducedMotion() && element.animate !== undefined
    lay(grows)
    const view = element.parentElement!.getBoundingClientRect()
    let growing: Animation | undefined
    if (grows && box.current && view.width < NARROW) growing = unfold(element, start)
    else if (grows && box.current) growing = element.animate([framed({ left: start.card.left - view.left, top: start.card.top - view.top, width: start.card.width, height: start.card.height }), framed(box.current)], GROW)
    if (growing) {
      moving.current = true
      element.dataset.arriving = ''
      growing.onfinish = growing.oncancel = () => { moving.current = false; delete element.dataset.arriving; rest() }
    }
    const watch = new ResizeObserver(() => lay())
    watch.observe(element.parentElement!)
    return () => { growing?.cancel(); moving.current = false; watch.disconnect() }
  }, [present, holder, from, lay, rest])

  // What lies under it is out of reach for a keyboard as well.
  useEffect(() => {
    if (!present || !overBar) return
    const bar = document.querySelector('.topbar')
    bar?.toggleAttribute('inert', true)
    return () => { bar?.toggleAttribute('inert', false) }
  }, [present, overBar])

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
    if (event.button !== 0 || !found || found.narrow || !box.current) return
    const { element, space } = found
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
        if (!edge && places.current!.expanded) {
          const place = places.current!.wide
          const { width, height } = place ? boxOf(place, space) : standing(space)
          start = fitted({ width: Math.min(width, space.width * 0.8), height: Math.min(height, space.height * 0.86), left: x - element.parentElement!.getBoundingClientRect().left - width * ((x - element.getBoundingClientRect().left) / start.width), top: start.top }, space)
        }
      }
      put(element, edge ? pulled(start, edge, across, down, space) : moved(start, across, down, space))
    }
    const done = () => {
      grip.removeEventListener('pointermove', move); grip.removeEventListener('pointerup', done); grip.removeEventListener('pointercancel', done)
      if (!going) return
      moving.current = false
      delete element.dataset.moving
      keep({ wide: placeOf(box.current!, space), expanded: false })
      rest()
    }
    grip.setPointerCapture?.(event.pointerId)
    grip.addEventListener('pointermove', move); grip.addEventListener('pointerup', done); grip.addEventListener('pointercancel', done)
  }, [room, put, keep, rest])

  const nudge = useCallback((pixels: number) => {
    const found = room()
    if (!found || found.narrow || !box.current) return
    const { element, space } = found
    const onTheRight = 2 * box.current.left + box.current.width > space.width
    put(element, pulled(box.current, onTheRight ? 'w' : 'e', onTheRight ? -pixels : pixels, 0, space))
    keep({ wide: placeOf(box.current, space), expanded: false })
    rest()
  }, [room, put, keep, rest])

  return { shown, covered, roomy: roomy && here, expanded, movable, toggle, grab, nudge }
}
