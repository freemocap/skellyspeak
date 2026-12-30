import { armOf, bodyOf, turnedTo, type Hold, type Stance } from '../beginning/acting'
import { FIST, RING_CLOTHES, gloveFrame, layGlove } from '../art/boxing'
import { drawBody, type Arm, type Face, type View } from '../art/skeleton'
import { inFrame, long, minus, plus, times, unit, type Frame, type Relief, type Spot } from '../art/solid'
import { BONES, layLegs, planted, type Leg } from '../art/tools'

/** The great Skelly as a boxer, with the joints that he has in the opening. He stands with his left side ahead, as most do, and
 * what he hits hangs to the right of him. In a punch his hips go first, his shoulders follow, and his fist comes last. Each of
 * them has its own time, so that one arm still comes back while the other one goes. */

/** Jab, cross, left hook, right hook, left uppercut, right uppercut. */
export type Punch = 1 | 2 | 3 | 4 | 5 | 6
/** What he does while he throws nothing. */
export type Rest = 'guards' | 'listens' | 'speaks' | 'lost' | 'content' | 'proud' | 'wins'
type Side = 'left' | 'right'
export const handOf = (which: Punch): Side => which % 2 ? 'left' : 'right'

/** Where a fist meets the bag: how high, in meters over the middle of his chest, and how far around it, in degrees toward the
 * viewer from the side that he stands at. */
export interface Target { up: number; around: number }
export const TARGETS: Record<Punch, Target> = {
  1: { up: 0.205, around: -12 }, 2: { up: 0.185, around: 14 }, 3: { up: 0.215, around: -40 }, 4: { up: 0.2, around: 46 }, 5: { up: 0.15, around: -14 }, 6: { up: 0.135, around: 20 },
}

// --- Poses, in meters from the middle of his chest, along the room: to the right, up, and toward the viewer ---

/** A hand: where its wrist is, where it points, where its palm is, and which way its elbow goes. */
type Reach = readonly number[]
const reach = (at: Spot, point: Spot, palm: Spot, elbow: Spot): Reach => [...at, ...unit(point), ...unit(palm), ...unit(elbow)]
/** His chest: turned, bent and leaning, in degrees, and where it is; his hips; and his head, as in a stance. */
type Trunk = readonly [turn: number, bend: number, lean: number, x: number, y: number, z: number, hips: number, headTurn: number, headBend: number, headLean: number]

interface Way {
  load: { trunk: Trunk; reach: Reach }
  hit: { trunk: Trunk; reach: Reach }
  /** Which way the fist swings out between the two. */
  out: Spot
}
const DOWN: Record<Side, Spot> = { left: [-0.1, -1, -0.28], right: [-0.4, -1, 0.34] }
/** The hands of a guard hang on his head, not on his chest: they stay at his chin whatever he does. */
const GUARD: Record<Side, Reach> = {
  left: reach([0.215, -0.272, -0.05], [0.36, 1, 0.1], [-0.5, 0.1, 0.8], DOWN.left),
  right: reach([0.115, -0.31, 0.11], [0.34, 1, -0.12], [-0.5, 0.1, -0.8], DOWN.right),
}
/** A little lower while he speaks, so that his mouth is to be seen. */
const OPEN_GUARD: Record<Side, Reach> = {
  left: reach([0.23, -0.325, -0.05], [0.42, 1, 0.1], [-0.5, 0.1, 0.8], DOWN.left),
  right: reach([0.12, -0.36, 0.11], [0.42, 1, -0.12], [-0.5, 0.1, -0.8], DOWN.right),
}
const WAYS: Record<Punch, Way> = {
  1: {
    load: { trunk: [46, 8, 0, -0.018, -0.008, 0, 42, 48, 7, -2], reach: reach([0.13, 0.085, -0.06], [0.7, 0.8, 0.1], [-0.2, -0.4, 0.8], DOWN.left) },
    hit: { trunk: [16, 8, 4, 0.012, -0.012, 0, 26, 54, 9, -8], reach: reach([0, 0, 0], [1, 0.02, 0.08], [0, -1, 0.1], DOWN.left) },
    out: [0, 0, 0],
  },
  2: {
    load: { trunk: [27, 8, 4, -0.024, -0.018, 0, 24, 47, 7, 0], reach: reach([0.03, 0.07, 0.15], [0.6, 0.8, -0.1], [-0.2, -0.3, -0.9], DOWN.right) },
    hit: { trunk: [98, 12, -7, 0.105, -0.016, 0, 92, 61, 10, -9], reach: reach([0, 0, 0], [1, 0.02, -0.12], [0, -1, -0.1], [-0.2, -0.8, 0.6]) },
    out: [0, 0.01, 0.02],
  },
  3: {
    load: { trunk: [66, 11, -9, -0.012, -0.036, 0, 58, 52, 9, -5], reach: reach([0.12, 0.1, -0.2], [0.75, 0.35, 0.1], [0.1, -0.5, 0.8], [0.1, 0.5, -1]) },
    hit: { trunk: [4, 5, 5, 0.14, 0.008, 0, 0, 48, 7, 6], reach: reach([0, 0, 0], [0.66, -0.24, 0.72], [-0.72, -0.25, 0.6], [0, 1, -0.3]) },
    out: [-0.03, 0.05, -0.24],
  },
  4: {
    load: { trunk: [16, 10, 9, -0.028, -0.032, 0, 16, 46, 8, 4], reach: reach([-0.07, 0.08, 0.25], [0.7, 0.4, -0.1], [0.1, -0.5, -0.8], [-0.4, 0.4, 1]) },
    hit: { trunk: [104, 8, -5, 0.19, 0.002, 0, 98, 62, 8, -9], reach: reach([0, 0, 0], [0.66, -0.24, -0.72], [-0.72, -0.25, -0.6], [0, 1, 0.42]) },
    out: [-0.03, 0.05, 0.26],
  },
  5: {
    load: { trunk: [60, 19, -13, 0.03, -0.085, 0, 50, 49, 13, -7], reach: reach([0.13, -0.17, -0.07], [0.95, 0.2, 0], [-0.1, 1, 0.1], DOWN.left) },
    hit: { trunk: [20, -7, 5, 0.2, 0.036, 0, 24, 50, -2, -2], reach: reach([0, 0, 0], [0.5, 0.92, 0.06], [-0.92, 0.5, 0], [0.12, -1, -0.24]) },
    out: [0.05, -0.13, -0.02],
  },
  6: {
    load: { trunk: [22, 19, 13, 0.02, -0.09, 0, 22, 47, 13, 6], reach: reach([-0.03, -0.18, 0.17], [0.95, 0.2, -0.05], [-0.1, 1, -0.1], DOWN.right) },
    hit: { trunk: [102, -7, -6, 0.25, 0.04, 0, 96, 60, -3, -8], reach: reach([0, 0, 0], [0.55, 0.9, -0.06], [-0.9, 0.55, 0], [0, -1, 0.36]) },
    out: [0.06, -0.13, 0.06],
  },
}
const STANDS: Trunk = [38, 7, -2, 0, 0, 0, 33, 47, 6, -4]
interface Pose { trunk: Trunk; left: Reach; right: Reach; glad: number; open: number }
const RESTS: Record<Rest, Pose> = {
  guards: { trunk: STANDS, ...GUARD, glad: 0.4, open: 0.45 },
  // One glove behind the place where he would have an ear, and that side of his head to whoever calls.
  listens: { trunk: [31, 3, 7, -0.012, 0.002, 0, 32, 43, 5, 13], left: OPEN_GUARD.left, right: reach([-0.105, -0.19, 0.12], [0.08, 1, 0.02], [0.75, 0.1, 0.65], [-0.75, -0.7, 0.2]), glad: 0.5, open: 0.35 },
  speaks: { trunk: [40, 8, -1, 0.012, 0, 0, 35, 44, 3, -4], ...OPEN_GUARD, glad: 0.55, open: 0.4 },
  lost: { trunk: [34, 13, 2, -0.015, -0.028, 0, 34, 44, 19, 7], left: reach([0.2, -0.5, 0.0], [0.35, -1, 0.15], [-0.8, 0, 0.5], DOWN.left), right: reach([-0.1, -0.52, 0.16], [0.15, -1, 0.1], [0.2, 0, -1], DOWN.right), glad: 0, open: 0.15 },
  content: { trunk: [34, 1, 3, 0, 0, 0, 34, 44, 1, 5], left: GUARD.left, right: reach([-0.16, -0.02, 0.17], [-0.12, 1, 0.05], [0.2, 0.1, 1], [-0.7, -0.8, 0.2]), glad: 0.7, open: 0.6 },
  proud: { trunk: [32, -3, 2, 0, 0.008, 0, 32, 42, -5, 4], left: reach([0.27, -0.02, 0.02], [0.2, 1, 0.05], [0, 0.1, 1], [0.7, -0.8, -0.2]), right: reach([-0.2, -0.03, 0.15], [-0.2, 1, 0.05], [0, 0.1, 1], [-0.7, -0.8, 0.2]), glad: 0.9, open: 0.8 },
  wins: { trunk: [30, -6, 0, 0, -0.055, 0, 30, 40, -9, 2], left: reach([0.225, 0.045, 0.02], [0.02, 1, 0.05], [0, 0.1, 1], [0.8, -0.7, -0.2]), right: reach([-0.18, 0.04, 0.14], [-0.03, 1, 0.05], [0, 0.1, 1], [-0.8, -0.7, 0.2]), glad: 1, open: 1 },
}

/** How far under the middle of his chest the floor is, in meters. He stands on bent knees. */
export const FLOOR = 0.75
/** Where his ankles are in his guard, which way his boots point, in degrees from the viewer to the right, and how much each foot does of what
 * his hips do: how far it goes along with them, and how far it turns with them. */
const FEET: Record<Side, { at: Spot; points: number; goes: number; turns: number }> = {
  left: { at: [0.15, BONES.ankle - FLOOR, -0.045], points: 72, goes: 0.5, turns: 0.4 }, right: { at: [-0.165, BONES.ankle - FLOOR, 0.075], points: 52, goes: 0.85, turns: 0.6 },
}

// --- Time, in seconds ---

const [LOAD, STRIKE, STAYS, BACK] = [0.095, 0.085, 0.045, 0.24]
/** So long it takes until a punch has landed that begins now. */
export const LANDS = LOAD + STRIKE
/** So long after one has landed the next one begins, and after one that went past the bag. */
const [NEXT, NEXT_AFTER_A_MISS] = [0.09, 0.19]
/** His hips and shoulders are there a little before his fist. */
const EARLY = 0.022
const SETTLES = 0.36
/** From there on it is no hit. */
export const HITS_FROM = 0.05

const mixed = <T extends readonly number[]>(a: T, b: T, t: number): T => a.map((from, nth) => from + (b[nth] - from) * t) as unknown as T
const eased = (t: number) => { const s = Math.max(0, Math.min(1, t)); return s * s * (3 - 2 * s) }
const [NODES, LINK] = [15, 0.036]
/** So long a fist takes to the small bag. */
export const TAPS = 0.055

interface Throw { which: Punch; power: number; age: number; landed: boolean; done: () => void }
interface Arms { thrown: Throw | null; from: Reach; /** Where the fist was when it left the bag. */ left: Reach | null }

export interface Boxer {
  /** How he stands while he throws nothing. */
  rest: (how: Rest) => void
  /** Throws one after whatever is being thrown, and is done when it has landed or gone past. */
  throw: (which: Punch, power: number) => Promise<void>
  /** Hits the small bag right before his face, with this fist or with the one whose turn it is. */
  taps: (power: number, side?: Side) => void
  step: (seconds: number) => void
  /** Puts him into a picture. His ribs and his back are the parts up to the number that comes back. */
  lay: (to: Relief, view: View) => number
  /** Where the front of each fist is, and the middle of his chest. */
  readonly at: { left: Spot; right: Spot; chest: Spot }
  /** The fist that is on its way to the bag now, and how far it is, from 0 to 1. */
  readonly flies: { side: Side; which: Punch; share: number; power: number } | null
  /** Lets go of everybody who waits for a punch. */
  release: () => void
}

/** `surface` is where the bag can be hit now, by where on it, and `lands` is told when a fist is there. `loud` is how loud somebody
 * speaks, from 0 to 1, which moves his jaw. For whoever does not want to see things move he takes his poses at once. */
export function createBoxer({ still, near, surface, lands, loud }: {
  still: boolean
  /** What he hits is small and hangs right before his face. */
  near: boolean
  surface: (target: Target) => { at: Spot; into: Spot }
  lands: (which: Punch, power: number, at: Spot) => void
  loud: () => number
}): Boxer {
  let [clock, hops, tired] = [0, 0, 0]
  let doing: Rest = 'guards'
  let pose: Pose = RESTS.guards
  const waiting: Throw[] = []
  let now: Throw | null = null
  let trunk: { from: Trunk; is: Trunk } = { from: STANDS, is: STANDS }
  const arms: Record<Side, Arms & { is: Reach }> = {
    left: { thrown: null, from: GUARD.left, left: null, is: GUARD.left }, right: { thrown: null, from: GUARD.right, left: null, is: GUARD.right },
  }
  /** The small circles that he goes on hitting a small bag in. */
  const rolls: Record<Side, { age: number; power: number }> = { left: { age: 9, power: 0 }, right: { age: 9, power: 0 } }
  let next: Side = 'right'
  /** How far around they are, and how quick they have been lately. */
  let [turns, eager] = [0, 0]
  let [mouth, lid, spark] = [0.45, 0, 0]
  let glad = 0.4
  let body = bodyOf(standing(STANDS, 0.4), [])
  const anchor = () => inFrame(body.chest, [0.03, -0.12, 0.2])
  /** The loose end of his scarf when nothing moves. */
  const hangs = (): Spot[] => Array.from({ length: NODES }, (_, nth): Spot => plus(anchor(), [-nth * LINK * 0.94, -0.012 * nth + Math.sin(nth * 0.72) * 0.0036 * nth, -0.03]))
  let tail = hangs()
  let was = tail
  let lasted = 1 / 60
  /** How far each foot has gone from where it stands in his guard, and how far it is off the floor. */
  const steps: Record<Side, { gone: number; up: number }> = { left: { gone: 0, up: 0 }, right: { gone: 0, up: 0 } }

  function standing([turn, bend, lean, x, y, z, , headTurn, headBend, headLean]: Trunk, how: number): Stance {
    const hand: Hold = { at: [0, 0, 0], point: [1, 0, 0], palm: [0, -1, 0], curl: [1, 1, 1, 1, 1] }
    // Whatever else he does, he does not look straight ahead at the viewer.
    return { chest: { turn, bend, lean, at: [x, y, z] }, head: { turn: Math.max(34, headTurn), bend: headBend, lean: headLean }, glad: how, right: hand, left: hand }
  }

  /** The loose end of his scarf goes along with whatever he does. */
  function wave(dt: number): void {
    if (dt <= 0) return
    // As much of its speed is left after a second whatever the screen shows in one.
    const from = anchor(), before = tail, keeps = 0.93 ** (dt * 60) * Math.min(2, dt / Math.max(1e-4, lasted))
    lasted = dt
    tail = tail.map((at, nth) => nth ? plus(plus(at, minus(at, was[nth]), keeps), [-3.4, -0.2 + Math.sin(clock * 6.4 - nth * 0.62) * 3.4, 0], dt * dt) : from)
    was = before
    for (let round = 0; round < 6; round += 1) for (let nth = 1; nth < NODES; nth += 1) {
      const apart = minus(tail[nth], tail[nth - 1]), pull = times(unit(apart), (long(apart) - LINK) * (nth === 1 ? 1 : 0.5))
      tail[nth] = minus(tail[nth], pull)
      if (nth > 1) tail[nth - 1] = plus(tail[nth - 1], pull)
    }
  }

  function begin(one: Throw): void {
    now = one
    const arm = arms[handOf(one.which)]
    arm.thrown = one; arm.from = arm.is; arm.left = null
    trunk.from = trunk.is
  }
  const waits = (one: Throw) => one.power < HITS_FROM ? NEXT_AFTER_A_MISS : NEXT
  /** Without motion there are three pictures of a punch: before it, on the bag, and after it. */
  const moment = (age: number) => !still ? age : age < LOAD ? 0 : age < LANDS + 0.18 ? LANDS + 0.001 : 9

  /** His chest, his hips and his head at this moment of a punch. */
  function trunkNow(rest: Trunk): Trunk {
    if (!now) return rest
    const { which, power } = now, age = moment(now.age), { load, hit } = WAYS[which], miss = power < HITS_FROM, hard = 0.62 + 0.38 * power
    const end = mixed(STANDS, hit.trunk, miss ? 1.12 : hard) as Trunk
    const far: Trunk = miss ? [end[0], end[1] + 9, end[2] * 1.6, end[3] + 0.055, end[4] - 0.02, end[5], end[6], end[7], end[8] + 8, end[9] * 1.7] : end
    if (age < LOAD - EARLY) return mixed(trunk.from, mixed(STANDS, load.trunk, hard) as Trunk, eased(age / (LOAD - EARLY)))
    if (age < LANDS - EARLY) return mixed(mixed(STANDS, load.trunk, hard) as Trunk, far, ((age - LOAD + EARLY) / STRIKE) ** 1.25)
    const after = age - LANDS + EARLY, stays = miss ? 0.13 : 0.075
    if (after < stays) return mixed(far, mixed(STANDS, far, 1.06) as Trunk, after / stays)
    const back = (after - stays) / (miss ? SETTLES * 1.5 : SETTLES), home = mixed(mixed(STANDS, far, 1.06) as Trunk, rest, eased(back))
    if (!miss || back > 1) return home
    // He has to catch himself.
    const sways = Math.sin(back * 11) * (1 - back)
    return mixed(home, [home[0], home[1] + 7, home[2] + 11, home[3] + 0.02, home[4] - 0.018, home[5], home[6], home[7], home[8] + 6, home[9] + 9] as Trunk, sways)
  }

  /** One arm at this moment, from where its shoulder is by now. */
  function armNow(side: Side, guard: Reach, chest: Spot): Reach {
    const arm = arms[side], { thrown } = arm
    if (!thrown) return guard
    const { which, power } = thrown, age = moment(thrown.age), { load, hit, out } = WAYS[which], miss = power < HITS_FROM
    const back = load.reach.map((n, nth) => nth < 3 ? n + chest[nth] : n)
    if (age < LOAD) return mixed(arm.from, back, eased(age / LOAD))
    const goal = target(which, power, hit.reach)
    if (age < LANDS) {
      // It gets faster and faster until it is there, and a hook comes around the side.
      const t = ((age - LOAD) / STRIKE) ** 1.55, swings = 4 * t * (1 - t)
      return mixed(back, goal, t).map((n, nth) => nth < 3 ? n + out[nth] * swings : n)
    }
    if (age < LANDS + STAYS * (miss ? 1.6 : 1)) return goal
    arm.left ??= goal
    const comes = (age - LANDS - STAYS * (miss ? 1.6 : 1)) / (miss ? BACK * 1.35 : BACK)
    if (comes >= 1) { arm.thrown = null; arm.left = null; return guard }
    const t = 1 - (1 - comes) ** 2.4, lifts = Math.sin(Math.min(1, t) * Math.PI) * 0.02
    return mixed(arm.left, guard, t).map((n, nth) => nth === 1 ? n - lifts : n)
  }

  /** Where the wrist has to be for the front of the fist to be on the bag, or beside it. */
  function target(which: Punch, power: number, way: Reach): Reach {
    const { up, around } = TARGETS[which], { at } = surface({ up, around }), point: Spot = [way[3], way[4], way[5]], rises = which > 4
    // An uppercut meets it with its knuckles, and everything else with its front.
    const wrist = rises ? plus(plus(at, point, -FIST.long * 0.78), [-FIST.wide * 0.82, 0, 0]) : plus(at, point, -FIST.long * 0.93)
    if (power >= HITS_FROM) return [...plus(wrist, [1, 0, 0], 0.028 * power), ...way.slice(3)]
    const past: Spot = rises ? [-0.05, 0.16, which === 5 ? 0.02 : 0.1] : [which > 2 ? 0.02 : 0.1, which > 2 ? 0.02 : -0.02, which === 3 ? 0.3 : 0.24]
    return [...plus(wrist, past), ...way.slice(3)]
  }

  function guardOf(side: Side, head: Spot): Reach {
    const rest = pose[side], sways = still ? 0 : 1, turn = side === 'left' ? 0 : 1.7
    const circle: Spot = [Math.sin(clock * 3.1 + turn) * 0.008 * sways, Math.cos(clock * 3.1 + turn) * 0.009 * sways, 0]
    const pumps = doing === 'wins' ? Math.sin(clock * 9 + (side === 'left' ? 0 : Math.PI)) * 0.022 * sways : 0
    const at = plus(plus(plus([rest[0], rest[1], rest[2]], head), circle), [0, pumps, 0])
    if (!near || !(doing === 'guards' || doing === 'speaks')) return [...at, ...rest.slice(3)]
    return rolling(side, head)
  }

  /** Before a small bag both fists are up and go around one another, and each time one of them comes by it hits. */
  function rolling(side: Side, head: Spot): Reach {
    const { age, power } = rolls[side], far = side === 'left' ? -0.055 : 0.085
    const hits = age < 0.2 ? Math.sin(Math.min(1, age / TAPS) * Math.PI / 2) * (age < TAPS ? 1 : 1 - eased((age - TAPS) / 0.145)) : 0
    const turn = turns + (side === 'left' ? 0 : Math.PI), idles = (1 - hits) * (still ? 0 : 0.35 + eager * 0.65)
    const from: Spot = [head[0] + 0.185 + Math.cos(turn) * 0.022 * idles, head[1] - 0.075 + Math.sin(turn) * 0.024 * idles, head[2] + far]
    const { at } = surface({ up: 0.225, around: side === 'left' ? -20 : 24 }), goal = plus(at, [-FIST.long * 0.66, -0.075, 0])
    const wrist = plus(from, minus(goal, from), hits * (0.7 + power * 0.3))
    return reach(wrist, [0.62 + hits * 0.3, 0.8 - hits * 0.1, side === 'left' ? 0.16 : -0.16], [0.35, -0.7, side === 'left' ? 0.5 : -0.5], side === 'left' ? [-0.15, -1, -0.45] : [-0.45, -1, 0.5])
  }

  function step(dt: number): void {
    clock += dt
    for (const one of new Set([now, arms.left.thrown, arms.right.thrown])) if (one) one.age += dt
    if (now) {
      if (!now.landed && now.age >= LANDS) {
        now.landed = true
        const { at } = surface(TARGETS[now.which])
        spark = Math.max(spark, now.power)
        lands(now.which, now.power, at)
        now.done()
      }
      if (now.landed && waiting.length > 0 && now.age >= LANDS + waits(now)) begin(waiting.shift()!)
      else if (now.age > LANDS + 0.1 + SETTLES * 1.6) now = null
    } else if (waiting.length > 0) begin(waiting.shift()!)
    for (const roll of Object.values(rolls)) roll.age += dt
    eager *= Math.exp(-dt * 1.6)
    turns += dt * (2.4 + eager * 8)
    const rest = RESTS[doing], quick = still ? 1 : 1 - Math.exp(-dt * 9)
    pose = { trunk: mixed(pose.trunk, rest.trunk, quick), left: mixed(pose.left, rest.left, quick), right: mixed(pose.right, rest.right, quick), glad: pose.glad + (rest.glad - pose.glad) * quick, open: pose.open + (rest.open - pose.open) * quick }

    // He is light on his feet: a small hop from one to the other, quicker while somebody speaks, and none in a punch.
    const speaks = doing === 'speaks' ? Math.min(1, loud()) : 0, busy = now ? 1 : 0
    tired += (busy - tired) * Math.min(1, dt * 9)
    hops += dt * (doing === 'wins' ? 8.5 : doing === 'speaks' ? 7.4 + speaks * 3 : 5.2)
    const light = still || doing === 'lost' ? 0 : (1 - tired) * (doing === 'listens' ? 0.35 : doing === 'wins' ? 1.7 : 1)
    const up = Math.abs(Math.sin(hops)) * 0.014 * light, side = Math.sin(hops) * light, breath = still ? 0 : Math.sin(clock * 1.7)
    const rests: Trunk = [pose.trunk[0] + side * 2.2, pose.trunk[1] + breath * 0.6, pose.trunk[2] + side * 1.6, pose.trunk[3] + side * 0.009, pose.trunk[4] + up + breath * 0.003, pose.trunk[5], pose.trunk[6] - side * 5, pose.trunk[7] - side * 1.5, pose.trunk[8], pose.trunk[9] + side * 1.2]
    trunk.is = trunkNow(rests)
    glad = pose.glad
    const [, , , x, y, z] = trunk.is, chest: Spot = [x, y, z]
    body = bodyOf(standing(trunk.is, glad), tail)
    const { at: head } = body.head
    for (const which of ['left', 'right'] as const) {
      const hand = armNow(which, guardOf(which, head), chest)
      arms[which].is = hand
      body = { ...body, [which]: limb(which, hand) }
    }
    body = { ...body, hips: turnedTo([x * 0.72 - 0.008, -0.3 + y * 0.85, 0], trunk.is[6], 0, trunk.is[2] * 0.35) }
    walk(dt, side)
    if (still) { tail = hangs(); was = tail } else wave(Math.min(dt, 0.034))
    body = { ...body, tail }

    spark *= Math.exp(-dt * 7)
    // He breathes out with every punch, and bites when he winds up for one.
    const bites = now && now.age < LOAD ? 1 : 0, wide = doing === 'speaks' ? 0.18 + speaks * 1.15 : pose.open * (1 - bites * 0.8) + spark * 0.55
    mouth += (wide - mouth) * Math.min(1, dt * 24)
    const blinks = !still && clock % 4.3 < 0.13 ? 1 : 0, narrow = now && now.age < LANDS ? 0.42 : 0
    lid += (Math.max(blinks, narrow) - lid) * Math.min(1, dt * 30)
  }

  /** He steps into a punch with his hips, and on the way back again. `side` is on which foot he is in his small hops, from -1, the one behind,
   * to 1, the one ahead: the other one is in the air. */
  function walk(dt: number, side: number): void {
    const [hips] = body.hips.at
    for (const which of ['left', 'right'] as const) {
      const step = steps[which], goal = Math.max(0, hips - 0.012) * FEET[which].goes, before = step.gone
      step.gone += (goal - step.gone) * (still ? 1 : 1 - Math.exp(-dt * 24))
      const moves = still || dt <= 0 ? 0 : Math.min(0.022, Math.abs(step.gone - before) / dt * 0.03), hops = Math.max(0, which === 'left' ? -side : side) ** 1.5 * 0.017
      step.up += (Math.max(moves, hops) - step.up) * (still ? 1 : 1 - Math.exp(-dt * 30))
    }
  }
  /** One leg as he stands now. The heel of a foot comes up when his hips turn over it. */
  function leg(which: Side): Leg {
    const { at, points, turns } = FEET[which], { gone, up } = steps[which], turned = trunk.is[6] - RESTS.guards.trunk[6], way = (points + turned * turns) * Math.PI / 180
    const toe: Spot = [Math.sin(way), 0, Math.cos(way)], heel = which === 'right' ? Math.max(0, turned - 6) * 0.5 : Math.max(0, -turned - 6) * 0.8
    return planted(inFrame(body.hips, [which === 'right' ? 0.058 : -0.058, 0, -0.02]), plus(at, [gone, up, 0]), plus(toe, [0, 0.06, 0]), toe, Math.min(32, heel))
  }

  function limb(side: Side, hand: Reach): Arm {
    const hold: Hold = { at: [hand[0], hand[1], hand[2]], point: unit([hand[3], hand[4], hand[5]]), palm: unit([hand[6], hand[7], hand[8]]), curl: [1, 1, 1, 1, 1] }
    const arm = armOf(side, body.chest, hold, [hand[9], hand[10], hand[11]]), { ahead, right } = gloveFrame(side, { wrist: arm.wrist, point: hold.point, palm: hold.palm })
    // His fingers are inside of the glove, and only his wrist is to be seen.
    const inside = (aside: number): readonly [Spot, Spot, Spot, Spot] => { const at = plus(plus(arm.wrist, ahead, 0.04), right, aside); return [at, at, at, at] }
    return { ...arm, fingers: [inside(0), inside(0.012), inside(0), inside(0), inside(-0.012)] }
  }
  const gloveOn = (side: Side): Frame => {
    const { is } = arms[side]
    return gloveFrame(side, { wrist: body[side].wrist, point: [is[3], is[4], is[5]], palm: [is[6], is[7], is[8]] })
  }
  const front = (side: Side): Spot => { const { at, ahead } = gloveOn(side); return plus(at, ahead, FIST.long) }

  step(0)
  return {
    rest(how) { doing = how },
    throw: (which, power) => new Promise(done => { waiting.push({ which, power: Math.max(0, Math.min(1, power)), age: 0, landed: false, done }) }),
    taps(power, side = next) { next = side === 'left' ? 'right' : 'left'; rolls[side].age = 0; rolls[side].power = power; eager = 1; spark = Math.max(spark, power * 0.4) },
    step,
    lay(to, view) {
      const glint = (nth: number) => 1 + (still ? 0 : 0.3 * Math.sin(clock * (1.7 + nth * 0.5) + nth * 2))
      const face: Face = { open: mouth, lid, glad: Math.max(0, glad), stars: [(1 + spark * 0.45) * (1 - lid * 0.55), glint(1), glint(2)] }
      const last = drawBody(to, body, view, face)
      layLegs(to, view, body.hips, [leg('right'), leg('left')], 180, RING_CLOTHES)
      layGlove(to, view, gloveOn('left'), 200)
      layGlove(to, view, gloveOn('right'), 206)
      return last
    },
    get at() { return { left: front('left'), right: front('right'), chest: body.chest.at } },
    get flies() {
      if (!now || now.age < LOAD || now.age > LANDS + 0.02) return null
      return { side: handOf(now.which), which: now.which, share: Math.min(1, (now.age - LOAD) / STRIKE), power: now.power }
    },
    release() { for (const one of [...waiting.splice(0), ...(now && !now.landed ? [now] : [])]) { one.landed = true; one.done() } },
  }
}
