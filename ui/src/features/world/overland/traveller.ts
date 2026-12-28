import { kmTo, type At } from '../../../domain/world/land'
import { hash2 } from '../../../domain/world/noise'
import { BOAT, STROKES } from '../art/boat'
import { css, mirrorOf } from '../art/canvas'
import { RAMPS } from '../art/palette'
import { PERSON, WALK_FRAMES, type Facing } from '../art/people'
import { getMarks } from './marks'
import { clamp } from './motion'
import { shadeOf } from './ring-painter'

/** Skelly as one sees him, from space as well as from close by: on his feet on land, and in his boat on the water. At a
 * coast he hops from one to the other, and the boat comes out of his backpack or goes back into it. */

/** How long a hop takes, in seconds, and how high it is, in pixels of his art. */
const [HOPS, HIGH] = [0.3, 9]
/** How much deeper he is in the boat than on his feet. */
const SITS = 4
/** Where his backpack is, behind him and above his feet. */
const PACK = [5, 13] as const
/** He leaves foam on the water and a little dust on land: how long each can be seen, in seconds, and about how far apart
 * they lie, in pixels of his art. */
const [FOAMS, DUSTS] = [0.9, 0.35], [FOAMY, DUSTY] = [4, 9]
/** The foam begins where his boat ends, so many of those pixels behind him. */
const STERN = 13
/** How long the water splashes where he lands in the boat. */
const SPLASHES = 0.35
const FOAM = css(RAMPS.water[5]), DUST = css(RAMPS.sand[5])

type Where = (at: At) => { x: number; y: number; front: number }
interface Look { face: Facing; left: boolean }

export class Traveller {
  /** From 0, on his feet, to 1, in the boat. Anything between is a hop. */
  aboard: number
  private steps = 0
  private rocks = 0
  private splash = 0
  /** Where he has been a moment ago, and how far he had come by then, in kilometers. */
  private track: { at: At; km: number; age: number; wet: boolean }[] = []

  constructor(afloat: boolean) { this.aboard = Number(afloat) }

  /** Something of him still moves, even if he has arrived. */
  get moving(): boolean { return this.aboard % 1 !== 0 || this.track.length > 0 || this.splash > 0 }

  /** Lets some seconds pass. `haste` is how fast he is, from standing still at 0 to a run at 1. */
  tick(dt: number, at: At, { afloat, haste, still }: { afloat: boolean; haste: number; still: boolean }): void {
    if (still) { Object.assign(this, { aboard: Number(afloat), steps: 0, rocks: 0, splash: 0, track: [] }); return }
    const before = this.aboard
    this.aboard = afloat ? Math.min(1, before + dt / HOPS) : Math.max(0, before - dt / HOPS)
    this.splash = before < 1 && this.aboard === 1 ? SPLASHES : Math.max(0, this.splash - dt)
    this.steps = haste > 0 ? this.steps + dt * (afloat ? 3 + 5 * haste : 7 + 8 * haste) : 0
    this.rocks += dt * (2.4 + 2.6 * haste)
    for (const one of this.track) one.age += dt
    this.track = this.track.filter(({ age, wet }) => age < (wet ? FOAMS : DUSTS))
    const last = this.track[this.track.length - 1]
    if (haste > 0.1 && this.aboard % 1 === 0 && (!last || last.age > 0.025)) this.track.push({ at: { ...at }, km: last ? last.km + kmTo(last.at, at) : 0, age: 0, wet: afloat })
  }

  /** Draws him so that he stands at a spot of the globe, `k` times as large as his art. `where` says where a spot is on
   * this paper. */
  draw(paper: CanvasRenderingContext2D, at: At, where: Where, k: number, { face, left }: Look): void {
    const { x, y } = where(at), { aboard } = this, { skelly, boat: { [face]: boat } } = getMarks(), much = paper.globalAlpha, back = left && face === 'side'
    const put = (art: HTMLCanvasElement, bottom: number, [ax, ay]: readonly [number, number], { size = k, rows = art.height, behind = 0 } = {}) =>
      paper.drawImage(back ? mirrorOf(art) : art, 0, 0, art.width, rows, Math.round(x - (back ? art.width - ax : ax) * size + (back ? behind : -behind)), Math.round(bottom - ay * size), Math.round(art.width * size), Math.round(rows * size))
    this.drawTrack(paper, where, k, x, y)
    const sea = y + (SITS + Math.round(Math.sin(this.rocks) * 0.8)) * k, [feet, keel] = [[PERSON.anchorX, PERSON.anchorY], [BOAT.anchorX, BOAT.anchorY]] as const
    if (aboard === 1) put(boat.rowed[this.steps > 0 ? Math.floor(this.steps) % STROKES : STROKES - 1], sea, keel)
    else {
      const up = Math.sin(Math.PI * aboard) * HIGH * k, out = clamp((aboard - 0.2) / 0.5, 0, 1), size = Math.ceil(out * 3) / 3, inside = (1 - out) ** 2
      if (aboard < 0.6) { const shade = shadeOf(12); paper.drawImage(shade, Math.round(x - 6 * k), Math.round(y - 3 * k), shade.width * k, shade.height * k) }
      if (size > 0) put(boat.empty, y + SITS * k - inside * (PACK[1] * k + up), keel, { size: k * size, behind: face === 'side' ? inside * PACK[0] * k : 0 })
      // His legs go into the boat as he comes down.
      put(skelly[face][aboard > 0 ? 1 : this.steps > 0 ? Math.floor(this.steps) % WALK_FRAMES : 0], y + aboard * k - up, feet, { rows: aboard > 0.7 ? PERSON.height - Math.round((aboard - 0.7) * 26) : PERSON.height })
      if (out === 1) put(boat.side, y + SITS * k, keel)
    }
    if (this.splash > 0) {
      const gone = 1 - this.splash / SPLASHES
      paper.fillStyle = FOAM
      paper.globalAlpha = much * (1 - gone * gone)
      for (const [side, high] of [[-1, 7], [1, 7], [-1.5, 4], [1.5, 4]]) paper.fillRect(Math.round(x + side * (9 + gone * 7) * k), Math.round(sea - Math.sin(Math.PI * gone) * high * k), 2 * k, k)
    }
    paper.globalAlpha = much
  }

  /** Foam and dust lie at even distances and stay where they are, however many pictures there are in a second. */
  private drawTrack(paper: CanvasRenderingContext2D, where: Where, k: number, x: number, y: number): void {
    const much = paper.globalAlpha, spots = this.track.map(one => ({ ...one, ...where(one.at) }))
    const dot = (px: number, py: number, size: number) => paper.fillRect(Math.round(px), Math.round(py), size * k, k)
    for (let nth = 1; nth < spots.length; nth += 1) {
      const [from, to] = [spots[nth - 1], spots[nth]], { wet } = from, km = to.km - from.km, long = Math.hypot(to.x - from.x, to.y - from.y)
      // Where nobody has seen him he was much too fast for it.
      if (wet !== to.wet || Math.min(from.front, to.front) < 0.05 || km <= 0 || long < 0.01 || long > 60 * k) continue
      const apart = 2 ** Math.round(Math.log2((wet ? FOAMY : DUSTY) * k * km / long)), [dx, dy] = [(to.x - from.x) / long, (to.y - from.y) / long]
      paper.fillStyle = wet ? FOAM : DUST
      for (let one = Math.ceil(from.km / apart); one * apart < to.km; one += 1) {
        const share = (one * apart - from.km) / km, gone = Math.min(1, (from.age + (to.age - from.age) * share) / (wet ? FOAMS : DUSTS)), [px, py] = [from.x + dx * long * share, from.y + dy * long * share]
        paper.globalAlpha = much * (1 - gone) ** 1.4 * (wet ? 0.9 : 0.6)
        if (!wet) { const up = py - (1 + gone * 4) * k, size = gone < 0.5 ? 2 : 1; for (let row = 0; row < size; row += 1) dot(px, up - row * k, size); continue }
        if (Math.hypot(x - px, (y - py) * 1.6) < STERN * k) continue
        // What the boat has parted drifts apart and falls to pieces, and what the paddle has stirred up settles between it.
        const sea = py + SITS * k, foam = (off: number, long: number) => { for (let step = 0; step < long; step += 1) dot(px - dy * off * k + dx * step * k, sea + dx * off * 0.5 * k + dy * step * k, 1) }
        for (const side of [-1, 1]) { const luck = hash2(one, side, 7); if (luck > gone * 0.9) foam(side * (2.5 + 9 * gone + luck * 2), 1 + Math.round(3.4 * luck * (1 - gone))) }
        if (gone < 0.5 && hash2(one, 0, 8) > 0.35 + gone) foam((hash2(one, 1, 9) - 0.5) * 5, 2)
      }
    }
    paper.globalAlpha = much
  }
}
