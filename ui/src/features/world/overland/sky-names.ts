import type { Named } from '../art/sky'

/** What lies over the map or the sky already: the middle of it and its size, in CSS pixels. */
export interface Taken { x: number; y: number; w: number; h: number }

/** How many names there may be at once. */
const MOST = 46
const TALL = 16

/** Writes the names of planets, stars and constellations beside them, into `host`. Where two would lie on top of each
 * other, only the one that matters more is written. */
export function writeSkyNames(host: HTMLElement): { place: (things: readonly Named[], taken: readonly Taken[], say: (thing: Named) => string, hidden: (x: number, y: number) => boolean) => void; hide: () => void; clear: () => void } {
  const written = new Map<string, { el: HTMLElement; wide: number }>()
  return {
    place(things, taken, say, hidden) {
      const [width, height] = [host.clientWidth, host.clientHeight], full = [...taken], now = new Set<string>()
      for (const thing of things) {
        if (now.size >= MOST) break
        if (thing.x < 0 || thing.y < 0 || thing.x > width || thing.y > height || hidden(thing.x, thing.y)) continue
        const text = say(thing), key = `${thing.kind} ${text}`
        let entry = written.get(key)
        if (!entry) {
          const el = document.createElement('b')
          el.className = 'sky-name'
          el.dataset.kind = thing.kind
          el.textContent = text
          host.append(el)
          entry = { el, wide: el.offsetWidth || 60 }
          written.set(key, entry)
        }
        const { el, wide } = entry
        // Beside a star, on the side where there is room, and in the middle of a figure.
        const aside = thing.kind === 'figure' ? 0 : (thing.x + wide + 14 > width ? -1 : 1) * (wide / 2 + (thing.kind === 'planet' ? 14 : 9))
        const at = { x: thing.x + aside, y: thing.y, w: wide, h: TALL }
        if (hidden(at.x - wide / 2, at.y) || hidden(at.x + wide / 2, at.y) || full.some(other => Math.abs(other.x - at.x) < (other.w + at.w) / 2 + 4 && Math.abs(other.y - at.y) < (other.h + at.h) / 2)) continue
        full.push(at)
        now.add(key)
        if (el.hidden) el.hidden = false
        const nextTransform = `translate(${Math.round(at.x)}px,${Math.round(at.y)}px) translate(-50%,-50%)`
        if (el.style.transform !== nextTransform) el.style.transform = nextTransform
      }
      for (const [key, { el }] of written) if (!now.has(key) && !el.hidden) el.hidden = true
    },
    hide() { for (const { el } of written.values()) if (!el.hidden) el.hidden = true },
    clear() { for (const { el } of written.values()) el.remove(); written.clear() },
  }
}
