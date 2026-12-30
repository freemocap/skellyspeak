import { countsFor } from '../../../platform/diagnostics/resources'
import { BAG, PEAR_BAG, RING_STUFFS, bagSkin, beamOf, boardOf, burst, layBag, layPear, type Dent } from '../art/boxing'
import { bytesIn, css, letGo, sheetOf, toCanvas } from '../art/canvas'
import { shadeOf } from '../art/garden'
import { dumbbells, gymRoom, type Framed } from '../art/gym'
import { RAMPS } from '../art/palette'
import type { Sprite } from '../art/pixels'
import { SHINING, seen, type View } from '../art/skeleton'
import { Relief, across, cross, minus, plus, spun, times, unit, type Frame, type Spot } from '../art/solid'
import { FLOOR, HITS_FROM, TAPS, TARGETS, createBoxer, handOf, type Punch, type Target } from './boxer'
import { carried, standsIn, type Needs } from './frame'

/** The corner of the gym where one boxes: Skelly with his gloves on, and before him the heavy bag on its chain or the small one
 * under its board. It is drawn in whole pixels, as large as they can be while both of them fit. What the learner says comes to it
 * as punches, one after the other, each as hard as it was right. */

export type { Punch } from './boxer'
export type Ending = 'none' | 'bronze' | 'silver' | 'gold' | 'record'

export interface RingStage {
  /** He listens to whoever calls out. */
  listen: (on: boolean) => void
  /** He says it with the learner: his guard is up, he hops from foot to foot, and his jaw goes with `loud`. */
  speak: (on: boolean) => void
  /** Throws one at the bag, from 0, which goes past it, to 1, which is as hard as he can. It is done when it has landed or
   * missed. Whatever is thrown meanwhile comes right after it, as in a combination. */
  punch: (which: Punch, power: number) => Promise<void>
  /** Hits the small bag once, with one fist after the other. */
  tap: (power: number) => void
  /** How it ended. */
  cheer: (how: Ending) => void
  /** Where the bag is on the page now, for what flies from there. */
  bag: () => { x: number; y: number }
  setActive: (active: boolean) => void
  resize: () => void
  dispose: () => void
}
/** The same for whoever goes through it by hand, picture by picture. */
export interface Ring extends RingStage { step: (seconds: number) => void }

/** So many pixels of its own have to fit at least: on a computer, and on a phone, where it is not as high. */
const LEAST = { wide: { width: 236, height: 146 }, narrow: { width: 172, height: 112 } }
const NARROW = 700
/** What there is of him and the bag from side to side, in meters from the middle of his chest. */
const SPAN = { bag: { from: -0.32, to: 1.1 }, speed_bag: { from: -0.34, to: 0.72 } }
/** How he stands in the picture there. What he raises when he has won is in it. */
export const needsAt = (kind: keyof typeof SPAN): Needs => ({ tall: 1.057, wide: 0.97 / (SPAN[kind].to - SPAN[kind].from), near: 0.95, over: [[0, 0.5]], floor: FLOOR })
/** Where the bag hangs when nobody hits it: its middle, and the joint of the small one. */
const HANGS: Spot = [0.86, 0.085, 0]
const JOINT: Spot = [0.43, 0.425, 0.01]
const BEAM: Spot = [HANGS[0], HANGS[1] + BAG.long / 2 + BAG.straps + BAG.chain, 0]

/** How fast the heavy bag swings back, how soon that dies away, and the same for the bag that rocks on its chain. */
const SWING = { back: 4.3, calms: 0.62, kick: 1.05 }
const ROCK = { back: 10.5, calms: 3.4, kick: 2.5 }
const TWIST = { back: 3.1, calms: 0.9, kick: 5.4 }
const HOP = { back: 13, calms: 5, kick: 0.42 }
/** The small one: how fast it swings, and what is left of that each time it hits the board. */
const RATTLE = { back: 15, calms: 1.5, kick: 62, most: 1.42, left: 0.8 }
const DENT = { deep: 0.05, stays: 0.05, comes: 0.075 }

/** For so long nothing moves when a fist lands as hard as it can, and so long there is a flash. */
const [HOLD, FLASH] = [0.05, 0.085]
/** Dust falls at once, and paper takes its time. */
const SPECKS = { dust: { fall: 150, last: 0.75 }, paper: { fall: 34, last: 1.9 } }
const ENDS: Record<Ending, { rest: 'lost' | 'content' | 'proud' | 'wins'; specks: number }> = { none: { rest: 'lost', specks: 0 }, bronze: { rest: 'content', specks: 12 }, silver: { rest: 'proud', specks: 22 }, gold: { rest: 'wins', specks: 40 }, record: { rest: 'wins', specks: 70 } }

interface Speck { x: number; y: number; dx: number; dy: number; age: number; tone: string; of: keyof typeof SPECKS }
interface Spring { at: number; speed: number }
const pulled = (spring: Spring, back: number, calms: number, dt: number) => { spring.speed += (-spring.at * back * back - spring.speed * calms) * dt; spring.at += spring.speed * dt }
const RAD = Math.PI / 180

export function createRingStage(canvas: HTMLCanvasElement, kind: 'bag' | 'speed_bag', people: readonly Framed[], how: { still: boolean; loud: () => number }): RingStage {
  return createRing(canvas, kind, people, how)
}

/** `byHand` leaves it to whoever has it to go on with `step`. */
export function createRing(canvas: HTMLCanvasElement, kind: 'bag' | 'speed_bag', people: readonly Framed[], { still, loud, byHand = false }: { still: boolean; loud: () => number; byHand?: boolean }): Ring {
  const paper = canvas.getContext('2d')
  let room: HTMLCanvasElement | null = null
  /** What the bag hangs from, and what stands beside it. */
  let [holds, stands]: (Sprite | null)[] = [null, null]
  let relief: Relief | null = null
  let sheet: { canvas: HTMLCanvasElement; paint: CanvasRenderingContext2D; image: ImageData; data: Uint32Array } | null = null
  let size = { width: 0, height: 0, unit: 1 }
  let shades: Record<number, Sprite> = {}
  let [active, frame, last] = [true, 0, 0]
  /** What is left of the moment in which nothing moves, of the flash, and of the shaking. */
  let [held, shakes, clock] = [0, 0, 0]
  let flash: { at: Spot; age: number; size: number } | null = null
  let specks: Speck[] = []
  /** Where the fist that flies has been, the newest first. */
  let trail: { x: number; y: number }[] = []
  let trailFades = 0
  const release = countsFor('gym', () => bytesIn(canvas, room, sheet?.canvas))

  // --- What hangs there ---

  const [along, toward, rocks, leans, twist, hop, small] = Array.from({ length: 7 }, (): Spring => ({ at: 0, speed: 0 }))
  let dents: (Dent & { age: number; most: number })[] = []
  let skin = bagSkin([])
  let dented = false
  /** The small bag, in the last few moments: it is too quick for the eye. */
  let blurs: number[] = []
  let jolts = 0
  /** Fists that are on their way to it. */
  let soon: { left: number; power: number; done: () => void }[] = []

  function hanging(): Frame {
    const way = unit([Math.sin(along.at), -Math.cos(along.at), Math.sin(toward.at)]), meets = plus(BEAM, way, BAG.chain - hop.at)
    const down = unit([Math.sin(along.at * 0.5 + rocks.at), -1, Math.sin(toward.at * 0.5 + leans.at)]), up = times(down, -1)
    // The star on it looks at whoever watches, and a little at him.
    const right = spun(unit(across([-0.93, 0, -0.36], up)), up, twist.at)
    return { at: plus(meets, down, BAG.straps + BAG.long / 2), up, right, ahead: cross(up, right) }
  }
  /** Where the bag can be hit now, and which way it gives. */
  function surface({ up, around }: Target): { at: Spot; into: Spot } {
    const side = around * RAD, into: Spot = [Math.cos(side), 0, -Math.sin(side)]
    if (kind === 'speed_bag') return { at: plus(plus(JOINT, [0, up - JOINT[1], 0]), into, -PEAR_BAG.thick * 0.95), into }
    const bag = hanging(), axis = plus(bag.at, bag.up, (up - bag.at[1]) / Math.max(0.5, bag.up[1]))
    return { at: plus(axis, into, -BAG.thick), into }
  }

  function lands(which: Punch, power: number, at: Spot): void {
    if (power < HITS_FROM) return
    const { up, around } = TARGETS[which], { into } = surface({ up, around }), bag = hanging(), off = minus(at, bag.at)
    const high = (up - HANGS[1]) / (BAG.long / 2), hard = 0.25 + 0.75 * power
    along.speed += SWING.kick * hard * into[0]; toward.speed += SWING.kick * hard * into[2]
    rocks.speed -= ROCK.kick * hard * high * into[0]; leans.speed -= ROCK.kick * hard * high * into[2]
    twist.speed += TWIST.kick * hard * Math.sin(around * RAD)
    if (which > 4) hop.speed += HOP.kick * hard
    const local: Spot = [off[0] * bag.right[0] + off[1] * bag.right[1] + off[2] * bag.right[2], off[0] * bag.ahead[0] + off[1] * bag.ahead[1] + off[2] * bag.ahead[2], off[0] * bag.up[0] + off[1] * bag.up[1] + off[2] * bag.up[2]]
    dents.push({ turn: Math.atan2(local[0], local[1]), up: local[2], deep: 0, most: DENT.deep * (0.2 + 0.8 * power), age: 0 })
    if (still) return
    held = HOLD * power * power
    if (power > 0.3) flash = { at, age: 0, size: 0.05 + power * 0.07 }
    if (power > 0.85) shakes = 1
    const [x, y] = seen(view(), at)
    puff(x, y, Math.round(2 + power * 9), power > 0.6 ? [css(RAMPS.cream[5]), css(RAMPS.cream[3])] : [css(RAMPS.cream[3])], 40 + power * 70)
  }

  function rattle(power: number): void {
    if (power < HITS_FROM) return
    small.speed = RATTLE.kick * (0.45 + 0.55 * power)
    jolts = Math.max(jolts, power)
    const [x, y] = seen(view(), JOINT)
    if (power > 0.6) puff(x, y, 2, [css(RAMPS.wood[5])], 30)
  }
  const tap = (power: number, side?: 'left' | 'right') => new Promise<void>(done => { boxer.taps(power, side); soon.push({ left: TAPS, power, done }) })
  function arrive(dt: number): void {
    for (const one of soon) if ((one.left -= dt) <= 0) { rattle(one.power); one.done() }
    soon = soon.filter(({ left }) => left > 0)
  }

  /** Its own small steps: it hits the board and comes back many times a second. */
  function swings(dt: number): void {
    blurs = []
    const parts = Math.max(1, Math.ceil(dt * 480))
    for (let nth = 0; nth < parts; nth += 1) {
      pulled(small, RATTLE.back, RATTLE.calms, dt / parts)
      if (Math.abs(small.at) > RATTLE.most && Math.sign(small.at) === Math.sign(small.speed)) {
        small.at = Math.sign(small.at) * RATTLE.most; small.speed *= -RATTLE.left
        if (Math.abs(small.speed) > 14) jolts = Math.max(jolts, Math.min(1, Math.abs(small.speed) / 50))
      }
      if (nth % 2 === 0) blurs.push(small.at)
    }
  }

  function moves(dt: number): void {
    if (still) {
      for (const dent of dents) { dent.age += dt; dent.deep = dent.age < 0.2 ? dent.most : 0 }
    } else {
      pulled(along, SWING.back, SWING.calms, dt); pulled(toward, SWING.back, SWING.calms, dt)
      pulled(rocks, ROCK.back, ROCK.calms, dt); pulled(leans, ROCK.back, ROCK.calms, dt)
      pulled(twist, TWIST.back, TWIST.calms, dt); pulled(hop, HOP.back, HOP.calms, dt)
      for (const dent of dents) {
        dent.age += dt
        // It gives at once, and comes back a little too far.
        const after = dent.age - DENT.stays
        dent.deep = dent.most * (after < 0 ? 1 : Math.exp(-after / DENT.comes) * Math.cos(after * 26))
      }
    }
    dents = dents.filter(({ age }) => age < 0.45)
    if (dents.length > 0 || dented) { skin = bagSkin(dents); dented = dents.length > 0 }
    if (kind === 'speed_bag' && !still) swings(dt)
  }

  const boxer = createBoxer({ still, near: kind === 'speed_bag', surface, lands, loud })

  // --- The picture ---

  /** Both of them stand in the middle. */
  const view = (): View => {
    const { from, to } = SPAN[kind], { scale, y } = standsIn(size, needsAt(kind))
    return { x: Math.round(size.width / 2 - (from + to) / 2 * scale), y, scale }
  }
  /** What something keeps from the light, on the floor under it. */
  function shade(at: View, x: number, wide: number): void {
    const floor = Math.round(at.y + FLOOR * at.scale), dark = toCanvas(shades[wide] ??= shadeOf(Math.max(8, Math.round(wide * at.scale)), 9))
    if (floor < size.height + 4) paper?.drawImage(dark, Math.round(at.x + x * at.scale - dark.width / 2), floor - 5)
  }
  function puff(x: number, y: number, many: number, tones: readonly string[], far: number): void {
    if (still) return
    for (let nth = 0; nth < many; nth += 1) specks.push({ x, y, dx: (Math.random() - 0.72) * far * 1.6, dy: (Math.random() - 0.8) * far, age: Math.random() * 0.2, tone: tones[nth % tones.length], of: 'dust' })
  }

  function resize(): void {
    const ratio = window.devicePixelRatio || 1, [wide, high] = [canvas.clientWidth * ratio, canvas.clientHeight * ratio]
    if (wide < 2 || high < 2) return
    const least = canvas.clientWidth < NARROW ? LEAST.narrow : LEAST.wide
    const scale = Math.max(1, Math.floor(Math.min(wide / least.width, high / least.height)))
    const [width, height] = [Math.ceil(wide / scale), Math.ceil(high / scale)]
    if (width === size.width && height === size.height) return
    const before = view()
    size = { width, height, unit: scale / ratio }
    trail = carried(trail, before, view()); specks = carried(specks, before, view())
    canvas.width = width; canvas.height = height
    letGo(room, sheet?.canvas); sheet = null; relief = null; shades = {}
    room = paper && sheetOf(gymRoom(width, height, people))
    holds = kind === 'bag' ? beamOf(Math.round(0.5 * view().scale)) : boardOf(view().scale)
    stands = width > 400 ? dumbbells() : null
    draw()
  }

  function draw(): void {
    if (!paper || !room || !holds) return
    const { width, height } = size, at = view()
    if (!relief || !sheet) {
      const art = document.createElement('canvas')
      art.width = width; art.height = height
      const paint = art.getContext('2d')!, image = new ImageData(width, height)
      relief = new Relief(width, height)
      sheet = { canvas: art, paint, image, data: new Uint32Array(image.data.buffer) }
    }
    const box = (x: number, y: number, w: number, h: number, tone: number) => { paper.fillStyle = css(tone); paper.fillRect(x, y, w, h) }
    /** Two iron arms hold whatever the bag hangs from, however high the room is. */
    const arms = (left: number, low: number) => {
      for (const share of [0.26, 0.68]) { const from = left + Math.round(holds!.width * share); box(from, 0, 6, low, RAMPS.black[0]); box(from + 1, 0, 4, low, RAMPS.grey[2]); box(from + 1, 0, 1, low, RAMPS.grey[4]) }
    }
    paper.imageSmoothingEnabled = false
    // Everything gives way for a moment when somebody hits that hard.
    const [dx, dy] = shakes > 0.05 ? [Math.round(Math.sin(clock * 90) * shakes * 2.4), Math.round(Math.cos(clock * 71) * shakes * 1.6)] : [0, 0]
    paper.setTransform(1, 0, 0, 1, 0, 0)
    paper.drawImage(room, 0, 0)
    paper.setTransform(1, 0, 0, 1, dx, dy)
    if (dx || dy) paper.drawImage(room, 0, 0)
    if (stands) paper.drawImage(toCanvas(stands), 8, Math.round(height * 0.8) - 44)

    shade(at, 0, 0.5); shade(at, kind === 'bag' ? HANGS[0] : JOINT[0], kind === 'bag' ? 0.28 : 0.14)
    relief.clear()
    if (kind === 'bag') {
      const [x, y] = seen(at, BEAM), [left, top] = [Math.round(x - holds.width / 2), Math.max(0, Math.round(y) - 5)]
      arms(left, top)
      paper.drawImage(toCanvas(holds), left, top)
      layBag(relief, at, hanging(), skin, BEAM, 220)
    } else {
      const [x, y] = seen(at, JOINT), up = still ? 0 : Math.round(Math.sin(clock * 130) * jolts * 1.4)
      const [left, top] = [Math.round(x - holds.width / 2), Math.round(y) - holds.height + 1]
      arms(left, top + 2)
      paper.drawImage(toCanvas(holds), left, top + up)
      layPear(relief, at, JOINT, still ? 0 : small.at, 220)
      if (blurs.length > 1 && Math.abs(small.speed) > 16) blur(at)
    }
    const trunk = boxer.lay(relief, at)
    if (trail.length > 1) streaks()
    relief.ink(sheet.data, RING_STUFFS, SHINING, { bold: 3, trunk })
    sheet.paint.putImageData(sheet.image, 0, 0)
    paper.drawImage(sheet.canvas, 0, 0)

    if (flash) { const [x, y] = seen(at, flash.at); burst(paper, Math.round(x), Math.round(y), flash.size * at.scale, flash.age / FLASH) }
    for (const { x, y, tone, of, age } of specks) if (age > 0) { paper.fillStyle = tone; paper.fillRect(Math.round(x), Math.round(y), of === 'paper' && Math.sin(age * 14 + x) > 0.4 ? 1 : 2, 2) }
    paper.setTransform(1, 0, 0, 1, 0, 0)
  }

  /** The way a fist has come, as light lines that get thinner. */
  function streaks(): void {
    if (!paper) return
    const thick = Math.max(2, 0.05 * view().scale)
    for (let nth = 1; nth < trail.length; nth += 1) {
      const [a, b] = [trail[nth - 1], trail[nth]], share = 1 - nth / trail.length, steps = Math.max(1, Math.ceil(Math.hypot(a.x - b.x, a.y - b.y)))
      paper.fillStyle = css(share > 0.5 ? RAMPS.white[RAMPS.white.length - 1] : RAMPS.pink[5])
      paper.globalAlpha = Math.min(1, trailFades) * (0.25 + share * 0.6)
      for (let part = 0; part < steps; part += 1) {
        const [x, y, r] = [a.x + (b.x - a.x) * part / steps, a.y + (b.y - a.y) * part / steps, thick * share]
        paper.fillRect(Math.round(x - r / 2), Math.round(y - r / 2), Math.max(1, Math.round(r)), Math.max(1, Math.round(r)))
      }
    }
    paper.globalAlpha = 1
  }
  /** Where the small bag has been since the last picture. */
  function blur(at: View): void {
    if (!paper) return
    const [x, y] = seen(at, JOINT)
    paper.fillStyle = css(RAMPS.clay[4]); paper.globalAlpha = 0.34
    for (const lean of blurs) for (let far = 0.07; far < PEAR_BAG.long; far += 0.018) {
      const r = Math.max(1, (far < 0.12 ? 0.045 : 0.058) * at.scale)
      paper.fillRect(Math.round(x + Math.sin(lean) * far * at.scale - r), Math.round(y + Math.cos(lean) * far * at.scale - r * 0.6), Math.round(r * 2), Math.round(r * 1.2))
    }
    paper.globalAlpha = 1
  }

  function step(dt: number): void {
    clock += dt
    if (flash && (flash.age += dt) >= FLASH) flash = null
    shakes *= Math.exp(-dt * 13); jolts *= Math.exp(-dt * 11)
    // The moment in which a fist lands lasts a little longer than it does.
    const goes = held > 0 ? dt * 0.12 : dt
    held = Math.max(0, held - dt)
    boxer.step(goes); arrive(goes); moves(goes)
    follow(goes)
    specks = specks.filter(speck => (speck.age += dt) < SPECKS[speck.of].last)
    for (const speck of specks) if (speck.age > 0) { speck.x += (speck.dx + (speck.of === 'paper' ? Math.sin(speck.age * 9 + speck.dx) * 26 : 0)) * dt; speck.y += speck.dy * dt; speck.dy += SPECKS[speck.of].fall * dt }
    draw()
  }
  function follow(dt: number): void {
    if (still || !paper) return
    const { flies } = boxer
    if (!flies || flies.share >= 1) { trailFades -= dt * 11; if (trailFades <= 0) trail = []; return }
    if (trailFades < 1.3) trail = []
    trailFades = 1.4
    const [x, y] = seen(view(), plus(boxer.at[flies.side], [-0.05, 0, 0]))
    trail = [{ x, y }, ...trail].slice(0, 9)
  }

  function tick(now: number): void {
    frame = requestAnimationFrame(tick)
    const dt = Math.min(0.05, (now - last) / 1000)
    last = now
    step(dt)
  }
  const run = () => {
    cancelAnimationFrame(frame)
    if (!active || !paper || byHand) return
    last = performance.now()
    frame = requestAnimationFrame(tick)
  }

  /** Nobody waits for a fist that is not to be seen. */
  const letWait = () => { boxer.release(); for (const { done } of soon.splice(0)) done() }

  resize()
  run()
  return {
    listen(on) { boxer.rest(on ? 'listens' : 'guards') },
    speak(on) { boxer.rest(on ? 'speaks' : 'guards') },
    punch(which, power) { return !paper || !active ? Promise.resolve() : kind === 'bag' ? boxer.throw(which, power) : tap(power, handOf(which)) },
    tap(power) { if (paper && active) void tap(power) },
    cheer(ending) {
      const { rest, specks: many } = ENDS[ending]
      boxer.rest(rest)
      const { x, scale } = view()
      for (let nth = 0; nth < many && !still; nth += 1) specks.push({ x: x + (Math.random() - 0.42) * scale * 1.7, y: -4 - Math.random() * 10, dx: (Math.random() - 0.5) * 30, dy: 18 + Math.random() * 44, age: -Math.random() * 0.9, tone: css([RAMPS.gold[4], RAMPS.gold[3], RAMPS.red[4], RAMPS.teal[4], RAMPS.cream[5]][nth % 5]), of: 'paper' })
    },
    bag() {
      const box = canvas.getBoundingClientRect(), [x, y] = seen(view(), kind === 'bag' ? plus(hanging().at, [0, 0.1, 0]) : plus(JOINT, [0, -0.12, 0]))
      return { x: box.left + x * size.unit, y: box.top + y * size.unit }
    },
    setActive(on) { if (active !== on) { active = on; if (!on) letWait(); run() } },
    resize,
    dispose() { active = false; cancelAnimationFrame(frame); letWait(); release(); letGo(room, sheet?.canvas, canvas) },
    step,
  }
}
