import { clamp } from './motion'
import type { Taken } from './sky-names'
import { keepFor, type OverlandSpot, type Renewed } from './state'

/** Names are the larger the more people live there. The style sheet has the same sizes. */
const LETTERS_PX = [12, 12, 13, 14, 16, 19] as const

export interface PlaceName {
  spot: OverlandSpot
  text: string
  /** The middle of its upper edge, in CSS pixels. */
  x: number
  y: number
  size: number
  kind: 'free' | 'flag' | 'sight' | 'tangled'
  /** Seen from space, where a name is only writing. */
  far: boolean
  /** Skelly stands there. */
  here: boolean
  /** Somebody points at it, or has pressed it. */
  pointed: boolean
  /** Of two that are in each other's way, the one with the smaller number is written. */
  order: number
}

/** Writes the names of places into `host`, each as a button: pressing it is the way in. Where Skelly stands and what is
 * pointed at has its name whatever else is there. */
export function writePlaceNames(host: HTMLElement, onPress: (spot: OverlandSpot, event: MouseEvent) => void): {
  /** Says where there is something now, with what was `taken` before. */
  place: (names: readonly PlaceName[], taken: readonly Taken[]) => readonly Taken[]
  /** The place whose name something has happened on. */
  of: (target: EventTarget | null) => OverlandSpot | null
  /** The one that a finger means, in CSS pixels: browsers would take whatever button is somewhere near it. */
  under: (x: number, y: number) => OverlandSpot | null
  /** Whether somebody is on the way from a place at a height of `from` down to its name. */
  leadsTo: (spot: OverlandSpot, from: number, x: number, y: number) => boolean
  press: (spot: OverlandSpot) => void
  /** The same places have become something else: what is written stays. */
  renew: (now: Renewed) => void
  hide: () => void
  clear: () => void
} {
  const written = new Map<OverlandSpot, HTMLButtonElement>(), owners = new WeakMap<EventTarget, OverlandSpot>()
  /** How large the buttons among them are, which is up to the style sheet, by what they look like and say. */
  const sizes = new Map<string, readonly [number, number]>()
  const sizeOf = (el: HTMLElement) => {
    const key = `${el.className} ${el.textContent}`, known = sizes.get(key), size = known ?? [el.offsetWidth, el.offsetHeight] as const
    if (!known && size[0] > 0) sizes.set(key, size)
    return size
  }
  const ruler = document.createElement('canvas').getContext('2d'), widths = new Map<string, number>()
  function widthOf(text: string, size: number): number {
    const key = `${size} ${text}`, known = widths.get(key)
    if (known !== undefined) return known
    if (ruler) ruler.font = `600 ${LETTERS_PX[size]}px "Segoe UI", system-ui, sans-serif`
    const wide = (ruler?.measureText(text).width ?? text.length * LETTERS_PX[size] * 0.6) + 18
    widths.set(key, wide)
    return wide
  }
  /** Where they are written at the moment. */
  let boxes: { spot: OverlandSpot; x: number; y: number; w: number; h: number }[] = []
  const of = (target: EventTarget | null) => target ? owners.get(target) ?? null : null
  const pressed = (event: MouseEvent) => { const spot = of(event.target); if (spot) onPress(spot, event) }
  host.addEventListener('click', pressed)

  return {
    of,
    under(x, y) {
      // It may miss a name on the far side. On the near side is the place itself.
      const within = (below: number) => boxes.find(box => Math.abs(box.x - x) <= box.w / 2 && y >= box.y && y <= box.y + box.h + below)?.spot
      return within(0) ?? within(14) ?? null
    },
    leadsTo(spot, from, x, y) {
      const box = boxes.find(box => box.spot === spot)
      return box !== undefined && Math.abs(box.x - x) <= box.w / 2 && y >= from && y <= box.y + box.h
    },
    press(spot) { written.get(spot)?.click() },
    renew(now) {
      for (const [spot, el] of written) if (!now(spot)) el.remove()
      keepFor(written, now)
      for (const [spot, el] of written) owners.set(el, spot)
      boxes = boxes.flatMap(box => { const spot = now(box.spot); return spot ? [{ ...box, spot }] : [] })
    },
    place(names, taken) {
      const full = [...taken], now = new Set<OverlandSpot>(), wide = host.clientWidth
      boxes = []
      for (const name of [...names].sort((a, b) => a.order - b.order || a.y - b.y)) {
        const { spot, text, size, far } = name, first = name.here || name.pointed
        let [w, h] = [widthOf(text, size) - (far ? 8 : 0), LETTERS_PX[size] + 5]
        if (!first && full.some(other => Math.abs(other.x - name.x) < (other.w + w) / 2 + (far ? 5 : 0) && Math.abs(other.y - (name.y + h / 2)) < (other.h + h) / 2 + (far ? 3 : 1))) continue
        now.add(spot)
        let el = written.get(spot)
        if (!el) {
          el = document.createElement('button')
          el.type = 'button'
          el.dir = 'auto'
          host.append(el)
          written.set(spot, el)
          owners.set(el, spot)
        }
        if (el.textContent !== text) el.textContent = text
        el.className = name.here ? 'world-button primary place-name is-here' : name.pointed ? 'world-button place-name' : `place-name is-${name.kind} size-${size}${far ? ' is-far' : ''}`
        // Whoever uses the keys gets to all the others by turning the globe.
        el.tabIndex = first ? 0 : -1
        el.hidden = false
        if (first) { const [wider, higher] = sizeOf(el); w = Math.max(w, wider); h = Math.max(h, higher) }
        // One that has to be there does not go past the edge.
        const x = first && wide > w ? clamp(name.x, w / 2 + 6, wide - w / 2 - 6) : name.x
        // Several that have to be there stand under one another.
        let { y } = name
        if (first) for (const box of [...boxes].sort((a, b) => a.y - b.y)) if (Math.abs(box.x - x) < (box.w + w) / 2 && y < box.y + box.h && box.y < y + h) y = box.y + box.h + 2
        full.push({ x, y: y + h / 2, w, h })
        boxes.push({ spot, x, y, w, h })
        el.style.translate = `calc(${Math.round(x)}px - 50%) ${Math.round(y)}px`
      }
      for (const [spot, el] of written) {
        if (now.has(spot)) continue
        el.hidden = true
        if (written.size > 260) { el.remove(); written.delete(spot) }
      }
      return full
    },
    hide() {
      boxes = []
      for (const el of written.values()) el.hidden = true
    },
    clear() {
      host.removeEventListener('click', pressed)
      for (const el of written.values()) el.remove()
      written.clear()
    },
  }
}
