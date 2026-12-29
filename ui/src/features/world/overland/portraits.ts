import type { At } from '../../../domain/world/land'
import type { Point } from '../../../domain/world/walker'
import { bytesIn, letGo } from '../art/canvas'
import type { Tint } from '../town/light'
import { SOLID_IN, type Portrait } from '../town/portrait'
import { closest, type Camera, type Viewport } from './camera'
import { PER_TILE } from './dive'
import { coming, soft } from './motion'
import { offPage, onPage, type PageAt } from './page'

/** The villages that lie on the map as they are, for whoever is so close that the sign of a place would be too little. */

/** So many of them are kept: the one that somebody is going to, and the one that they were close to before. */
const MOST = 2
/** How long one takes to come, in seconds, and from which scale to which, by how close one gets on the map. */
const COMES = 0.35
const GROWS = [0.72, 0.98] as const
/** From where to where the light of the day comes, on the way down. */
const LIGHT = [1, 1.9] as const

/** Where a place stands on a page: in the middle of a tile, and at its lower edge. */
export const footOn = (on: PageAt, { lat, lon }: At): Point => { const { x, y } = onPage(on, lat, lon); return { x: Math.floor(x) + 0.5, y: Math.floor(y) + 1 } }
/** Where a spot of a village is on the globe, for whoever sees it at its place on a page. */
export function inVillage(on: PageAt, place: At, { x, y }: Point, village: { width: number; height: number }): At {
  const foot = footOn(on, place)
  return offPage(on, foot.x + (x - village.width / 2) / PER_TILE, foot.y - 0.5 + (y - village.height / 2) / PER_TILE)
}

const papersOf = ({ art, rim }: Portrait): HTMLCanvasElement[] => [art, ...rim.map(strip => strip.art)]

interface Kept { portrait: Portrait; /** How much of it has come, from 0 to 1. */ shown: number }

export class Portraits {
  private readonly kept = new Map<string, Kept>()
  /** One of them is still on its way. */
  moving = false

  /** `whereOf` says where the map has the place of one, `aside` how much is left of one that is not what this is about, and
   * `solid` how much of the soft edges of one is filled in, for whoever is about to see nothing but that village. */
  constructor(private readonly by: { whereOf: (portrait: Portrait) => At; aside: (place: string) => number; solid: (place: string) => number }) {}

  get bytes(): number { return bytesIn(...[...this.kept.values()].flatMap(({ portrait }) => papersOf(portrait))) }
  of(place: string): Portrait | null { return this.kept.get(place)?.portrait ?? null }
  /** `there`: it has been on the screen already. */
  add(portrait: Portrait, there = false): void {
    const before = this.kept.get(portrait.place)
    if (before && before.portrait !== portrait) letGo(...papersOf(before.portrait))
    this.kept.delete(portrait.place)
    this.kept.set(portrait.place, { portrait, shown: there ? 1 : before?.shown ?? 0 })
    for (const [place, { portrait: oldest }] of this.kept) if (this.kept.size > MOST) { letGo(...papersOf(oldest)); this.kept.delete(place) }
  }
  drop(): void {
    letGo(...[...this.kept.values()].flatMap(({ portrait }) => papersOf(portrait)))
    this.kept.clear()
  }

  tick(dt: number, atOnce: boolean): void {
    this.moving = false
    for (const one of this.kept.values()) if (one.shown < 1) { one.shown = atOnce ? 1 : Math.min(1, one.shown + dt / COMES); this.moving ||= one.shown < 1 }
  }

  /** How much of a place is to be seen as it is, from 0 to 1. */
  much(place: string, vp: Viewport, s: number): number {
    const one = this.kept.get(place)
    return one ? soft(one.shown) * coming(s, closest(vp) * GROWS[0], closest(vp) * GROWS[1]) : 0
  }
  /** Where one lies on the screen, and how large each of its pixels is there. */
  private lies(portrait: Portrait, vp: Viewport, eye: Camera, on: PageAt): { left: number; top: number; q: number } {
    const { whole, village } = portrait, q = eye.s / PER_TILE, p = onPage(on, eye.lat, eye.lon), foot = footOn(on, this.by.whereOf(portrait))
    return { left: vp.cx + (foot.x - p.x) * eye.s + (whole.left - village.width / 2) * q, top: vp.cy + (foot.y - 0.5 - p.y) * eye.s + (whole.top - village.height / 2) * q, q }
  }
  /** Whether one of them is all that is to be seen. */
  hides(vp: Viewport, eye: Camera, on: PageAt): boolean {
    return [...this.kept.values()].some(({ portrait }) => {
      if (this.much(portrait.place, vp, eye.s) * this.by.aside(portrait.place) < 1) return false
      const { left, top, q } = this.lies(portrait, vp, eye, on), { width, height } = portrait.whole, [across, down] = this.by.solid(portrait.place) === 1 ? [0, 0] : [SOLID_IN.x * q, SOLID_IN.y * q]
      return left + across <= 0 && top + down <= 0 && left + width * q - across >= vp.width && top + height * q - down >= vp.height
    })
  }
  draw(paper: CanvasRenderingContext2D, vp: Viewport, eye: Camera, on: PageAt): void {
    for (const { portrait } of this.kept.values()) {
      const much = this.much(portrait.place, vp, eye.s) * this.by.aside(portrait.place), solid = this.by.solid(portrait.place)
      if (much <= 0) continue
      const { left, top, q } = this.lies(portrait, vp, eye, on), whole = Math.abs(q - Math.round(q)) < 0.001
      const lay = (art: HTMLCanvasElement, across: number, down: number, alpha: number) => {
        const [x1, y1] = [Math.max(0, Math.floor(-across / q)), Math.max(0, Math.floor(-down / q))], [x2, y2] = [Math.min(art.width, Math.ceil((vp.width - across) / q)), Math.min(art.height, Math.ceil((vp.height - down) / q))]
        if (x2 <= x1 || y2 <= y1) return
        const [x, y] = [across + x1 * q, down + y1 * q]
        paper.globalAlpha = alpha
        paper.drawImage(art, x1, y1, x2 - x1, y2 - y1, whole ? Math.round(x) : x, whole ? Math.round(y) : y, (x2 - x1) * q, (y2 - y1) * q)
      }
      // Smaller than it is, its pixels would flicker.
      paper.imageSmoothingEnabled = q < 1.6 && !whole
      paper.imageSmoothingQuality = 'medium'
      lay(portrait.art, left, top, much)
      if (solid > 0) for (const { art, x, y } of portrait.rim) lay(art, left + x * q, top + y * q, much * solid)
      paper.imageSmoothingEnabled = false
      paper.globalAlpha = 1
    }
  }

  /** The light in which somebody sees all of it who is so close to a village: none of its own from as far off as the map goes,
   * and that of the day there once they are down. */
  light(place: string, vp: Viewport, s: number): Tint | null {
    const one = this.kept.get(place), much = one ? coming(s, closest(vp) * LIGHT[0], closest(vp) * LIGHT[1]) * soft(one.shown) : 0
    if (!one || much === 0 || one.portrait.tint.every(tone => tone === 255)) return null
    return one.portrait.tint.map(tone => Math.round(255 + (tone - 255) * much)) as unknown as Tint
  }
}
