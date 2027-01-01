import { drawing, toCanvas } from '../art/canvas'
import { glyph, type GlyphName } from '../art/glyphs'
import { crispScale } from '../PixelArt'
import { clamp } from './motion'
import type { Taken } from './sky-names'
import { keepFor, type OverlandSpot, type Renewed } from './state'

/** Names are the larger the more people live there. The style sheet has the same sizes. */
const LETTERS_PX = [12, 12, 13, 14, 16, 19] as const
/** How large the pixels of a sign are. */
const SIGN = 1.5

/** Something that there is to do in a place, and what that is called. */
export interface PlaceSign { glyph: GlyphName; word: string }

export interface PlaceName {
  spot: OverlandSpot
  text: string
  /** What there is to do there. Where names are not wanted, or have no room, the signs stand there without one. */
  signs: readonly PlaceSign[]
  bare: boolean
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
  /** Says where there is something now, with what was `taken` before. Signs alone do not stand on `him` either, who walks
   * about there. */
  place: (names: readonly PlaceName[], taken: readonly Taken[], him?: Taken | null) => readonly Taken[]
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
  /** How large the buttons among them are, which is up to the style sheet, by what they look like and say. In a narrow window
   * some of them have two rows. */
  const sizes = new Map<string, readonly [number, number]>()
  let sizedFor = 0
  const sizeOf = (el: HTMLElement) => {
    if (sizedFor !== host.clientWidth) { sizes.clear(); sizedFor = host.clientWidth }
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
  /** How large all the signs of a place are together. */
  const signsSize = (signs: readonly PlaceSign[]): readonly [number, number] => {
    const pixel = crispScale(SIGN), all = signs.map(({ glyph: name }) => glyph(name))
    return [all.reduce((sum, { width }) => sum + width * pixel + 2, 0), Math.max(0, ...all.map(({ height }) => height * pixel))]
  }
  const contents = new WeakMap<HTMLElement, string>()
  /** Puts a name and its signs into a button, each with its word for whoever points at it. */
  function fill(el: HTMLElement, { text, signs }: PlaceName, bare: boolean): void {
    const says = [bare ? '' : text, ...signs.map(({ glyph, word }) => `${glyph} ${word}`)].join('|')
    if (contents.get(el) === says) return
    contents.set(el, says)
    if (signs.length === 0) { el.textContent = text; el.removeAttribute('aria-label'); return }
    const row = document.createElement('span'), pixel = crispScale(SIGN)
    row.className = 'place-signs'
    for (const { glyph: name, word } of signs) {
      const art = toCanvas(glyph(name)), { art: own, paint } = drawing(art.width, art.height), small = document.createElement('small')
      paint?.drawImage(art, 0, 0)
      own.className = 'pixel-art'
      own.style.width = `${art.width * pixel}px`
      own.style.height = `${art.height * pixel}px`
      small.textContent = word
      row.append(own, small)
    }
    el.replaceChildren(...(bare ? [] : [text]), row)
    el.setAttribute('aria-label', [text, ...signs.map(({ word }) => word)].join(', '))
  }
  /** How large something is as it is written, or with its signs alone. */
  function sizeAs({ text, signs, size, far }: PlaceName, bare: boolean): readonly [number, number] {
    const [across, high] = signsSize(signs), some = signs.length > 0
    return bare ? [across + 4, high + 4] : [widthOf(text, size) - (far ? 8 : 0) + (some ? across + 4 : 0), Math.max(LETTERS_PX[size] + 5, some ? high + 2 : 0)]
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
    place(names, taken, him = null) {
      const full = [...taken], now = new Set<OverlandSpot>(), wide = host.clientWidth
      boxes = []
      /** Whether it would lie on something else. */
      const over = (name: PlaceName, bare: boolean) => {
        const [w, h] = sizeAs(name, bare), { x, far } = name, y = name.y + h / 2
        return (other: Taken) => Math.abs(other.x - x) < (other.w + w) / 2 + (far ? 5 : 0) && Math.abs(other.y - y) < (other.h + h) / 2 + (far ? 3 : 1)
      }
      const write = (name: PlaceName, bare: boolean) => {
        const { spot, size, far } = name, first = name.here || name.pointed
        let [w, h] = sizeAs(name, bare)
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
        fill(el, name, bare)
        const nextClass = name.here ? 'world-button primary place-name is-here' : name.pointed ? 'world-button place-name' : bare ? `place-name is-bare${far ? ' is-far' : ''}` : `place-name is-${name.kind} size-${size}${far ? ' is-far' : ''}`
        if (el.className !== nextClass) el.className = nextClass
        // Whoever uses the keys gets to all the others by turning the globe.
        const nextTab = first ? 0 : -1
        if (el.tabIndex !== nextTab) el.tabIndex = nextTab
        if (el.hidden) el.hidden = false
        if (first) { const [wider, higher] = sizeOf(el); w = Math.max(w, wider); h = Math.max(h, higher) }
        // One that has to be there does not go past the edge, nor under what stands at the side of the map.
        let { x } = name
        if (first && wide > w) {
          for (const side of taken) {
            const by = (side.w + w) / 2 + 4 - Math.abs(side.x - x)
            if (by > 0 && by < w / 2 && Math.abs(side.y - (name.y + h / 2)) < (side.h + h) / 2) x += side.x > x ? -by : by
          }
          x = clamp(x, w / 2 + 6, wide - w / 2 - 6)
        }
        // Several that have to be there stand under one another.
        let { y } = name
        if (first) for (const box of [...boxes].sort((a, b) => a.y - b.y)) if (Math.abs(box.x - x) < (box.w + w) / 2 && y < box.y + box.h && box.y < y + h) y = box.y + box.h + 2
        full.push({ x, y: y + h / 2, w, h })
        boxes.push({ spot, x, y, w, h })
        const nextTranslate = `calc(${Math.round(x)}px - 50%) ${Math.round(y)}px`
        if (el.style.translate !== nextTranslate) el.style.translate = nextTranslate
      }
      const sorted = [...names].sort((a, b) => a.order - b.order || a.y - b.y), others = sorted.filter(name => !name.here && !name.pointed)
      for (const name of sorted) if (name.here || name.pointed) write(name, false)
      // No name takes the room of what there is to play in another place.
      const kept = new Map<PlaceName, Taken>(), isFree = (isOver: (other: Taken) => boolean) => !full.some(isOver) && ![...kept.values()].some(isOver)
      for (const name of others) if (name.signs.length > 0) {
        const [w, h] = sizeAs(name, true), isOver = over(name, true)
        if (isFree(isOver) && !(him && isOver(him))) kept.set(name, { x: name.x, y: name.y + h / 2, w, h })
      }
      for (const name of others) {
        const signs = kept.delete(name)
        if (!name.bare && isFree(over(name, false))) write(name, false)
        else if (signs) write(name, true)
      }
      for (const [spot, el] of written) {
        if (now.has(spot)) continue
        if (!el.hidden) el.hidden = true
        if (written.size > 260) { el.remove(); written.delete(spot) }
      }
      return full
    },
    hide() {
      boxes = []
      for (const el of written.values()) if (!el.hidden) el.hidden = true
    },
    clear() {
      host.removeEventListener('click', pressed)
      for (const el of written.values()) el.remove()
      written.clear()
    },
  }
}
