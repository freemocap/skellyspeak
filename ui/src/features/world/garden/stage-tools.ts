import { css } from '../art/canvas'
import { dewdrop } from '../art/icons'
import { RAMPS } from '../art/palette'
import type { Spot } from '../art/solid'
import type { Gardener } from './gardener'
import { FLIES } from './night'
import type { Beds } from './stage-beds'
import type { Specks } from './stage-specks'
import type { Store } from './stage-store'

/** What comes out of whatever he holds: drops of dew from the slingshot, sound out of the horn, and water out of the can. */

interface Place { x: number; y: number }
interface Drop {
  bug: number
  age: number
  /** So many in a row were right. */
  chain: number
  from: Place
  to: Place
  bounces: boolean
  there: boolean
  trail: Place[]
}

export interface Tools {
  /** A drop flies to this beetle, and hops off its back if it was the wrong one. */
  shoots: (bug: number, bounces: boolean, chain: number) => void
  /** Water comes down on a plant, for so long. */
  waters: (plant: number, power: number, seconds: number) => void
  /** `sound` is how loud somebody speaks into the horn. */
  step: (seconds: number, sound: number) => void
  draw: (paper: CanvasRenderingContext2D) => void
  /** Whatever is in the air is gone. */
  clear: () => void
}

/** Of what flies to a beetle, so much of its way is over before it leaves the band. */
const LEAVES_AT = 0.05
/** With so many right ones in a row, what he shoots is of gold. */
export const GOLDEN = 5
/** So long it goes on hopping away, and so many places back it leaves a streak. */
const [HOPS, STREAK] = [0.8, 7]
/** From the moment he tips the can until the water is where it should be. */
const FALLS = 0.72
/** So quickly the drop turns over. */
const TURNS = 11

export function createTools({ still, store, specks, gardener, beds, seen, target, startle, idles }: {
  still: boolean
  store: Store
  specks: Specks
  gardener: Gardener
  beds: Beds
  /** Where something is in the picture that is told from the middle of his chest. */
  seen: (at: Spot) => Place
  /** Where something hits a beetle, or null once it is gone. */
  target: (bug: number) => Place | null
  startle: (bug: number) => void
  /** Whether he has the can and nothing else to do. */
  idles: () => boolean
}): Tools {
  let drops: Drop[] = [], sounds: { age: number; much: number }[] = [], water = { plant: 0, power: 0, left: 0, wets: 0 }
  let [clock, sounded, putters] = [0, 0, 3]

  function flies(dt: number): void {
    for (const drop of drops) {
      drop.age += dt
      if (!drop.there) drop.to = target(drop.bug) ?? drop.to
      if (drop.age < FLIES || drop.there) continue
      drop.there = true
      if (drop.bounces) { startle(drop.bug); specks.splash(drop.to.x, drop.to.y, drop.to.y + 24, 0.05) }
    }
    drops = drops.filter(({ age, bounces }) => age < (bounces ? FLIES + HOPS : FLIES))
  }
  function dropAt({ age, from, to, bounces }: Drop): Place | null {
    const t = (age - LEAVES_AT) / (FLIES - LEAVES_AT)
    if (t < 0) return null
    if (t <= 1) {
      const bows = Math.sin(t * Math.PI) * Math.min(18, Math.abs(to.x - from.x) * 0.05)
      return { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t - bows }
    }
    // It hops off the shell as if it were a ball, turning over.
    const after = age - FLIES
    return bounces ? { x: to.x - after * 58 + Math.sin(after * 16) * 3, y: to.y - 175 * after + 360 * after * after } : null
  }
  /** The same drop, of dew or of gold. */
  const drawn = (turns: number, golden: boolean) => store.get(`dew ${turns} ${golden}`, () => {
    const art = dewdrop(turns), gilded = (tone: number) => { const nth = RAMPS.dew.indexOf(tone); return nth < 0 ? tone : RAMPS.gold[nth] }
    return { art: golden ? { ...art, data: art.data.map(gilded) } : art }
  }).art
  function falling(paper: CanvasRenderingContext2D, drop: Drop): void {
    const at = dropAt(drop), golden = drop.chain >= GOLDEN, streak = golden ? RAMPS.gold : RAMPS.dew
    if (!at) return
    drop.trail = [at, ...drop.trail].slice(0, STREAK)
    if (golden && Math.random() < 0.5) specks.sparks(at.x, at.y, 1, 12)
    // The way it has come, which gets thinner.
    if (!still) for (let nth = 1; nth < drop.trail.length; nth += 1) {
      const [a, b] = [drop.trail[nth - 1], drop.trail[nth]], steps = Math.max(1, Math.ceil(Math.hypot(a.x - b.x, a.y - b.y)))
      for (let part = 0; part < steps; part += 1) {
        const share = 1 - (nth - 1 + part / steps) / (STREAK - 1), wide = Math.max(1, Math.round(4 * share)), t = part / steps
        paper.globalAlpha = Math.max(0, share) * 0.7
        paper.fillStyle = css(streak[share > 0.6 ? 4 : 3])
        paper.fillRect(Math.round(a.x + (b.x - a.x) * t - wide / 2), Math.round(a.y + (b.y - a.y) * t - wide / 2), 1, wide)
      }
    }
    paper.globalAlpha = 1
    const art = drawn(Math.floor(clock * TURNS) % 6, golden)
    paper.drawImage(art, Math.round(at.x - art.width / 2), Math.round(at.y - art.height / 2))
  }

  /** Bows of sound, the wider the louder it was. */
  function hums(dt: number, much: number): void {
    sounds = sounds.filter(one => (one.age += dt) < 0.5)
    sounded -= dt
    if (much > 0.08 && sounded <= 0) { sounds.push({ age: 0, much }); sounded = 0.1 }
  }
  function waves(paper: CanvasRenderingContext2D): void {
    if (sounds.length === 0) return
    const { horn, points } = gardener.from, from = seen(horn), turn = Math.atan2(-points[1], points[0])
    for (const { age, much } of sounds) {
      const r = 5 + age * (50 + much * 60), wide = (0.35 + much * 0.4) * (1 - age * 0.5)
      const thick = Math.max(1, Math.round((1 - age * 2) * (1 + much * 2)))
      paper.fillStyle = css(age < 0.18 ? RAMPS.cream[5] : RAMPS.gold[4])
      paper.globalAlpha = Math.max(0, 1 - age * 2)
      for (let way = -wide; way <= wide; way += 0.7 / r) {
        paper.fillRect(Math.round(from.x + Math.cos(turn + way) * r), Math.round(from.y + Math.sin(turn + way) * r), thick, thick)
      }
    }
    paper.globalAlpha = 1
  }

  /** By day he waters something now and then, for as long as somebody looks at the garden. */
  function lingers(dt: number): void {
    if (still || !idles() || beds.many === 0 || (putters -= dt) > 0) return
    const { x, y } = seen(gardener.from.spout)
    const far = (nth: number) => { const at = beds.foot(nth); return Math.abs(at.x - x - 30) + (at.y < y + 16 ? 999 : 0) }
    putters = 5 + Math.random() * 5
    gardener.tip = 0.5
    const nearest = Array.from({ length: beds.many }, (_, nth) => nth).reduce((best, nth) => far(nth) < far(best) ? nth : best, 0)
    water = { plant: nearest, power: 0.25, left: 1.5, wets: FALLS + 0.06 }
  }
  function pours(dt: number): void {
    if (water.left <= 0) return
    water.left -= dt; water.wets -= dt
    const { x, y } = seen(gardener.from.spout), foot = beds.foot(Math.max(0, water.plant)).y - 4
    if (water.wets < 0.42 && water.left > 0.3) {
      for (let nth = 0; nth < 1 + water.power * 2.6; nth += 1) specks.one({
        kind: 'drop', x: x + (Math.random() - 0.5) * 7, y: y + Math.random() * 3, dx: 52 + Math.random() * 40, dy: Math.random() * 18,
        floor: foot + Math.random() * 7, tone: RAMPS.dew[2 + nth % 4], size: nth % 2 + 1,
      })
      if (water.wets < 0) beds.soak(water.plant)
    }
    if (water.left <= 0.3) gardener.tip = 0
  }

  return {
    shoots(bug, bounces, chain) {
      gardener.shoot()
      const from = seen(gardener.from.fork)
      drops.push({ bug, age: 0, chain, from, to: target(bug) ?? { x: from.x + 600, y: 0 }, bounces, there: false, trail: [] })
    },
    waters(plant, power, seconds) { water = { plant, power, left: seconds, wets: FALLS } },
    step(dt, sound) { clock += dt; flies(dt); hums(dt, sound); lingers(dt); pours(dt) },
    draw(paper) { for (const drop of drops) falling(paper, drop); waves(paper) },
    clear() { drops = [] },
  }
}
