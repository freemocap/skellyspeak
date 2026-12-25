import type { Point } from '../../../domain/world/walker'
import { toCanvas } from '../art/canvas'
import { ACCENTS, RAMPS, type Color, type Ramp } from '../art/palette'
import { disc, fromRows, put, sprite, type Sprite } from '../art/pixels'

/** Everything small that drifts, rises or scatters: smoke, dust, sparks, petals,
 * snow and the things that fly. Positions are world pixels, speeds a second. */

export type MoteKind = 'puff' | 'spark' | 'smoke' | 'petal' | 'leaf' | 'snow' | 'firefly' | 'butterfly' | 'heart'

export interface Mote extends Point {
  kind: MoteKind
  vx: number
  vy: number
  age: number
  /** Seconds it lasts; weather and creatures last for good. */
  life: number
  /** A number from 0 to 1 that sets one apart from the next. */
  twist: number
}

/** Downward pull, and how quickly the air slows it. */
const WEIGHT: Partial<Record<MoteKind, readonly [pull: number, drag: number]>> = { puff: [-6, 3.4], spark: [130, 1.2], smoke: [-2, 0.5], heart: [-4, 1.6] }

/** Move everything on in place and compact out finished motes without allocating. */
export function driftInPlace(motes: Mote[], seconds: number): void {
  let kept = 0
  for (let index = 0; index < motes.length; index += 1) {
    const mote = motes[index]
    mote.age += seconds
    if (mote.age >= mote.life) continue
    const [pull, drag] = WEIGHT[mote.kind] ?? [0, 0]
    mote.vx *= Math.max(0, 1 - drag * seconds)
    mote.vy = mote.vy * Math.max(0, 1 - drag * seconds) + pull * seconds
    const wander = mote.age * 1.4 + mote.twist * 40
    switch (mote.kind) {
      case 'smoke': mote.x += (mote.vx + Math.sin(wander) * 2.4) * seconds; mote.y += mote.vy * seconds; break
      case 'snow': mote.x += (mote.vx + Math.sin(wander) * 7) * seconds; mote.y += mote.vy * seconds; break
      case 'petal': case 'leaf': mote.x += (mote.vx + Math.sin(wander * 1.3) * 13) * seconds; mote.y += (mote.vy + Math.cos(wander * 1.7) * 7) * seconds; break
      case 'firefly': mote.x += Math.sin(wander * 0.7) * 9 * seconds; mote.y += Math.cos(wander * 0.9 + mote.twist * 7) * 7 * seconds; break
      case 'butterfly': mote.x += (Math.sin(wander * 0.4) * 22 + Math.sin(wander * 2.3) * 9) * seconds; mote.y += (Math.cos(wander * 0.5 + 2) * 14 + Math.cos(wander * 3.1) * 11) * seconds; break
      default: mote.x += mote.vx * seconds; mote.y += mote.vy * seconds
    }
    if (kept !== index) motes[kept] = mote
    kept += 1
  }
  motes.length = kept
}

/** Move everything on and drop what has finished. */
export function drift(motes: Mote[], seconds: number): Mote[] {
  const copy = motes.slice()
  driftInPlace(copy, seconds)
  return copy
}

/** Keep something that lives in the air inside the part being looked at. */
export function stayAround(mote: Mote, view: { x: number; y: number; width: number; height: number }, margin = 24): void {
  const wide = view.width + margin * 2
  const tall = view.height + margin * 2
  const left = view.x - margin
  const top = view.y - margin
  mote.x = left + ((((mote.x - left) % wide) + wide) % wide)
  mote.y = top + ((((mote.y - top) % tall) + tall) % tall)
}

const puff = (radius: number, ramp: Ramp): Sprite => {
  const size = Math.ceil(radius) * 2 + 1
  const cloud = sprite(size, size)
  const middle = Math.ceil(radius)
  disc(cloud, middle, middle, radius, radius, ramp[3])
  disc(cloud, middle - radius * 0.2, middle - radius * 0.24, radius * 0.72, radius * 0.66, ramp[5])
  return cloud
}

const twinkle = (reach: number, tone: Color): Sprite => {
  const star = sprite(reach * 2 + 1, reach * 2 + 1)
  for (let step = -reach; step <= reach; step += 1) {
    put(star, reach + step, reach, Math.abs(step) > reach / 2 ? tone : ACCENTS.white)
    put(star, reach, reach + step, Math.abs(step) > reach / 2 ? tone : ACCENTS.white)
  }
  return star
}

const wings = (ramp: Ramp): readonly Sprite[] => {
  const key = { a: ramp[4], b: ramp[3], c: ramp[2], k: RAMPS.black[1] }
  return [fromRows(['aa.aa', 'abkba', '.bkb.', '.c.c.'], key), fromRows(['.a.a.', '.bkb.', '.bkb.', '..k..'], key), fromRows(['..a..', '..k..', '..k..', '.....'], key)]
}

let drawn: ReturnType<typeof draw> | null = null
function draw() {
  const canvases = (art: readonly Sprite[]) => art.map(toCanvas)
  return {
    puff: canvases([3.4, 4.2, 3.6, 2.6, 1.4].map(radius => puff(radius, RAMPS.cream))),
    smoke: canvases([1.6, 2.4, 3.2, 4, 4.8, 5.4].map(radius => puff(radius, RAMPS.silver))),
    spark: canvases([1, 2, 3, 2, 1].map(reach => twinkle(reach, RAMPS.gold[4]))),
    heart: canvases([fromRows(['.rr.rr.', 'rwrrrrd', 'rrrrrrd', '.rrrrd.', '..rrd..', '...d...'], { r: RAMPS.red[3], w: RAMPS.red[5], d: RAMPS.red[2] })]),
    butterfly: [RAMPS.gold, RAMPS.sky, RAMPS.pink, RAMPS.white].map(ramp => canvases(wings(ramp))),
    petal: canvases([fromRows(['ab'], { a: RAMPS.blossom[4], b: RAMPS.blossom[3] }), fromRows(['a', 'b'], { a: RAMPS.blossom[5], b: RAMPS.blossom[3] })]),
    leaf: canvases([fromRows(['ab.', '.bc'], { a: RAMPS.autumn[4], b: RAMPS.autumn[3], c: RAMPS.autumn[2] }), fromRows(['.a', 'bc'], { a: RAMPS.autumn[4], b: RAMPS.autumn[3], c: RAMPS.autumn[2] })]),
    snow: canvases([fromRows(['w'], { w: ACCENTS.white }), fromRows(['ww', 'ww'], { w: ACCENTS.white })]),
    firefly: canvases([fromRows(['.g.', 'gwg', '.g.'], { g: RAMPS.gold[4], w: RAMPS.gold[5] }), fromRows(['w'], { w: RAMPS.gold[4] })]),
  }
}

/** The picture for a mote right now and how solid it is. */
export function picture(mote: Mote): { art: HTMLCanvasElement; alpha: number } {
  drawn ??= draw()
  const through = Math.min(0.999, mote.age / mote.life)
  const along = <T,>(frames: readonly T[]): T => frames[Math.floor(through * frames.length)]
  switch (mote.kind) {
    case 'puff': return { art: along(drawn.puff), alpha: 1 - through * 0.6 }
    case 'smoke': return { art: along(drawn.smoke), alpha: 0.62 * (1 - through) ** 0.8 }
    case 'spark': return { art: along(drawn.spark), alpha: 1 }
    case 'heart': return { art: drawn.heart[0], alpha: through < 0.7 ? 1 : (1 - through) / 0.3 }
    case 'butterfly': return { art: drawn.butterfly[Math.floor(mote.twist * 4) % 4][[0, 1, 2, 1][Math.floor(mote.age * 11) % 4]], alpha: 1 }
    case 'petal': return { art: drawn.petal[Math.floor(mote.age * 3 + mote.twist * 9) % 2], alpha: 1 }
    case 'leaf': return { art: drawn.leaf[Math.floor(mote.age * 2.4 + mote.twist * 9) % 2], alpha: 1 }
    case 'snow': return { art: drawn.snow[mote.twist > 0.72 ? 1 : 0], alpha: 0.6 + mote.twist * 0.4 }
    case 'firefly': {
      const pulse = Math.sin(mote.age * 2.1 + mote.twist * 30)
      return { art: drawn.firefly[pulse > 0.1 ? 0 : 1], alpha: Math.max(0, 0.45 + pulse * 0.55) }
    }
  }
}
