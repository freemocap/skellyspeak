import { hash2 } from '../../../domain/world/noise'
import { across, cross, inFrame, long, minus, plus, spun, times, unit, type Frame, type Spot } from '../art/solid'
import { HALF_HEAD, type Arm, type Body, type Face, type Fingers } from '../art/skeleton'

/** How the great Skelly moves: what he does with himself at each point of the story, and what makes that
 * look like somebody instead of a puppet. His head goes first and his hands follow, nothing starts or stops
 * all at once, and nothing about him is ever quite still. All of it ends in where his joints are, which is
 * the place where a recording of somebody would come in. */

export type Gesture = 'hello' | 'show' | 'shock' | 'bones' | 'go' | 'ask' | 'bye'

/** Where a hand is, seen from the middle of his chest, where its fingers and its palm point, and how far
 * each finger is bent, the thumb first. */
export interface Hold { at: Spot; point: Spot; palm: Spot; curl: readonly [number, number, number, number, number] }
export interface Stance {
  /** Turned to the right of the picture, bent forward, and leaning over, in degrees; and where he is. */
  chest: { turn: number; bend: number; lean: number; at: Spot }
  /** The same for his head. He never looks straight at anybody: a skull that does is no friend. */
  head: { turn: number; bend: number; lean: number }
  right: Hold
  left: Hold
  /** How glad his eyes are. */
  glad: number
}

export const OPEN = [0.12, 0.06, 0.05, 0.08, 0.14] as const
export const LOOSE = [0.3, 0.22, 0.32, 0.4, 0.48] as const
const POINTING = [0.4, 0.02, 0.75, 0.9, 0.95] as const
/** The hand that the little one stands on. */
const CARRIES: Hold = { at: [0.21, -0.07, 0.27], point: [1, 0.12, 0.25], palm: [-0.12, 1, 0.12], curl: OPEN }
const RESTS: Hold = { at: [0.3, -0.16, 0.06], point: [0.95, -0.1, 0.2], palm: [0.1, -0.4, 0.9], curl: LOOSE }

/** What he does, `t` seconds into it, with the world hanging at `world`, `round` meters from its middle to its edge. */
export function stanceOf(gesture: Gesture, t: number, world: Spot, round: number): Stance {
  const chest = { turn: 38, bend: 2, lean: 0, at: [0, 0, 0] as Spot }
  const toward = unit(world)
  switch (gesture) {
    case 'hello': {
      // He waves until he has been seen, and then has a look at who is standing there.
      const waves = t < 2.7 ? Math.sin(t * 12.5) * Math.min(1, t * 2) : 0
      const up = t < 2.9
      return {
        chest: { ...chest, lean: up ? -4 : 0 }, head: { turn: up ? 34 : 36, bend: up ? 2 : 17, lean: up ? -9 : 5 }, right: CARRIES, glad: up ? 0.75 : 0.35,
        left: up ? { at: [0.33 + waves * 0.022, 0.24, 0.07], point: [0.1 + waves * 0.42, 1, 0.05], palm: [0.25, 0, 1], curl: OPEN } : RESTS,
      }
    }
    case 'show': return {
      chest: { ...chest, turn: 45, lean: 3, at: [0.012, 0, 0] }, head: { turn: 51, bend: 4, lean: 7 }, right: CARRIES, glad: 0.7,
      left: { at: [world[0] - round * 0.55, world[1] - round - 0.05, 0.03], point: [1, 0.22, 0.05], palm: [-0.2, 1, 0.15], curl: OPEN },
    }
    case 'shock': return {
      chest: { turn: 40, bend: -7, lean: -5, at: [-0.028, 0.012, 0] }, head: { turn: 49, bend: t < 1.6 ? -5 : 5, lean: -8 }, glad: 0,
      right: { ...CARRIES, at: [0.15, -0.05, 0.27] },
      // A hand over his mouth, and then a finger at the world.
      left: t < 2.6 ? { at: [0.25, -0.01, 0.2], point: [-0.42, 0.9, 0.05], palm: [-0.8, -0.3, -0.5], curl: [0.1, 0.12, 0.1, 0.14, 0.2] } : { at: plus(times(toward, 0.4), [0, 0.02, 0.06]), point: toward, palm: [0, -1, 0.3], curl: LOOSE },
    }
    case 'bones': {
      // He plays his own ribs like a xylophone.
      const run = Math.max(0, Math.sin(t * 2.6)) * (t < 5 ? 1 : 0)
      return {
        chest: { ...chest, turn: 34, bend: 0 }, head: { turn: 38, bend: 15, lean: 9 }, right: CARRIES, glad: 0.85,
        left: { at: [0.2 + Math.sin(t * 20) * 0.006 * run, 0.04 - run * 0.11, 0.17], point: [-1, -0.28, 0.1], palm: [-0.25, 0, -1], curl: [0.4, 0.15, 0.5, 0.65, 0.75] },
      }
    }
    case 'go': {
      // From the little one to the world and back.
      const there = t % 4.4 < 2.3
      return {
        chest: { ...chest, turn: 44, lean: 5, at: [0.01, 0, 0] }, head: there ? { turn: 51, bend: 2, lean: 5 } : { turn: 37, bend: 16, lean: 5 }, right: CARRIES, glad: 0.45,
        left: { at: plus(times(toward, 0.35), [0, 0.02, 0.06]), point: toward, palm: [0.1, -0.5, -1], curl: POINTING },
      }
    }
    case 'ask': return {
      // Leaning on his own hand, curious.
      chest: { ...chest, turn: 41, bend: 6, lean: 4, at: [0.014, -0.006, 0] }, head: { turn: 46, bend: 7, lean: 12 }, right: CARRIES, glad: 0.4,
      left: { at: [0.215, -0.035, 0.17], point: [-0.2, 1, 0.05], palm: [-1, -0.2, -0.3], curl: [0.25, 0.3, 0.8, 0.95, 1] },
    }
    case 'bye': {
      const waves = Math.sin(Math.max(0, t - 0.7) * 11)
      return {
        chest: { ...chest, turn: 45, lean: 4 }, head: { turn: 49, bend: t < 0.8 ? -6 : 3, lean: 4 }, glad: 0.9,
        right: t < 0.45 ? { ...CARRIES, at: [0.24, 0.1, 0.24], curl: [0, 0, 0, 0, 0] } : { ...CARRIES, at: [0.2, -0.1, 0.24], curl: LOOSE },
        left: { at: [0.34 + waves * 0.02, 0.22, 0.06], point: [0.15 + waves * 0.4, 1, 0], palm: [0.6, 0, 0.8], curl: OPEN },
      }
    }
  }
}

// --- From what he does to where his joints are ---

const RAD = Math.PI / 180
const [UPPER, LOWER, HAND] = [0.27, 0.245, 1.34]
/** From the wrist to each knuckle but the thumb's: how far ahead, how far toward the thumb, and the bones from there. */
const FINGERS = [[0.086, 0.026, 0.042, 0.026, 0.02], [0.089, 0.0085, 0.046, 0.029, 0.021], [0.083, -0.0105, 0.042, 0.027, 0.02], [0.074, -0.0275, 0.034, 0.021, 0.018]] as const

export const turnedTo = (at: Spot, turn: number, bend: number, lean: number): Frame => {
  const [s, c] = [Math.sin(turn * RAD), Math.cos(turn * RAD)]
  const right: Spot = [-c, 0, s]
  const [ahead, up] = [spun([s, 0, c], right, -bend * RAD), spun([0, 1, 0], right, -bend * RAD)]
  return { at, ahead, right: spun(right, ahead, lean * RAD), up: spun(up, ahead, lean * RAD) }
}

function fingersOf(side: 'right' | 'left', wrist: Spot, { point, palm, curl }: Hold): Fingers {
  const ahead = unit(point)
  const out = unit(across(palm, ahead))
  const inward = side === 'right' ? cross(ahead, out) : cross(out, ahead)
  const on = (a: number, b: number, c: number): Spot => plus(plus(times(ahead, a), inward, b), out, c)
  const bent = curl[0]
  let way = unit(on(0.6 + bent * 0.3, 0.8 - bent * 0.8, 0.15 + bent * 0.6))
  const root = plus(plus(wrist, on(0.022, 0.02, 0), HAND), way, 0.04 * HAND)
  way = unit(plus(way, on(0.25, 0, bent * 0.5)))
  const knuckle = plus(root, way, 0.032 * HAND)
  way = unit(plus(way, on(0.2, 0, bent * 0.6)))
  const thumb = [root, knuckle, plus(knuckle, way, 0.026 * HAND), plus(knuckle, way, 0.027 * HAND)] as const
  return [thumb, ...FINGERS.map(([far, aside, ...bones], nth) => {
    const c = curl[nth + 1]
    // Straight fingers are spread a little.
    const straight = unit(on(1, aside / 0.026 * 0.17 * (1 - c), 0))
    let at = plus(wrist, on(far, aside, 0), HAND)
    let turn = 0
    const joints = [at]
    bones.forEach((bone, joint) => {
      turn += [0.07 + c * 1.25, 0.09 + c * 1.65, 0.05 + c][joint]
      at = plus(plus(at, straight, Math.cos(turn) * bone * HAND), out, Math.sin(turn) * bone * HAND)
      joints.push(at)
    })
    return joints as unknown as Fingers[number]
  })]
}
/** `elbow` is which way his elbow goes. They hang down, and a little away from him, where nothing else is said. */
export function armOf(side: 'right' | 'left', chest: Frame, hold: Hold, elbow: Spot = side === 'right' ? [-0.55, -0.8, 0.35] : [0.05, -1, -0.3]): Arm {
  const rest = inFrame(chest, [side === 'right' ? 0.162 : -0.162, -0.012, 0.12])
  const wish = plus([0, 0, 0], hold.at)
  // A shoulder goes along with a hand that reaches for something.
  const shoulder = plus(rest, unit(minus(wish, rest)), Math.min(0.035, Math.max(0, long(minus(wish, rest)) - 0.32) * 0.2))
  const way = unit(minus(wish, shoulder))
  const far = Math.min(UPPER + LOWER - 0.006, Math.max(0.1, long(minus(wish, shoulder))))
  const wrist = plus(shoulder, way, far)
  const along = (UPPER ** 2 - LOWER ** 2 + far ** 2) / (2 * far)
  const bent = plus(plus(shoulder, way, along), unit(across(elbow, way)), Math.sqrt(Math.max(0, UPPER ** 2 - along ** 2)))
  return { shoulder, elbow: bent, wrist, fingers: fingersOf(side, wrist, hold) }
}
export function bodyOf({ chest: { turn, bend, lean, at }, head, right, left }: Stance, tail: readonly Spot[]): Body {
  const chest = turnedTo(at, turn, bend, lean)
  const skull = turnedTo([0, 0, 0], head.turn, head.bend, head.lean)
  const neck = inFrame(chest, [0, -0.02, 0.215])
  return {
    chest, hips: turnedTo([at[0] * 0.3 - 0.01, -0.3, 0], turn - 6, 0, 0), tail,
    head: { ...skull, at: plus(plus(neck, skull.up, 0.92 * HALF_HEAD), skull.ahead, 0.3 * HALF_HEAD) },
    right: armOf('right', chest, right), left: armOf('left', chest, left),
  }
}
/** Where somebody small stands on an open hand. */
export const palmOf = ({ right: { wrist, fingers } }: Body): Spot => plus(times(plus(wrist, fingers[2][0]), 0.5), [0.012, 0.022, 0])

// --- What makes it look alive ---

const flat = ({ chest, head, right, left, glad }: Stance): number[] => [
  chest.turn, chest.bend, chest.lean, ...chest.at, head.turn, head.bend, head.lean, glad,
  ...[right, left].flatMap(({ at, point, palm, curl }) => [...at, ...unit(point), ...unit(palm), ...curl]),
]
const hold = (n: readonly number[], from: number): Hold => ({ at: [n[from], n[from + 1], n[from + 2]], point: [n[from + 3], n[from + 4], n[from + 5]], palm: [n[from + 6], n[from + 7], n[from + 8]], curl: [n[from + 9], n[from + 10], n[from + 11], n[from + 12], n[from + 13]] })
const stance = (n: readonly number[]): Stance => ({ chest: { turn: n[0], bend: n[1], lean: n[2], at: [n[3], n[4], n[5]] }, head: { turn: n[6], bend: n[7], lean: n[8] }, glad: n[9], right: hold(n, 10), left: hold(n, 24) })
/** How quickly each of them follows, and how far it overshoots: the head first, then the chest, the hands, and their fingers. */
const swift = (n: number): readonly [number, number] => n < 6 ? [6, 0.9] : n < 9 ? [10, 0.82] : n < 10 ? [12, 1] : (n - 10) % 14 < 3 ? [8.5, 0.72] : (n - 10) % 14 < 9 ? [10, 0.7] : [13, 0.75]

/** A slow wandering between minus one and one, another one for each `row`. */
const wander = (row: number, t: number): number => {
  const [from, share] = [Math.floor(t), t - Math.floor(t)]
  const s = share * share * (3 - 2 * share)
  return (hash2(from, row, 77) * (1 - s) + hash2(from + 1, row, 77) * s) * 2 - 1
}

const [NODES, LINK] = [15, 0.036]
/** The loose end of his scarf when nothing moves. */
const hangs = (from: Spot): Spot[] => Array.from({ length: NODES }, (_, nth) => [from[0] - nth * LINK * 0.94, from[1] - 0.012 * nth + Math.sin(nth * 0.72) * 0.0036 * nth, from[2] - 0.03])

/** Somebody who goes from one pose to the next as a living being does. */
export interface Mover {
  speak: (speaking: boolean) => void
  /** Something surprised or pleased him: a small jump of his head. */
  start: () => void
  step: (dt: number) => void
  /** Without any movement: he stands as his pose has him. */
  freeze: () => void
  readonly body: Body
  readonly face: Face
}

export interface Actor extends Mover {
  perform: (gesture: Gesture) => void
  /** Where the world hangs, in meters from his chest, and how large it is. */
  see: (world: Spot, round: number) => void
}

export function createActor(): Actor {
  let [gesture, world, round]: [Gesture, Spot, number] = ['hello', [0.75, 0.1, 0], 0.2]
  let since = 0
  const mover = createMover(() => stanceOf(gesture, since, world, round), () => gesture === 'shock' && since < 2.4)
  return {
    perform(next) { if (next !== gesture) { gesture = next; since = 0 } },
    see(at, size) { world = at; round = size },
    freeze() { since = 1.2; mover.freeze() },
    step(dt) { since += dt; mover.step(dt) },
    speak: mover.speak,
    start: mover.start,
    get body(): Body { return mover.body },
    get face(): Face { return mover.face },
  }
}

/** `pose` is what he does right now, and `aghast` whether his mouth is wide open for it. */
export function createMover(pose: () => Stance, aghast: () => boolean = () => false): Mover {
  let clock = 0
  let speaking = false
  let [mouth, lid, spark] = [0.55, 0, 0]
  let beat = { at: 0, up: 0 }
  const target = () => flat(pose())
  let now = target()
  let nearly = [...now]
  let speed = now.map(() => 0)
  let body = bodyOf(stance(now), [])
  const anchor = () => inFrame(body.chest, [0.03, -0.12, 0.2])
  let tail = hangs(anchor())
  let was = tail.map(at => at)
  body = { ...body, tail }

  const settle = () => { now = target(); nearly = [...now]; speed = now.map(() => 0); body = bodyOf(stance(now), []); tail = hangs(anchor()); was = tail.map(at => at); body = { ...body, tail } }

  function wave(dt: number): void {
    // Whatever wind there is in space, it comes from the right.
    const from = anchor()
    const gust: Spot = [-0.75 - 0.35 * wander(31, clock * 0.7), 0.1 + 0.55 * wander(32, clock * 1.1), 0]
    const before = tail
    tail = tail.map((at, nth) => nth ? plus(plus(at, minus(at, was[nth]), 0.955), [gust[0], gust[1] + Math.sin(clock * 4.2 - nth * 0.75) * 0.5, 0], dt * dt * 1.9) : from)
    was = before
    for (let round = 0; round < 6; round += 1) for (let nth = 1; nth < NODES; nth += 1) {
      const apart = minus(tail[nth], tail[nth - 1])
      const off = long(apart) - LINK
      const pull = times(unit(apart), off * (nth === 1 ? 1 : 0.5))
      tail[nth] = minus(tail[nth], pull)
      if (nth > 1) tail[nth - 1] = plus(tail[nth - 1], pull)
    }
  }

  return {
    speak(on) { speaking = on },
    start() { spark = 1 },
    freeze() { mouth = 0.6; lid = 0; settle() },
    step(dt) {
      clock += dt
      const goal = target()
      // Nobody is ever quite still: he breathes, his weight shifts, and his hands hang from long arms.
      const sway = (row: number, slow: number, far: number) => wander(row, clock * slow) * far
      goal[0] += sway(1, 0.42, 2.6); goal[1] += sway(2, 0.36, 1.4) + Math.sin(clock * 1.5) * 0.7; goal[2] += sway(3, 0.33, 2)
      goal[3] += sway(4, 0.3, 0.008); goal[4] += Math.sin(clock * 1.5) * 0.0035
      goal[6] += sway(6, 0.55, 3.4); goal[7] += sway(7, 0.7, 2.4); goal[8] += sway(8, 0.45, 2.6)
      for (const hand of [10, 24]) {
        for (let n = 0; n < 3; n += 1) goal[hand + n] += sway(hand + n, 0.8, hand === 10 ? 0.005 : 0.012)
        for (let n = 9; n < 14; n += 1) goal[hand + n] += sway(hand + n, 0.9, 0.06)
      }
      // Whoever talks underlines it, with the head and with the hand that is free.
      if (speaking && clock > beat.at) beat = { at: clock + 0.42 + hash2(Math.floor(clock * 10), 3, 5) * 0.75, up: 0.6 + hash2(Math.floor(clock * 10), 4, 5) * 0.5 }
      beat.up *= Math.exp(-dt * 7)
      goal[7] += beat.up * 6 - spark * 9
      goal[4] += spark * 0.012
      goal[25] += beat.up * 0.022
      spark *= Math.exp(-dt * 5)
      for (let n = 0; n < now.length; n += 1) {
        const [quick, calm] = swift(n)
        nearly[n] += (goal[n] - nearly[n]) * (1 - Math.exp(-dt * quick * 1.4))
        speed[n] += ((nearly[n] - now[n]) * quick * quick - speed[n] * 2 * calm * quick) * dt
        now[n] += speed[n] * dt
      }
      // Whatever else he does, he does not look straight ahead at the viewer.
      now[6] = Math.max(26, now[6])
      const wide = aghast() ? 1.55 : 0.5 + now[9] * 0.35
      const says = speaking ? 0.12 + 1.05 * Math.abs(Math.sin(clock * 9.5) * Math.sin(clock * 5.3 + 1)) + wide * 0.18 : wide
      mouth += (says - mouth) * Math.min(1, dt * 17)
      const blinks = clock % 4.7 < 0.14 || (clock % 11.3 > 5 && clock % 11.3 < 5.12)
      lid += ((blinks ? 1 : 0) - lid) * Math.min(1, dt * 34)
      body = bodyOf(stance(now), tail)
      wave(dt)
      body = { ...body, tail }
    },
    get body(): Body { return body },
    get face(): Face {
      // The one over his eye closes with it, and the two behind it come and go.
      const glint = (nth: number, far: number) => 1 + far * Math.sin(clock * (1.7 + nth * 0.5) + nth * 2)
      return { open: mouth, lid, glad: Math.max(0, now[9]), stars: [(glint(0, 0.07) + spark * 0.25) * (1 - lid * 0.75), glint(1, 0.32), glint(2, 0.32)] }
    },
  }
}
