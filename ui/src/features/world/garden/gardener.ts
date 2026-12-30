import { armOf, createMover, turnedTo, type Hold, type Stance } from '../beginning/acting'
import { HALF_HEAD, drawBody, seen, type Body, type Face, type View } from '../art/skeleton'
import { between, inFrame, minus, plus, times, unit, type Frame, type Relief, type Spot } from '../art/solid'
import { layCan, layFork, layHorn, layLegs, legOf, prongs, spoutOf } from '../art/tools'

/** The great Skelly in his garden, with the joints that he has in the opening, and with legs. He goes on breathing, blinking and looking
 * about as he does there. Whatever he holds has its own time: a band that snaps is faster than anybody's shoulders. */

export type Tool = 'slingshot' | 'megaphone' | 'can'
export type Doing = 'ready' | 'eases' | 'glad' | 'cheers' | 'winces' | 'frets'

/** One arm: where its wrist is, where the hand points, where its palm is, which way the elbow goes, and how far the fingers are bent. */
type Reach = readonly number[]
const FIST = [0.85, 1, 1, 1, 1] as const, PINCH = [0.55, 0.62, 0.8, 0.95, 1] as const
const SPREAD = [0.05, 0.1, 0.06, 0.1, 0.2] as const, LOOSE = [0.3, 0.3, 0.36, 0.42, 0.5] as const
const reach = (at: Spot, point: Spot, palm: Spot, elbow: Spot, curl: readonly number[]): Reach =>
  [...at, ...unit(point), ...unit(palm), ...unit(elbow), ...curl]
const mixed = (a: Reach, b: Reach, t: number): Reach => a.map((from, nth) => from + (b[nth] - from) * t)
const spot = (a: Reach, from: number): Spot => [a[from], a[from + 1], a[from + 2]]
const eased = (t: number) => { const s = Math.max(0, Math.min(1, t)); return s * s * (3 - 2 * s) }

/** Where his feet stand, from the middle of his chest, and how high that is over the ground, in meters. */
export const STANDS = 0.795
const FEET: readonly [Spot, Spot] = [[-0.125, -STANDS + 0.055, 0.085], [0.125, -STANDS + 0.055, -0.05]]
const TOES: readonly [Spot, Spot] = [[0.86, 0, 0.52], [1, 0, 0.12]]
/** In seconds: he draws the band all the way back, it snaps, his hand comes back for it, and it is half drawn again. */
const [DRAWS, FOLLOWS, FETCHES] = [0.05, 0.2, 0.26]
/** How far back the band is, in meters from the fork: half drawn, and all the way. */
const [HALF, WHOLE] = [0.22, 0.39]

/** One arm in a small scene: where its wrist is, from his shoulder, and the rest as in all of his poses. */
export interface Reaches { at: Spot; point: Spot; palm: Spot; elbow: Spot; curl?: readonly number[] }
/** What he does in a small scene. Whatever it says nothing of is as it is with somebody who looks on, with nothing in his hands. */
export interface Act {
  chest?: Partial<Stance['chest']>
  /** Without a `bend` he looks at what he has been told to `aim` at. */
  head?: Partial<Stance['head']>
  glad?: number
  /** How far his eyes are closed, and his mouth is open. */
  lid?: number
  open?: number
  right?: Reaches
  left?: Reaches
  /** He holds the can, tipped by so many degrees. */
  can?: number
  /** How fast his arms follow. */
  quick?: number
  /** Something throws him forward, or back below zero, from his hips up and by so many degrees. It does not wait for his joints. */
  thrown?: number
}
/** His arms while nothing is to be done with them. */
const [HANGS_RIGHT, HANGS_LEFT]: readonly Reaches[] = [
  { at: [-0.1, -0.41, 0.09], point: [-0.02, -1, 0.1], palm: [1, 0, 0.2], elbow: [-0.6, -0.6, 0.4] },
  { at: [0.1, -0.41, 0.03], point: [0.2, -1, 0.1], palm: [-0.6, 0, 0.8], elbow: [0.5, -0.7, -0.5] },
]

const RAD = Math.PI / 180
/** Turned in the picture, forward, around a spot. */
const tipped = (at: Spot, around: Spot, by: number): Spot => {
  const [a, b, c] = minus(at, around), [cos, sin] = [Math.cos(by * RAD), Math.sin(by * RAD)]
  return plus([a * cos + b * sin, b * cos - a * sin, c], around)
}
const framed = ({ at, right, ahead, up }: Frame, around: Spot, by: number): Frame => {
  const way = (to: Spot) => tipped(to, [0, 0, 0], by)
  return { at: tipped(at, around, by), right: way(right), ahead: way(ahead), up: way(up) }
}
/** His back gives way to it first, and his neck even more. */
function thrown(body: Body, by: number): Body {
  const hips: Spot = [body.chest.at[0] * 0.55, -0.295, 0], chest = framed(body.chest, hips, by * 0.6), head = framed(body.head, hips, by * 0.6)
  return { ...body, chest, head: framed(head, inFrame(chest, [0, -0.02, 0.215]), by * 0.7), tail: body.tail.map(at => tipped(at, hips, by * 0.6)) }
}

/** Draws a band in two tones, and the drop that is in it. */
export type Strung = (paper: CanvasRenderingContext2D, tones: { light: string; dark: string }, dew: HTMLCanvasElement) => void

export interface Gardener {
  does: (doing: Doing) => void
  /** He plays in a small scene, until there is nothing more for him to do in it. */
  acts: (act: Act | null) => void
  hold: (tool: Tool) => void
  /** What he looks at and aims at, in meters from the middle of his chest, or null for nothing in particular. */
  aim: (at: Spot | null, hard: boolean) => void
  speak: (on: boolean) => void
  /** Lets go of the band. */
  shoot: () => void
  /** Something has gone well: his eyes say so for a moment, the more the better it was, from 0 to 1. */
  joys: (much: number) => void
  /** How far the can is tipped, from 0 to 1. */
  tip: number
  step: (seconds: number) => void
  /** Nothing about him is quick right now, so that half as many pictures of him will do. */
  readonly calm: boolean
  /** Puts him into a picture. His ribs and his back are the parts up to the number that comes back. */
  lay: (to: Relief, view: View) => number
  /** What is too thin to be solid, as it is at this moment: the band, and the drop in it. */
  strung: (view: View) => Strung
  /** Where the band ends, the horn and which way that points, where the water comes out, and his head, in meters. */
  readonly from: { fork: Spot; horn: Spot; points: Spot; spout: Spot; head: Spot }
}

/** `loud` is how loud somebody speaks, from 0 to 1. `near` is for a picture that has little room beside him. */
export function createGardener({ still, near, loud }: { still: boolean; near: () => boolean; loud: () => number }): Gardener {
  let [tool, doing, clock, since]: [Tool, Doing, number, number] = ['slingshot', 'ready', 0, 0]
  let [aims, eager, wish]: [number, number, Spot] = [0, 0, [1, 0, 0]]
  /** How far back the band is and how fast that changes, and how long ago he let go of it. */
  let [band, snap, gone] = [HALF, 0, 9]
  let speaking = false, tilt = 0
  let [kick, kicked, joy] = [0, 0, 0]
  let act: Act | null = null

  const goal = () => Math.max(-52, Math.min(52, Math.atan2(wish[1], wish[0]) * 180 / Math.PI))
  function stance(): Stance {
    const hand: Hold = { at: [0, 0, 0], point: [1, 0, 0], palm: [0, -1, 0], curl: LOOSE }, base = { right: hand, left: hand }
    // He looks where he is going to aim before his arms are there.
    const lean = aims * 0.2, look = -goal() * 0.62
    if (act) return {
      ...base, chest: { turn: 34, bend: 1, lean: 2, at: [0, 0, 0], ...act.chest }, head: { turn: 48, bend: 4 + look, lean: 4, ...act.head },
      glad: act.glad ?? 0.5,
    }
    switch (doing) {
      case 'glad': return { ...base, chest: { turn: 32, bend: -3, lean: 2, at: [0, 0.012, 0] }, head: { turn: 44, bend: -6, lean: 6 }, glad: 0.9 }
      case 'cheers': return {
        ...base, chest: { turn: 28, bend: -6, lean: 0, at: [0, 0.02 + Math.abs(Math.sin(since * 7)) * 0.05, 0] },
        head: { turn: 40, bend: -9, lean: Math.sin(since * 7) * 6 }, glad: 1,
      }
      case 'winces':
        return { ...base, chest: { turn: 30, bend: 5, lean: -6, at: [-0.03, -0.012, 0] }, head: { turn: 46, bend: 8 + look, lean: -9 }, glad: 0.05 }
      case 'frets': return { ...base, chest: { turn: 34, bend: 7, lean: 3, at: [0.014, -0.02, 0] }, head: { turn: 50, bend: 12 + look, lean: 5 }, glad: 0 }
      case 'eases': return {
        ...base, chest: { turn: 36, bend: -1, lean: 3, at: [0, 0, 0] }, head: { turn: 42 + Math.sin(clock * 0.5) * 8, bend: 4, lean: 4 },
        glad: 0.55,
      }
      case 'ready':
    }
    if (tool === 'slingshot') {
      const at: Spot = [-0.012 - (band - HALF) * 0.12 + kick * 0.035, -0.012, 0]
      const chest = { turn: 22 + kick * 10, bend: 2 + kick * 5, lean: lean - 1 + kick * 4, at }
      return { ...base, chest, head: { turn: 53, bend: 5 + look, lean: 6 - lean * 0.4 }, glad: 0.32 }
    }
    if (tool === 'megaphone') {
      const loudly = speaking ? loud() : 0, at: Spot = [0.012 + loudly * 0.03, 0, 0]
      const chest = { turn: 40, bend: speaking ? -3 + loudly * 7 : 1, lean: lean + 2, at }
      return { ...base, chest, head: { turn: 58, bend: 1 + look, lean: 3 }, glad: 0.4 }
    }
    const chest = { turn: 34, bend: 3 + tilt * 7, lean: 3 + tilt * 4, at: [tilt * 0.02, -tilt * 0.012, 0] as Spot }
    return { ...base, chest, head: { turn: 47, bend: 9 + tilt * 4, lean: 7 }, glad: 0.55 }
  }
  const mover = createMover(
    () => { const now = stance(); return joy > 0.01 ? { ...now, glad: Math.max(now.glad, joy) } : now },
    () => doing === 'winces' && since < 0.35
  )
  let body: Body = mover.body
  let legs = [legOf(FEET[0], FEET[0], [1, 0, 0], TOES[0]), legOf(FEET[1], FEET[1], [1, 0, 0], TOES[1])] as [ReturnType<typeof legOf>, ReturnType<typeof legOf>]

  /** Which way he aims, and at right angles to it. */
  const way = (): Spot => { const turn = aims * Math.PI / 180; return [Math.cos(turn), Math.sin(turn), 0] }
  const over = (): Spot => { const [x, y] = way(); return [-y, x, 0] }
  const ASIDE = unit([0.62, -0.1, 0.78])
  let fork: Spot = [0.55, 0.12, -0.06], pouch: Spot = [0.4, 0.23, 0], stick: Spot = [0, 1, 0]
  let horn: Spot = [0.2, 0.25, 0], points: Spot = [1, 0, 0]

  const shoulder = (side: 'right' | 'left') => inFrame(body.chest, [side === 'right' ? 0.162 : -0.162, -0.012, 0.12])
  /** The arm that holds something out before him, and the one that is closer to the viewer. */
  function arms(): { left: Reach; right: Reach } {
    const on = way(), high = over(), out = shoulder('left')
    if (act) {
      const from = (side: 'right' | 'left', { at, point, palm, elbow, curl = LOOSE }: Reaches) => reach(plus(shoulder(side), at), point, palm, elbow, curl)
      return { left: from('left', act.left ?? HANGS_LEFT), right: from('right', act.right ?? HANGS_RIGHT) }
    }
    const hip = reach(plus(body.chest.at, [0.2, -0.265, 0.06]), [-0.7, -0.35, 0.6], [-0.6, 0, -0.8], [1, 0.15, -0.2], FIST)
    if (doing === 'cheers') {
      const pumps = Math.sin(since * 7) * 0.03
      return {
        left: reach(plus(out, [0.2, 0.36 + pumps, 0.02]), [0.2, 1, 0.05], [0, 0.1, 1], [0.8, -0.6, -0.2], FIST),
        right: reach(plus(shoulder('right'), [-0.17, 0.37 - pumps, 0.05]), [-0.15, 1, 0.05], [0, 0.1, 1], [-0.8, -0.6, 0.2], SPREAD),
      }
    }
    if (doing === 'eases' && tool !== 'can') {
      // Whatever he holds hangs beside him, and the other hand is where it is comfortable.
      return {
        left: reach(plus(out, [0.13, -0.4, 0.05]), [0.42, -1, 0.1], [-0.5, 0, 0.9], [0.5, -0.7, -0.5], FIST),
        right: reach(plus(shoulder('right'), [-0.1, -0.41, 0.09]), [-0.02, -1, 0.1], [1, 0, 0.2], [-0.6, -0.6, 0.4], LOOSE),
      }
    }
    if (tool === 'slingshot') {
      // The band goes past under his chin, whichever way he aims.
      const chin = plus(body.chest.at, [0.1, 0.172, 0])
      const top = plus(plus(chin, on, (near() ? 0.36 : 0.47) - kick * 0.02), high, kick * 0.03), at = plus(top, high, -0.112)
      const lets = gone >= 0 && gone < FOLLOWS ? eased(gone / 0.1) : 0
      const wrist = between(plus(plus(top, on, -WHOLE - 0.115), [0, 0, 0.15]), plus(body.chest.at, [-0.215, 0.235, 0.12]), lets)
      const pulls = plus(plus(top, on, -Math.max(0.06, band) - 0.115), [0, -0.004, 0.13])
      const pull = gone >= 0 && gone < FOLLOWS
        ? reach(wrist, plus(times(on, 1 - lets * 0.8), [0, lets, 0]), [0.3, -0.3, -0.9], [-1, -0.5, 0.4], SPREAD)
        : reach(pulls, on, [0.1, -0.35, -1], [-0.9, -0.42, 0.5], PINCH)
      return { left: reach(plus(at, on, -0.1), on, [0.1, 0.05, 1], [0.1, -1, -0.35], FIST), right: pull }
    }
    if (tool === 'megaphone') {
      const grip = plus(plus(horn, points, 0.1), [0, -0.055, 0.02])
      return { left: hip, right: reach(plus(grip, [-0.065, -0.085, 0.055]), [0.55, 0.8, -0.15], [0.35, -0.1, -1], [-0.35, -1, 0.5], FIST) }
    }
    const carries = plus(out, [(near() ? 0.2 : 0.26) + tilt * 0.05, -0.06 + tilt * 0.24, 0.1])
    return { left: reach(plus(carries, [-0.095, 0.035, 0]), [1, -0.35, 0.05], [0, -1, 0.3], [0.1, -1, -0.4], FIST), right: hip }
  }
  let is = arms()
  /** How far his can is tipped, in degrees. */
  const pours = () => act ? act.can ?? 0 : tilt * 46 - 4

  function settle(dt: number, quick: number): void {
    const want = arms(), t = still ? 1 : 1 - Math.exp(-dt * quick)
    is = { left: mixed(is.left, want.left, t), right: mixed(is.right, want.right, t) }
    const arm = (side: 'right' | 'left') => armOf(
      side, body.chest,
      { at: spot(is[side], 0), point: unit(spot(is[side], 3)), palm: unit(spot(is[side], 6)), curl: is[side].slice(12) as unknown as Hold['curl'] },
      unit(spot(is[side], 9))
    )
    const [x, y] = body.chest.at, hips = turnedTo([x * 0.55 - 0.008, -0.295 + y * 0.7, 0], 26, 0, 0)
    body = { ...body, left: arm('left'), right: arm('right'), hips }
    legs = [1, -1].map((side, nth) => legOf(inFrame(hips, [side * 0.058, 0, -0.02]), FEET[nth], [1, 0.1, nth ? -0.1 : 0.5], TOES[nth])) as typeof legs
  }

  function step(dt: number): void {
    clock += dt; since += dt
    aims += (goal() - aims) * (still ? 1 : 1 - Math.exp(-dt * (12 + eager * 22)))
    eager *= Math.exp(-dt * 3)
    tilt += (gardener.tip - tilt) * (still ? 1 : 1 - Math.exp(-dt * 9))
    gone += dt
    // The band: all the way back, forward past the fork, and trembling there until his hand comes for it.
    if (gone < 0) band += (WHOLE - band) * Math.min(1, dt * 60)
    else if (gone < FOLLOWS) {
      const parts = 6
      for (let nth = 0; nth < parts; nth += 1) { snap += (-band * 5200 - snap * 26) * dt / parts; band += snap * dt / parts }
    } else {
      snap = 0
      const back = gone < FOLLOWS + FETCHES * 0.4 ? 0.02 : HALF + Math.sin(clock * 2.3) * 0.006
      band += (back - band) * Math.min(1, dt * 14)
    }
    kicked += (-kick * 420 - kicked * 24) * dt; kick += kicked * dt; joy *= Math.exp(-dt * 1.1)
    if (still) { mover.freeze(); kick = kicked = 0; band = HALF } else mover.step(dt)
    body = act?.thrown ? thrown(mover.body, act.thrown) : mover.body
    settle(dt, act?.quick ?? (tool === 'slingshot' && gone < 0.5 ? 46 : 15))
    points = unit(plus(plus(way(), [0, 0, 0.22]), body.head.ahead, 0.15))
    horn = plus(
      inFrame(
        { at: body.head.at, right: times(body.head.right, HALF_HEAD), ahead: times(body.head.ahead, HALF_HEAD), up: times(body.head.up, HALF_HEAD) },
        [0, 1.05, -1.02]
      ),
      points, 0.012
    )
    const fist = plus(spot(is.left, 0), way(), 0.1)
    fork = doing === 'eases' ? plus(spot(is.left, 0), unit(spot(is.left, 3)), 0.1) : fist
    stick = unit(between(stick, doing === 'eases' ? [0.72, 0.68, 0.1] : over(), still ? 1 : Math.min(1, dt * 14)))
    pouch = gone >= 0 && gone < FOLLOWS + FETCHES * 0.4 ? plus(plus(fist, over(), 0.112), way(), -band)
      : plus(spot(is.right, 0), unit(spot(is.right, 3)), 0.125)
  }

  const gardener: Gardener = {
    tip: 0,
    does(next) { if (next !== doing) { doing = next; since = 0 } },
    acts(next) { act = next },
    hold(next) { tool = next },
    aim(at, hard) { wish = at ? minus(at, [0.1, 0.13, 0]) : [1, 0.02, 0]; if (hard) eager = 1 },
    joys(much) { joy = Math.max(joy, much); if (much > 0.8) mover.start() },
    speak(on) { speaking = on; mover.speak(on && tool !== 'megaphone') },
    shoot() { gone = still ? 9 : -DRAWS; snap = 0; kicked = still ? 0 : 7; eager = 1 },
    step,
    get calm() {
      return !act && !speaking && doing !== 'cheers' && gone > FOLLOWS + FETCHES + 0.2 && eager < 0.1 && since > 0.4 && Math.abs(gardener.tip - tilt) < 0.02
    },
    lay(to, view) {
      const { face: own } = mover, wide = speaking && tool === 'megaphone' ? 0.12 + Math.min(1, loud()) * 1.15 : own.open
      const face: Face = act ? { ...own, open: act.open ?? own.open, lid: Math.max(act.lid ?? 0, own.lid) }
        : {
          ...own, open: wide, lid: tool === 'slingshot' && gone < 0.1 && gone > -DRAWS ? Math.max(own.lid, 0.3) : own.lid,
          stars: [own.stars[0] * (gone >= 0 && gone < 0.18 ? 1.35 : 1), own.stars[1], own.stars[2]],
        }
      const last = drawBody(to, body, view, face)
      layLegs(to, view, body.hips, legs, 180)
      if (act) { if (act.can !== undefined) layCan(to, view, plus(spot(is.left, 0), [0.1, -0.03, 0]), pours(), 200); return last }
      if (tool === 'slingshot') layFork(to, view, fork, stick, ASIDE, 200)
      else if (tool === 'megaphone') {
        if (doing === 'eases') layHorn(to, view, plus(fork, [-0.05, 0.05, 0]), [0.62, -0.78, 0.1], 200)
        else if (doing === 'cheers') layHorn(to, view, plus(spot(is.left, 0), [0.01, 0.05, 0.03]), [0.42, 0.9, 0.12], 200)
        else layHorn(to, view, horn, points, 200)
      }
      else layCan(to, view, plus(spot(is.left, 0), [0.1, -0.03, 0]), pours(), 200)
      return last
    },
    strung(view) {
      if (act || tool !== 'slingshot' || doing === 'cheers') return () => {}
      const rests = doing === 'eases', [px, py] = seen(view, rests ? plus(plus(fork, stick, 0.03), [0.03, -0.04, 0]) : pouch)
      const ends = prongs(fork, stick, ASIDE).map(end => seen(view, plus(end, stick, -0.016)))
      // A band that nobody holds trembles, and the drop is in it as long as it is held.
      const shakes = gone >= 0 && gone < FOLLOWS ? Math.sin(gone * 130) * 3 * (1 - gone / FOLLOWS) : 0
      const loaded = !rests && (gone < 0 || gone > FOLLOWS + FETCHES * 0.55)
      return (paper, { light, dark }, dew) => {
        ends.forEach(([x, y], nth) => {
          const steps = Math.max(1, Math.ceil(Math.max(Math.abs(px - x), Math.abs(py - y))))
          paper.fillStyle = nth ? light : dark
          for (let part = 0; part <= steps; part += 1) {
            const t = part / steps
            paper.fillRect(Math.round(x + (px - x) * t), Math.round(y + (py - y) * t + Math.sin(t * Math.PI) * shakes), 1, nth ? 2 : 1)
          }
        })
        if (loaded) paper.drawImage(dew, Math.round(px - dew.width / 2), Math.round(py - dew.height / 2))
      }
    },
    get from() {
      return {
        fork: plus(fork, over(), 0.112), horn: plus(horn, points, 0.28), points,
        spout: spoutOf(plus(spot(is.left, 0), [0.1, -0.03, 0]), pours()), head: body.head.at,
      }
    },
  }
  step(0)
  return gardener
}
