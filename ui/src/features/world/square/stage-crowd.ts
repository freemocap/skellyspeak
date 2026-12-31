import { habitOf } from '../art/holding'
import type { Doll } from './stage-doll'
import { drawCrossed, drawEdge, drawFigure } from './stage-figure'
import { BODY, type Layout } from './stage-layout'
import type { Ground } from './stage-place'
import { CHEERS, JOY, SHAKES, SMILES, poseOf, stillPose, type Mood, type Pose } from './stage-pose'

/** Everybody on the square: where each of them goes, what they do there, and when. Whoever walks goes behind those who stand in the same
 * row, and all of them are cut off below by the edge of their step. Where somebody is follows from the layout at any time, so everybody
 * stays where they belong when the picture gets another size. */

/** The place of whoever is looking for somebody, in front of all the others. */
export const FRONT = -1

export interface Passer {
  /** Their number among the people of the round. Those who only come by have one below zero. */
  readonly id: number
  readonly doll: Doll
  readonly place: number
  /** What nobody else has, so that no two of them do the same at the same time. */
  readonly seed: number
  /** The side that they come from, or go to, and how much of the way from there to their place they have made, from 0 to 1. */
  side: Side
  way: number
  heads: 'in' | 'here' | 'out'
  /** So long they wait before they set out, and at most so long they are on their way. */
  waits: number
  longest: number
  mood: Mood
  since: number
  /** Since when they are crossed out. */
  crossed: number | null
  waves: boolean
  /** When they blink next, where they look until when, and which picture it is of what they hold. */
  blinks: number
  looks: { to: -1 | 0 | 1; until: number }
  frame: number
}
type Side = -1 | 1
/** Where they stand: the middle of them, the edge that they are behind, and which row that is. */
interface Stand { x: number; edge: number; row: number }
/** By which side, after how long, and how long at most. */
interface Walk { side?: Side; waits?: number; longest?: number }

export interface Crowd {
  readonly all: readonly Passer[]
  add: (id: number, doll: Doll, place: number, seed: number, walk?: Walk) => Passer
  /** They leave, by the side that is nearer if it is not said which. */
  leave: (passer: Passer, walk?: Walk) => void
  feel: (passer: Passer, mood: Mood) => void
  cross: (passer: Passer, on: boolean) => void
  /** Somebody of the round who is there, or on the way there. */
  find: (id: number) => Passer | undefined
  /** All of them look over there for a moment. */
  glance: (to: -1 | 0 | 1) => void
  /** Everybody is where they are going at once. */
  settle: () => void
  step: (seconds: number) => void
  /** Those of one row, or whoever is in front of all rows. */
  draw: (paper: CanvasRenderingContext2D, row: number) => void
  stand: (passer: Passer) => Stand
  clear: () => void
}

/** How fast they walk, in pixels a second, so far outside of the picture they begin, and so long it takes at least. */
const [PACE, BESIDE, SHORTEST] = [125, 44, 0.3]
/** So long it takes to cross somebody out, and so long somebody is on the way who is not told to hurry. */
const [CROSSES, USUAL] = [0.2, 1.2]
/** So many pictures of an arm that waves there are in a second, and so long a blink lasts. */
const [BEATS, BLINK] = [13, 0.13]

export function createCrowd({ still, layout, pointed, ground, strums }: {
  still: boolean
  layout: () => Layout
  /** Who is under the mouse. */
  pointed: () => number | null
  ground: Pick<Ground, 'shade' | 'bright'>
  /** Somebody strikes their guitar. */
  strums: (passer: Passer) => void
}): Crowd {
  let all: Passer[] = [], clock = 0
  const random = (from: number, to: number) => from + Math.random() * (to - from)

  // --- Where they are ---

  function goal({ place }: Passer): Stand {
    const { places, edges, front } = layout()
    if (place === FRONT) return { x: front.x, edge: front.foot, row: edges.length }
    const { x, row } = places[Math.min(place, places.length - 1)]
    return { x, edge: edges[row], row }
  }
  const outside = (side: Side) => side < 0 ? -BESIDE : layout().width + BESIDE
  const nearer = (passer: Passer): Side => goal(passer).x < layout().width / 2 ? -1 : 1
  const walks = ({ heads, waits }: Passer) => heads !== 'here' && waits <= 0
  function stand(passer: Passer): Stand {
    const to = goal(passer), from = outside(passer.side), { way, heads } = passer
    // Whoever comes slows down a little toward the end.
    return { ...to, x: from + (to.x - from) * (heads === 'out' ? way : way * (1.3 - 0.3 * way)) }
  }

  // --- What they do ---

  const feel: Crowd['feel'] = (passer, mood) => { passer.mood = mood; passer.since = clock }
  function goesOn(passer: Passer, dt: number): void {
    if (passer.waits > 0) { passer.waits -= dt; return }
    const far = Math.abs(goal(passer).x - outside(passer.side)), takes = Math.max(SHORTEST, Math.min(passer.longest, far / PACE))
    passer.way += (passer.heads === 'in' ? dt : -dt) / takes
    if (passer.way >= 1) { passer.way = 1; passer.heads = 'here'; passer.since = clock }
  }
  function lives(passer: Passer): void {
    const { looks, blinks, mood, since, doll, frame } = passer, lasted = clock - since
    if (clock > looks.until) passer.looks = { to: Math.random() < 0.62 ? 0 : Math.random() < 0.5 ? -1 : 1, until: clock + random(0.8, 3.4) }
    // Now and then somebody blinks twice.
    if (clock > blinks + BLINK) passer.blinks = clock + (Math.random() < 0.16 ? BLINK : random(1.8, 5.4))
    if (mood === 'cheers' && lasted > CHEERS) feel(passer, 'smiles')
    else if (mood === 'smiles' && lasted > SMILES) feel(passer, 'calm')
    else if (mood === 'no' && lasted > SHAKES) { feel(passer, 'calm'); passer.crossed = clock }
    passer.frame = frameNow(passer)
    if (doll.thing === 'guitar' && passer.frame === 1 && frame === 0 && passer.crossed === null) strums(passer)
  }
  /** What somebody holds moves twice before it rests, and all the time while everybody cheers. */
  function frameNow({ doll, seed, mood }: Passer): number {
    const { frames, lasts, rests } = habitOf(doll.thing), own = clock + seed * 0.137
    if (rests === 0) return Math.floor(own / lasts) % frames
    const run = frames * lasts * 2, now = mood === 'cheers' || mood === 'found' ? own % run : own % (run + rests * (0.7 + (seed % 7) / 10))
    return now < run ? Math.floor(now / lasts) % frames : 0
  }
  function step(dt: number): void {
    clock += dt
    for (const passer of all) { if (passer.heads !== 'here') goesOn(passer, dt); lives(passer) }
    // With each step one picture is drawn that somebody will need, first of all for whoever has been here longest.
    all.some(({ doll }) => doll.ahead())
    const gone = all.filter(({ heads, way }) => heads === 'out' && way <= 0)
    for (const { doll } of gone) doll.clear()
    if (gone.length > 0) all = all.filter(passer => !gone.includes(passer))
  }

  // --- How they look ---

  function poseNow(passer: Passer): Pose {
    const { mood, since, seed, waves, blinks, looks, heads, side } = passer
    if (still) return stillPose(passer)
    const walked = walks(passer) ? { far: Math.abs(stand(passer).x - outside(side)), to: (heads === 'in' ? -side : side) as Side } : null
    return poseOf({ mood, t: clock - since, clock, own: (seed % 17) / 17, waves, blink: clock > blinks, look: looks.to, walked })
  }
  function drawn(paper: CanvasRenderingContext2D, passer: Passer): void {
    const { id, doll, crossed, mood, heads, since, seed, frame } = passer, { x, edge } = stand(passer), left = Math.round(x) - BODY / 2
    ground.shade(paper, Math.round(x), edge)
    if (crossed !== null) { drawCrossed(paper, doll, left, edge - BODY, still ? 1 : Math.min(1, (clock - crossed) / CROSSES)); return }
    const pose = poseNow(passer), lifted = pointed() === id && heads === 'here' && mood === 'calm', top = edge - BODY - Math.round(pose.up) - (lifted ? 2 : 0)
    if (lifted) drawEdge(paper, doll, left, top)
    if (mood === 'found' && !still) ground.bright(paper, Math.round(x), top + BODY / 2, 1 - (clock - since) / JOY / 1.6)
    drawFigure(paper, doll, pose, left, top, frame, still ? 2 : Math.floor((clock + seed * 0.1) * BEATS))
  }

  return {
    get all() { return all },
    add(id, doll, place, seed, { side, waits = 0, longest = USUAL } = {}) {
      const passer: Passer = {
        id, doll, place, seed, side: -1, way: still ? 1 : 0, heads: still ? 'here' : 'in', waits, longest, mood: 'calm', since: clock, crossed: null, waves: false,
        blinks: clock + random(0.6, 4), looks: { to: 0, until: clock + random(0.4, 2.4) }, frame: 0,
      }
      passer.side = side ?? nearer(passer)
      all.push(passer)
      return passer
    },
    leave(passer, { side, waits = 0, longest = USUAL } = {}) {
      if (still) { passer.doll.clear(); all = all.filter(one => one !== passer); return }
      const { x } = stand(passer)
      Object.assign(passer, { side: side ?? nearer(passer), heads: 'out', waits, longest, crossed: null, waves: false })
      // Whoever was still on the way turns around where they are.
      const from = outside(passer.side), to = goal(passer).x
      passer.way = Math.max(0.01, Math.min(1, (x - from) / (to - from || 1)))
    },
    feel,
    cross(passer, on) { passer.crossed = on ? clock : null; passer.since = clock },
    find: id => all.find(passer => passer.id === id && passer.heads !== 'out' && passer.place !== FRONT),
    glance(to) { for (const passer of all) if (passer.place !== FRONT) passer.looks = { to, until: clock + random(0.8, 1.8) } },
    settle() {
      for (const passer of all) {
        if (passer.heads === 'in') { passer.way = 1; passer.waits = 0; passer.heads = 'here' }
        if (passer.mood === 'no') { feel(passer, 'calm'); passer.crossed = clock }
        if (passer.heads === 'out') passer.doll.clear()
      }
      all = all.filter(({ heads }) => heads !== 'out')
    },
    step,
    draw(paper, row) {
      const here = all.filter(passer => goal(passer).row === row && !(passer.heads === 'in' && passer.waits > 0))
      // Whoever walks by is behind the others, and whoever waves is before them.
      const order = (passer: Passer) => walks(passer) ? 0 : passer.waves ? 2 : 1
      for (const nth of [0, 1, 2]) for (const passer of here) if (order(passer) === nth) drawn(paper, passer)
    },
    stand,
    clear() { for (const { doll } of all) doll.clear(); all = [] },
  }
}
