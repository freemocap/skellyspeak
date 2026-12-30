import { bodyOf, headOf, neckOf, type Part } from '../art/beetles'
import { DRESSED, FLAPS, butterfly } from '../art/butterflies'
import { css } from '../art/canvas'
import { shadeOf, type Plot } from '../art/garden'
import { kingBody, kingHead } from '../art/king'
import { RAMPS, type Ramp } from '../art/palette'
import type { Sprite } from '../art/pixels'
import type { Spot } from '../art/solid'
import type { Cartoon, Moment, Noise, Place, Reel, Stage } from './cartoon'
import { bootEater } from './cartoon-boot'
import { crownThief } from './cartoon-crown'
import { dozer } from './cartoon-doze'
import type { Gardener } from './gardener'
import { named, rounded } from './stage-bugs'
import { lit, litSprite, mirrored, type Daylight } from './stage-light'
import type { Scene } from './stage-scene'
import type { Specks } from './stage-specks'
import type { Store } from './stage-store'

/** Plays the small scenes, each of them on the morning after a night. The light goes out around whatever was there before and comes again
 * on the scene, and it goes out around what the joke was about, as in an old film. */

const ALL: readonly Cartoon[] = [crownThief, bootEater, dozer]
const cartoonOf = (nth: number): Cartoon => ALL[((Math.round(nth) % ALL.length) + ALL.length) % ALL.length]
/** So long the light needs to go out before a scene, to come on, and to go out after it, and so long it is dark if nothing else comes. */
const [LEAD, OPENS, CLOSES, DARK] = [0.26, 0.42, 0.62, 0.35]
/** So far around what it was all about it stays light for a moment. */
const NEAR = 31
/** How large he is on a computer, in pixels to the meter. */
const LARGE = 132
/** The hour of all of them, along `HOURS`: the sun has just come up. */
export const MORNING = 3.25
/** What can be heard in a scene, from the moment it is asked for. */
export const momentsOf = (nth: number): readonly Moment[] => cartoonOf(nth).moments.map(({ at, kind }) => ({ at: LEAD + at, kind }))
export const lastsFor = (nth: number): number => LEAD + cartoonOf(nth).seconds

/** The light around a place: it is all there, it comes, it goes, or it has gone. */
interface Light { does: 'stays' | 'opens' | 'closes' | 'shut'; age: number; quick: boolean; at: Place }

export interface Cartoons {
  /** Done when its light is out. `hears` is told of every noise at the moment when it is made. */
  play: (nth: number, hears?: (kind: Noise) => void) => Promise<void>
  /** Whatever is played is over, and the light comes on again. */
  cut: () => void
  /** Whether a scene is to be seen, and not the garden as it is. */
  readonly on: boolean
  /** Where he stands in it, as a share of the width, or null for where he always does; and how far he has been pushed from there. */
  readonly stands: number | null
  readonly moved: Place
  step: (seconds: number) => void
  behind: (paper: CanvasRenderingContext2D) => void
  before: (paper: CanvasRenderingContext2D) => void
  /** The dark around the light. */
  dark: (paper: CanvasRenderingContext2D) => void
}

export function createCartoons({ plot, store, specks, daylight, scene, gardener, him, meters, shake, sets }: {
  plot: () => Plot
  store: Store
  specks: Specks
  daylight: Daylight
  scene: Scene
  gardener: Gardener
  /** Where something is in the picture that is told from the middle of his chest, and the other way round. */
  him: (at: Spot) => Place
  meters: (at: Place) => Spot
  shake: (much: number) => void
  /** Everything is dark: the garden is made ready for a scene, or for whatever comes after it. */
  sets: (scene: boolean) => void
}): Cartoons {
  let now: { cartoon: Cartoon; reel: Reel | null; t: number; hears: (kind: Noise) => void; done: () => void } | null = null
  let light: Light = { does: 'stays', age: 0, quick: false, at: { x: 0, y: 0 } }
  let paper: CanvasRenderingContext2D | null = null
  const shines = (does: typeof light.does, at: Place, quick = false) => { light = { does, age: 0, quick, at } }
  const middle = (): Place => { const { width, height } = plot(); return { x: width / 2, y: height * 0.62 } }

  /** In the light of the hour, and turned around if it has to be. */
  const either = (made: Sprite, back: boolean) => { const own = litSprite(made, daylight.folk); return back ? mirrored(own) : own }

  const stage: Stage = {
    get plot() { return plot() },
    get foot() { const { rows } = plot(); return rows[Math.max(0, rows.length - 2)] },
    get right() { const { width, hedge } = plot(); return width - hedge },
    specks, him,
    get spout() { return him(gardener.from.spout) },
    get head() { return him(gardener.from.head) },
    get beside() { return him([0.42, 0, 0]).x },
    get tall() { return (him([1, 0, 0]).x - him([0, 0, 0]).x) / LARGE },
    get moved() { return cartoons.moved },
    put(name, make, x, y, { back = false, below = Infinity, wide = 1, high = 1, leans = 0 } = {}) {
      const { art, x: held, y: low } = store.lit(name, `${back} ${daylight.name}`, make, made => either(made, back))
      const left = back ? art.width - held : held
      if (below === Infinity && wide === 1 && high === 1 && Math.abs(leans) < 0.5) { paper?.drawImage(art, Math.round(x - left), Math.round(y - low)); return }
      // Row by row, so that its foot stays where it is while the top of it leans over.
      const tall = Math.max(0, Math.min(art.height, Math.round(low + (below - y) / high)))
      const across = Math.max(1, Math.round(art.width * wide)), topOf = (row: number) => Math.round(y - (low - row) * high)
      const asideOf = (row: number) => Math.round(leans * Math.max(0, 1 - row / Math.max(1, low)))
      for (let from = 0; from < tall;) {
        let to = from + 1
        while (to < tall && asideOf(to) === asideOf(from)) to += 1
        const top = topOf(from), under = topOf(to)
        if (under > top) paper?.drawImage(art, 0, from, art.width, to - from, Math.round(x - left * wide) + asideOf(from), top, across, under - top)
        from = to
      }
    },
    beetle(kind, own, pose, x, y, { back = false, body = true, head = true, below = Infinity } = {}) {
      const is = rounded(pose), names = named(kind, own, is), neck = typeof head === 'object' ? head : stage.neck(kind, is, x, y, back)
      if (body) stage.put(names.body, (): Part => kind === 'king' ? kingBody(is) : bodyOf(kind, own, is), x, y, { back })
      if (head) stage.put(names.head, (): Part => kind === 'king' ? kingHead(is) : headOf(kind, own, is), neck.x, neck.y, { back, below })
    },
    ahead(kind, own, pose) {
      const is = rounded(pose)
      store.ahead(named(kind, own, is).body, (): Part => kind === 'king' ? kingBody(is) : bodyOf(kind, own, is))
    },
    neck(kind, pose, x, y, back = false) { const neck = neckOf(kind, rounded(pose)); return { x: x + (back ? -neck.x : neck.x), y: y + neck.y } },
    fly(seed, beats, x, y, right = false, opens = 1) {
      const flap = Math.floor(((beats % FLAPS) + FLAPS) % FLAPS), make = () => ({ art: butterfly(seed, flap, 1, { opens }) })
      const { art } = store.lit(`fly ${seed % DRESSED} ${flap} ${opens}`, `${right} ${daylight.name}`, make, made => either(made, right))
      paper?.drawImage(art, Math.round(x) - (art.width >> 1), Math.round(y - art.height * 0.56))
    },
    shade(x, y, wide) {
      const broad = Math.max(6, Math.round(wide / 4) * 4)
      const { art } = store.get(`shade ${broad}`, () => ({ art: shadeOf(broad, Math.max(4, Math.round(broad / 5))) }))
      paper?.drawImage(art, Math.round(x - broad / 2), Math.round(y - art.height / 2) + 1)
    },
    stem(places, thick, ramp: Ramp = RAMPS.leaf) {
      const wideAt = typeof thick === 'number' ? () => thick : thick
      const each = (draw: (x: number, y: number, wide: number) => void) => {
        for (let nth = 1; nth < places.length; nth += 1) {
          const [a, b] = [places[nth - 1], places[nth]], steps = Math.max(1, Math.ceil(Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y))))
          for (let step = 0; step <= steps; step += 1) {
            const t = step / steps, wide = Math.max(1, Math.round(wideAt((nth - 1 + t) / (places.length - 1))))
            draw(Math.round(a.x + (b.x - a.x) * t - wide / 2), Math.round(a.y + (b.y - a.y) * t - wide / 2), wide)
          }
        }
      }
      if (!paper) return
      const { folk } = daylight, on = paper
      // All of its edge first, then all of it, and then the light on it.
      on.fillStyle = css(lit(ramp[0], folk)); each((x, y, wide) => on.fillRect(x - 1, y - 1, wide + 2, wide + 2))
      on.fillStyle = css(lit(ramp[3], folk)); each((x, y, wide) => on.fillRect(x, y, wide, wide))
      on.fillStyle = css(lit(ramp[5], folk)); each((x, y, wide) => { const third = Math.max(1, Math.round(wide * 0.3)); on.fillRect(x, y, third, third) })
    },
    streak(from, to, thick, much) {
      if (!paper || much <= 0) return
      const steps = Math.max(1, Math.ceil(Math.max(Math.abs(to.x - from.x), Math.abs(to.y - from.y))))
      paper.fillStyle = css(RAMPS.white[5]); paper.globalAlpha = Math.min(1, much)
      // It is thin where it begins and where it ends.
      for (let step = 0; step <= steps; step += 1) {
        const t = step / steps, wide = Math.max(1, Math.round(thick * Math.sin(Math.max(0.12, Math.min(0.9, t)) * Math.PI)))
        paper.fillRect(Math.round(from.x + (to.x - from.x) * t), Math.round(from.y + (to.y - from.y) * t - wide / 2), 1, wide)
      }
      paper.globalAlpha = 1
    },
    rustle(much, row) { if (row === undefined) plot().rows.forEach((_, nth) => scene.rustle(nth, much)); else scene.rustle(row, much) },
    shake,
  }

  /** How far the light reaches from its middle, if it reaches so far at most. */
  function reaches({ does, age, quick }: Light, most: number): number {
    if (does === 'shut') return 0
    if (does === 'opens') return most * Math.min(1, age / OPENS) ** 1.7
    if (quick) return most * (1 - Math.min(1, age / LEAD)) ** 1.4
    // Before it is gone for good, what it was all about is still in it for a moment.
    const t = Math.min(1, age / CLOSES)
    return t < 0.5 ? NEAR + (most - NEAR) * (1 - t / 0.5) ** 1.6 : t < 0.84 ? NEAR : NEAR * (1 - (t - 0.84) / 0.16)
  }
  function begins(): void {
    if (!now) return
    sets(true)
    now.reel = now.cartoon.play(stage)
    shines('opens', now.reel.looked(0))
  }
  function acts(t: number): void {
    const reel = now?.reel
    if (!reel) return
    gardener.acts(reel.him(t))
    const at = reel.looks?.(t)
    gardener.aim(at ? meters(at) : null, false)
  }
  function ends(): void { const was = now; now = null; gardener.acts(null); sets(false); was?.done() }

  const cartoons: Cartoons = {
    play(nth, hears = () => {}) {
      if (now) ends()
      shines('closes', middle(), true)
      return new Promise<void>(done => { now = { cartoon: cartoonOf(nth), reel: null, t: 0, hears, done } })
    },
    cut() {
      if (now) ends()
      if (light.does === 'shut' || light.does === 'closes') shines('opens', middle())
    },
    get on() { return Boolean(now?.reel) },
    get stands() { return now?.reel || (now && now.t >= LEAD) ? now.cartoon.stands ?? null : null },
    get moved() { return now?.reel?.moved?.(now.t - LEAD) ?? { x: 0, y: 0 } },
    step(dt) {
      light.age += dt
      if (light.does === 'opens' && light.age >= OPENS) shines('stays', light.at)
      if (light.does === 'shut' && light.age >= DARK && !now) shines('opens', middle())
      if (!now) return
      const was = now.t - LEAD
      now.t += dt
      const t = now.t - LEAD, passes = (at: number) => was < at && t >= at
      if (t >= 0 && !now.reel) begins()
      const { reel, cartoon, hears } = now
      if (!reel) return
      acts(t); reel.step(t, dt, passes)
      for (const { at, kind } of cartoon.moments) if (passes(at)) hears(kind)
      if (t >= cartoon.seconds - CLOSES && light.does !== 'closes') shines('closes', reel.looked(t))
      if (light.does === 'closes') light.at = reel.looked(t)
      if (t >= cartoon.seconds) { shines('shut', light.at); ends() }
    },
    behind(on) { paper = on; if (now?.reel) now.reel.behind(now.t - LEAD) },
    before(on) { paper = on; if (now?.reel) now.reel.before?.(now.t - LEAD) },
    dark(on) {
      if (light.does === 'stays') return
      const { width, height } = plot(), { x, y } = light.at
      const far = reaches(light, Math.hypot(Math.max(x, width - x), Math.max(y, height - y)) + 2)
      on.fillStyle = css(RAMPS.black[0])
      const [top, low] = [Math.max(0, Math.ceil(y - far)), Math.min(height, Math.floor(y + far))]
      if (far < 1 || low <= top) { on.fillRect(0, 0, width, height); return }
      on.fillRect(0, 0, width, top); on.fillRect(0, low, width, height - low)
      for (let row = top; row < low; row += 1) {
        const half = Math.sqrt(Math.max(0, far * far - (row + 0.5 - y) ** 2))
        const [left, right] = [Math.max(0, Math.round(x - half)), Math.min(width, Math.round(x + half))]
        if (left > 0) on.fillRect(0, row, left, 1)
        if (right < width) on.fillRect(right, row, width - right, 1)
      }
    },
  }
  return cartoons
}
