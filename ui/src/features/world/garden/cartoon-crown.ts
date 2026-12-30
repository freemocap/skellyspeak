import { KINGS, STANDS } from '../art/beetles'
import { glintOf, foldOf, quarter, stoneOf } from '../art/cartoon'
import { crownOf, type Bearing } from '../art/king'
import { RAMPS } from '../art/palette'
import type { Spot } from '../art/solid'
import { along, arc, bow, brakes, gathers, keyed, soft, swings, type Cartoon, type Place, type Stage } from './cartoon'
import type { Act, Reaches } from './gardener'

/** The king has lost his crown in the garden, and comes back for it on his toes. Butterflies have an eye on it as well, and he does not let
 * go of what is his. */

/** When what happens, in seconds. */
const T = {
  peeks: 0.3, runs: 0.84, stone: 1.28, clear: 1.98, again: 2.2, there: 2.66, bows: 2.7, throws: 2.92, wears: 3.24, taken: 3.78,
  holds: 4.1, lifts: 4.74, sees: 5.12, out: 5.66, falls: 6.02, comes: 6.12, lies: 7.02, over: 7.72,
}
const STEPS = [0.9, 1, 1.1, 1.2, 2.28, 2.38, 2.48, 2.58]
/** When the crown touches the ground on its way back. */
const HOPS = [6.38, 6.66, 6.84, 6.95]

/** So far he comes with one step of all his feet, and so far down his shell is between them when he walks on his toes, and when he lies
 * there like a stone. */
const [STRIDE, TIPTOE, LIES] = [22, -5, 11]
/** So long his feelers are, from his head to what they hold. */
const FEELERS = 13

/** Hands behind his back: nobody has seen anything. */
const [RIGHT, LEFT]: readonly Reaches[] = [
  { at: [0.06, -0.34, -0.2], point: [1, -0.3, -0.3], palm: [0, 0, -1], elbow: [-1, -0.3, -0.2] },
  { at: [-0.12, -0.34, -0.22], point: [-1, -0.3, -0.3], palm: [0, 0, -1], elbow: [1, -0.3, -0.3] },
]
/** Where each of the butterflies has hold of the crown, and what it looks like. */
const WINGS = [{ x: -15, y: -6, seed: 1 }, { x: 15, y: -7, seed: 4 }, { x: 1, y: -17, seed: 3 }]

function play(stage: Stage) {
  const { specks } = stage
  /** Where the crown lies: next to Skelly on a phone, and not far from the brambles where there is more room. */
  const lies = () => Math.round(Math.max(stage.beside + 14, stage.right - 168))
  const there = () => lies() + 50, hidden = () => stage.right + 70, peeps = () => stage.right + 42, middle = () => peeps() - (peeps() - there()) * 0.54
  // He is large, and whoever is quick on so many feet needs a picture for each moment of it.
  for (let nth = 0; nth < 16; nth += 1) stage.ahead('king', 0, { ...STANDS, step: nth / 16, dips: TIPTOE, crown: null })
  /** The middle of his shell, for as long as he has his feet on the ground. */
  const middleAt = (t: number) => keyed(t, [
    [T.peeks, hidden()], [T.peeks + 0.17, peeps(), brakes], [T.runs - 0.12, peeps()], [T.runs, peeps() + 5], [T.stone, middle(), soft],
    [T.again, middle()], [T.again + 0.06, middle() + 3], [T.there, there(), soft],
  ])
  const walked = (t: number) => (hidden() - middleAt(t)) / STRIDE

  function poseAt(t: number): Bearing {
    const pose = { ...STANDS, step: walked(t), look: 'calm' as Bearing['look'], gaze: [-1, 0] as Bearing['gaze'], crown: null as Bearing['crown'] }
    const blinks = (at: number) => t > at && t < at + 0.09
    if (t < T.runs) {
      // Is anybody there? To the left, to the right, and then low, ready to run.
      const crouches = t > T.runs - 0.16
      return {
        ...pose, look: crouches ? 'cross' : blinks(0.6) ? 'shut' : 'wide', gaze: t < 0.56 ? [-1, 0.2] : t < 0.72 ? [0.8, 0] : [-1, 0.3],
        dips: crouches ? 6 : 0, nods: crouches ? 4 : 0, feelers: crouches ? 1 : -0.4,
      }
    }
    // He lets himself fall like a stone, and gets up nearly as fast.
    const falls = t < T.again ? 1 - along(t, T.stone, T.stone + 0.05) : brakes(along(t, T.again, T.again + 0.1))
    if (t < T.stone + 0.05 || (t >= T.again && t < T.there)) {
      return { ...pose, look: 'wide', gaze: [-1, 0.5], dips: Math.round(LIES + (TIPTOE - LIES) * falls), leans: 5, nods: -2, feelers: 0.9 }
    }
    if (t < T.again) {
      return { ...pose, dips: LIES, look: blinks(2.08) ? 'shut' : 'calm', gaze: t < 2.06 ? [0.8, -0.2] : [-1, -0.2], feelers: t < 2 ? 0.8 : -0.4 }
    }
    if (t < T.throws) return {
      ...pose, look: 'glad', dips: Math.round(TIPTOE * (1 - along(t, T.bows, T.bows + 0.1)) + 5 * along(t, T.bows, T.bows + 0.1)),
      nods: -2 + 15 * soft(along(t, T.bows, T.bows + 0.14)), leans: 5, feelers: 0.8,
    }
    if (t < T.wears) return {
      ...pose, look: 'wide', gaze: [-0.4, -1], dips: Math.round(keyed(t, [[T.throws, 5], [T.throws + 0.08, -5, brakes], [T.wears, -3]])),
      nods: keyed(t, [[T.throws, 13], [T.throws + 0.08, -9, brakes], [T.wears, -5]]),
      leans: keyed(t, [[T.throws, 5], [T.throws + 0.08, -2, brakes]]), feelers: 0.4,
    }
    // As he should be: chest out, eyes half closed, and a good look around.
    if (t < T.taken + 0.12) {
      const lands = swings(t - T.wears, 26, 9) * 4
      return {
        ...pose, look: t < T.wears + 0.1 ? 'shut' : 'proud', gaze: t < 3.5 ? [-1, 0] : [0.7, 0], dips: Math.round(-2 + lands), nods: -4 + lands,
        leans: -3, feelers: -0.2,
      }
    }
    // Something is missing on his head.
    if (t < T.holds) return { ...pose, look: 'wide', gaze: [-0.2, -1], dips: -3, nods: -4, leans: -2, feelers: -1 }
    const flies = t > T.lifts
    return {
      ...pose, look: !flies ? 'cross' : t < T.sees ? 'proud' : 'wide', gaze: t > T.sees ? [-0.6, 1] : [-0.3, -1], grips: true, hangs: flies,
      step: flies ? t * (t > T.sees ? 5 : 2.2) : 0, dips: flies ? 0 : -7, bites: t > T.sees ? 1 : 0,
    }
  }

  /** The place on his head where the crown sits. */
  const topOf = (t: number): Place => { const { x, y } = stage.neck('king', poseAt(t), middleAt(t), stage.foot); return { x: x + 1, y: y - 13 } }
  /** Where the crown is while the butterflies have it: three pulls, each a little higher, and then it goes up and away. */
  function pulledTo(t: number): Place {
    const from = topOf(T.taken)
    const tugs = t < T.holds ? along(t, T.taken, T.holds) * 13 + arc(along(t, 3.84, 3.94)) * 3
      : keyed(t, [[T.holds, 13], [T.holds + 0.09, 5, brakes], [4.3, 21], [4.38, 15], [4.52, 34], [4.6, 29], [T.lifts, 46]])
    if (t < T.lifts) return { x: from.x + Math.max(0, tugs - 10) * 0.36, y: from.y - tugs }
    const start = { x: from.x + 13, y: from.y - 46 }
    const end = { x: stage.plot.width + 96, y: Math.min(start.y - 26, stage.plot.sky * 0.9) }, far = along(t, T.lifts, T.out)
    return {
      x: start.x + (end.x - start.x) * (far * 0.35 + far * far * 0.65),
      y: start.y + (end.y - start.y) * soft(Math.min(1, far * 1.15)) + Math.sin(t * 17) * 2.4 * (1 - far * 0.5),
    }
  }
  function crownAt(t: number): Place & { turns: number; wide: number } | null {
    const rests = { turns: 0, wide: 1 }
    if (t < T.throws) return { x: lies(), y: stage.foot, ...rests }
    if (t < T.wears) {
      // Up from his brow, over and over, and down on his head.
      const far = along(t, T.throws, T.wears), to = topOf(T.wears), turn = Math.cos(far * Math.PI * 4)
      return { x: lies() + (to.x - lies()) * far, y: stage.foot + (to.y - stage.foot) * far - arc(far) * 40, turns: 0, wide: Math.max(0.25, Math.abs(turn)) }
    }
    if (t < T.taken) { const at = topOf(t); return { x: at.x, y: at.y - Math.abs(swings(t - T.wears, 22, 11)) * 5, ...rests } }
    if (t < T.out) return { ...pulledTo(t), ...rests }
    if (t < T.comes) return null
    // It has come down over there, too, and rolls home.
    const x = keyed(t, [[T.comes, stage.right + 12], [T.lies, lies(), brakes]]), nth = HOPS.findIndex(at => at > t)
    const [from, to] = nth <= 0 ? [T.comes, HOPS[0]] : [HOPS[nth - 1], HOPS[nth]], high = nth < 0 ? 0 : [0, 17, 8, 3][nth] ?? 0
    const y = nth === 0 ? stage.foot - 44 * (1 - along(t, from, to) ** 2) : stage.foot - arc(along(t, from, to)) * high
    return { x, y, turns: Math.round((lies() - x) / 9.5), wide: 1 }
  }
  function king(t: number): void {
    const pose = poseAt(t), { foot } = stage, x = middleAt(t)
    if (t < T.peeks || t > T.out + 0.1) return
    if (t < T.stone + 0.05 || (t >= T.again && t < T.holds)) { stage.shade(x, foot, 84); stage.beetle('king', 0, pose, x, foot); return }
    if (t < T.again) {
      // A stone, with letters on it, as there are many around here. After a while it has eyes.
      const out = keyed(t, [[T.clear, 0], [T.clear + 0.1, 19, brakes], [T.again - 0.04, 21]])
      const drops = 1 - arc(along(t, T.stone, T.stone + 0.2)) * 0.1
      stage.shade(x, foot, 84)
      if (out > 0) stage.beetle('king', 0, pose, x, foot, { body: false, head: { x: x - 26 - out, y: foot - 17 } })
      stage.put('stone', stoneOf, x, foot, { high: drops, wide: 2 - drops })
      return
    }
    // They have the crown, he has the crown, and his head goes along. His neck gives way first, and the rest of him comes after it.
    const at = pulledTo(t), flies = along(t, T.lifts, T.lifts + 0.22)
    const sways = t > T.lifts ? Math.sin((t - T.lifts) * 9) * 8 * Math.exp(-(t - T.lifts) * 0.7) : 0
    const head = { x: at.x - 1, y: at.y + FEELERS + 13 }
    const hangs = { x: head.x + 30 - sways, y: head.y + 56 }
    const body = { x: x + (hangs.x - x) * brakes(flies), y: foot + (Math.min(foot, hangs.y) - foot) * soft(flies) }
    stage.shade(body.x, foot, 84 * Math.max(0.3, 1 - (foot - body.y) / 90))
    const root = { x: body.x - 27, y: body.y - 29 }
    const neck = bow(
      root, { x: root.x - 13, y: (root.y + head.y) / 2 + 4 }, { x: head.x + 3, y: head.y + 12 },
      Math.max(3, Math.round(Math.hypot(head.x - root.x, head.y - root.y) / 5.5))
    )
    stage.beetle('king', 0, pose, body.x, body.y, { head: false })
    for (const { x: a, y: b } of neck) stage.put('fold', () => ({ art: foldOf(), x: 11, y: 6 }), a, b)
    stage.beetle('king', 0, pose, body.x, body.y, { body: false, head })
    for (const side of [-1, 1]) {
      const [root, bent] = [{ x: head.x + (side < 0 ? -7 : 5), y: head.y - 11 }, { x: head.x + side * 9, y: head.y - 17 }]
      stage.stem([root, bent, { x: at.x + side * 4, y: at.y - 1 }], 1, KINGS.body)
    }
  }

  function draws(t: number): void {
    const at = crownAt(t), { foot } = stage
    const shines = (from: number, long: number, x: number, y: number) => {
      const share = along(t, from, from + long)
      if (share <= 0 || share >= 1) return
      const size = Math.round(arc(share) * 6)
      stage.put(`glint ${size}`, () => ({ art: glintOf(size), x: size, y: size }), x, y)
    }
    const crowns = () => {
      if (!at) return
      const turned = () => { const art = quarter(crownOf(), at.turns); return { art, x: art.width / 2, y: art.height } }
      stage.put(`crown ${((at.turns % 4) + 4) % 4}`, turned, at.x, at.y, { wide: at.wide })
    }
    const grounded = t < T.throws || t >= T.comes
    if (at && grounded) { stage.shade(at.x, foot, 16); crowns() }
    king(t)
    if (at && !grounded) crowns()
    if (at) {
      shines(0.1, 0.34, at.x + 3, at.y - 7); shines(0.5, 0.3, at.x - 4, at.y - 5)
      shines(T.wears + 0.12, 0.34, at.x + 5, at.y - 8); shines(T.lies + 0.14, 0.36, at.x + 4, at.y - 6)
    }
    if (t < T.taken - 0.7 || t > T.out) return
    WINGS.forEach(({ x, y, seed }, nth) => {
      // They come over from where he looks at the sky, one after the other.
      const share = along(t, T.taken - 0.7 + nth * 0.06, T.taken - 0.04), to = t < T.taken ? topOf(t) : pulledTo(t)
      const from = { x: stage.beside + 10 + nth * 16, y: stage.plot.sky * 0.4 - nth * 9 }
      const flutters = Math.sin(t * 13 + nth * 2) * 5 * (1 - share), late = t < T.taken ? soft(share) : 1
      const sinks = t < T.taken ? gathers(share) * 0.4 + share * 0.6 : 1
      const at = { x: from.x + (to.x + x - from.x) * late, y: from.y + (to.y + y - from.y) * sinks + flutters - arc(share) * 8 }
      stage.fly(seed, t * (t > T.holds ? 90 : 46) + nth * 3, at.x, at.y, t > T.lifts || x < 0)
    })
  }

  return {
    him(t: number): Act {
      const kept = { right: RIGHT, left: LEFT }, hums = Math.sin(t * 5.2)
      if (t < T.stone + 0.06 || (t > T.clear && t < T.taken)) {
        return { ...kept, chest: { lean: 1 + hums, turn: 33 }, head: { turn: 38, bend: -11, lean: hums * 6 }, glad: 0.7 }
      }
      if (t < T.clear) return { ...kept, chest: { lean: 9, bend: 5 }, head: { turn: 54, lean: t < 1.7 ? 13 : -7 }, glad: 0.15 }
      if (t < T.falls) return {
        ...kept, chest: { lean: t < T.lifts ? 5 : -3, bend: t < T.lifts ? 3 : -4 }, head: { turn: 56, lean: 5 }, glad: 0.55,
        open: t > T.holds ? 1.2 : 0.7,
      }
      if (t < T.falls + 0.26) {
        const chest = { lean: -6, bend: 5, at: [-0.02, -0.02, 0] as Spot }
        return { ...kept, chest, head: { turn: 50, bend: 9, lean: -9 }, glad: 0, lid: 0.8, open: 0.2 }
      }
      return { ...kept, chest: { lean: 4, bend: 3 }, head: { turn: 50, lean: 7 }, glad: t > T.lies ? 1 : 0.4 }
    },
    looks(t: number): Place | null {
      if (t > T.stone && t < T.clear) return { x: middle() - 20, y: stage.foot - 20 }
      if (t > T.taken && t < T.falls) return t < T.out ? pulledTo(t) : { x: stage.plot.width, y: 0 }
      return t >= T.falls + 0.26 ? crownAt(t) : null
    },
    step(t: number, seconds: number, passes: (at: number) => boolean): void {
      const { foot, right, plot: { rows } } = stage, dirt = [RAMPS.lush[4], RAMPS.lush[3], RAMPS.dirt[4]]
      if (passes(T.peeks)) stage.rustle(1.5, rows.length - 2)
      for (const at of STEPS) if (passes(at)) specks.puff(middleAt(at) + 20, foot, 2, dirt, 16)
      if (passes(T.stone)) { specks.puff(middle() - 30, foot, 6, dirt, 46); specks.puff(middle() + 30, foot, 6, dirt, 46); stage.shake(1.2) }
      if (passes(T.holds)) { const { x, y } = crownAt(t)!; specks.sparks(x, y, 5, 30) }
      if (passes(T.lifts)) specks.puff(there(), foot, 14, dirt, 44)
      // Whatever nobody has understood falls off him on the way.
      if (t > T.lifts && t < T.out && Math.floor(t * 14) !== Math.floor((t - seconds) * 14)) {
        const at = pulledTo(t)
        if (at.x < right) specks.letters(at.x + 34, at.y + 70, foot, 1, Math.floor(t * 40), 0.7)
      }
      if (passes(T.falls)) {
        stage.rustle(3.4); stage.shake(3); specks.letters(right + 6, foot - 24, foot, 12, 5, 1.9)
        specks.puff(right + 4, foot - 18, 26, [RAMPS.dirt[4], RAMPS.cream[3], RAMPS.dirt[3]], 90)
      }
      for (const at of HOPS.slice(0, 3)) if (passes(at)) specks.puff(crownAt(at)!.x, foot, 3, dirt, 20)
    },
    behind(t: number): void { if (t < T.lifts || t > T.out) draws(t) },
    // Whoever is in the air is closer than any bramble.
    before(t: number): void { if (t >= T.lifts && t <= T.out) draws(t) },
    looked: (t: number): Place => {
      const at = crownAt(t < 1 ? 0 : t) ?? { x: stage.plot.width / 2, y: stage.foot }
      return { x: at.x, y: Math.min(stage.foot, at.y) - 6 }
    },
  }
}

export const crownThief: Cartoon = {
  seconds: T.over, play,
  moments: [
    { at: T.peeks, kind: 'whoosh' }, ...STEPS.slice(0, 4).map(at => ({ at, kind: 'step' as const })), { at: T.stone, kind: 'thud' },
    ...STEPS.slice(4).map(at => ({ at, kind: 'step' as const })), { at: T.throws, kind: 'whoosh' }, { at: T.wears, kind: 'pop' },
    { at: T.holds, kind: 'pop' }, { at: T.lifts, kind: 'whoosh' }, { at: T.falls, kind: 'thud' },
    ...HOPS.map(at => ({ at, kind: 'step' as const })),
  ],
}
