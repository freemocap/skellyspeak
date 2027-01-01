import type { At } from '../../../domain/world/land'
import { TONGUES } from '../../../domain/world/tongues'
import type { Taken } from './sky-names'

/** The names of languages, to be written over where they are spoken, those with the most land first. */
export interface TongueName extends At { id: string; code: string; name: string; weight: number }

export const TONGUE_NAMES: readonly TongueName[] = TONGUES.map(({ id, code, own, from }) => {
  // The middle of its land, or else the center nearest to that: nobody writes it over an ocean.
  const land = from.reduce((sum, { reach, strength }) => sum + reach * reach * strength, 0)
  const middle = [0, 1, 2].map(axis => from.reduce((sum, { at, reach, strength }) => sum + at[axis] * reach * reach * strength, 0) / land)
  const best = from.reduce((most, one) => { const near = one.at[0] * middle[0] + one.at[1] * middle[1] + one.at[2] * middle[2]; return near > most.near ? { one, near } : most }, { one: from[0], near: -Infinity }).one
  return { id, code, name: own, lat: best.lat, lon: best.lon, weight: Math.sqrt(land) }
}).sort((a, b) => b.weight - a.weight)

/** What to call a language for whoever looks at the map, beside what its speakers call it, and whether there are
 * villages where it can be learned. */
export interface Called { name: string; own: string; supported: boolean }

/** Both names in one line, with a star before what can be learned. */
export const inOneLine = ({ name, own, supported }: Called): string => `${supported ? '★ ' : ''}${name}${own === name ? '' : ` ${own}`}`

interface Written { el: HTMLElement; text: string; wide: number; high: number }

/** What a letter may reach out of its line, in many scripts. */
const EDGE = 4

/** Writes them into `host`, and none under what lies over the map. `where` is asked for every one of them, at every
 * turn of the globe, and so is what to call it: that is known a moment later, and may change. Those that are not to be
 * called anything are left out. On a flat sheet a name near the edge moves inwards until all of it is on the sheet. */
export function writeNames(host: HTMLElement, where: (at: At) => { x: number; y: number; front: number }, most: number, called: (code: string, own: string) => Called | null): { place: (covered: readonly Taken[], sheet?: { width: number; height: number }) => void; hide: () => void; clear: () => void } {
  const written = new Map<string, Written>()
  return {
    place(covered, sheet) {
      const inside = (at: number, long: number, all: number | undefined) => all === undefined ? at : Math.max(long / 2 + EDGE, Math.min(all - long / 2 - EDGE, at))
      const taken: { x: number; y: number; w: number; h: number }[] = []
      const now = new Set<string>()
      for (const name of TONGUE_NAMES) {
        if (now.size >= most) break
        const { x: right, y: down, front } = where(name)
        if (front < 0.32) continue
        const one = called(name.code, name.name)
        if (!one) continue
        const text = inOneLine(one)
        let entry = written.get(name.id)
        if (entry?.text !== text) {
          const el = entry?.el ?? document.createElement('b')
          el.className = 'tongue-name'
          el.dataset.size = name.weight > 2600 ? 'large' : name.weight > 1100 ? 'middle' : 'small'
          el.toggleAttribute('data-supported', one.supported)
          el.textContent = one.name
          if (one.own !== one.name) {
            const own = document.createElement('small')
            own.lang = name.code
            own.dir = 'auto'
            own.textContent = one.own
            el.append(own)
          }
          el.hidden = false
          if (!entry) host.append(el)
          entry = { el, text, wide: el.offsetWidth || 60, high: el.offsetHeight || 16 }
          written.set(name.id, entry)
        }
        const { el, wide, high } = entry, x = inside(right, wide, sheet?.width), y = inside(down, high, sheet?.height)
        if (taken.some(other => Math.abs(other.x - x) < (other.w + wide) / 2 + 8 && Math.abs(other.y - y) < (other.h + high) / 2 + 4) || covered.some(other => Math.abs(other.x - x) < (other.w + wide) / 2 && Math.abs(other.y - y) < (other.h + high) / 2)) continue
        taken.push({ x, y, w: wide, h: high })
        now.add(name.id)
        if (el.hidden) el.hidden = false
        const nextOpacity = String(Math.round(Math.min(1, (front - 0.32) * 5) * 100) / 100)
        if (el.style.opacity !== nextOpacity) el.style.opacity = nextOpacity
        const nextTransform = `translate(${Math.round(x)}px,${Math.round(y)}px) translate(-50%,-50%)`
        if (el.style.transform !== nextTransform) el.style.transform = nextTransform
      }
      for (const [id, { el }] of written) if (!now.has(id) && !el.hidden) el.hidden = true
    },
    hide() { for (const { el } of written.values()) if (!el.hidden) el.hidden = true },
    clear() { for (const { el } of written.values()) el.remove(); written.clear() },
  }
}
