import { bodyOf, type Stance } from '../beginning/acting'
import { PLATES } from '../art/gym'
import { RAMPS, type Ramp } from '../art/palette'
import { STUFFS, SHINING, drawBody, seen, type Face, type View } from '../art/skeleton'
import { Relief, between, inFrame, minus, plus, times, unit, type Spot, type Stuff } from '../art/solid'
import { BONES, CLOTHES, layLegs, planted, type Leg } from '../art/tools'

/** The great Skelly at work, with the joints that he has in the opening. Whatever moves those moves him, so a recording of
 * somebody who really lifts could do it as well. */

/** Fingers around a bar, the thumb first. */
const GRIP = [0.8, 0.95, 0.95, 0.95, 0.95] as const
const metal = (tones: Ramp): Stuff => ({ tones: tones.slice(1, 6), line: tones[0] })
const [BAR, IRON, PAINT] = [STUFFS.length, STUFFS.length + 1, STUFFS.length + 2]
const ALL = [...STUFFS, metal(RAMPS.silver), metal(RAMPS.grey), ...PLATES.map(metal), ...CLOTHES]
/** Where the bar is when he holds it at his collarbones, and with straight arms, in meters from the middle of his chest. */
const [LOW, HIGH] = [0.045, 0.56]
/** Half the way between his hands, and how thick all the plates of one side may be together, in meters. */
const [HALF_GRIP, ROOM] = [0.2, 0.215]
const [NODES, LINK] = [15, 0.03]
/** How far under the middle of his chest the floor is, in meters. */
export const FLOOR = 0.8
/** Where his ankles are, which way his boots point, and which way his knees go, the right one first. */
const FEET: readonly [Spot, Spot] = [[-0.165, BONES.ankle - FLOOR, 0.05], [0.165, BONES.ankle - FLOOR, -0.02]]
const TOES: readonly [Spot, Spot] = [[-0.42, 0, 0.9], [0.86, 0, 0.5]]
const KNEES: readonly [Spot, Spot] = [[-0.62, 0.05, 1], [1, 0.05, 0.62]]
/** How far he goes down on his knees, in meters: with nothing on the bar, under a weight, and once he has all of it over his head. */
const BENDS = { light: 0.01, heavy: 0.034, straight: -0.016 }
/** How quick his legs are, and how soon they are calm again. */
const LEGS = { quick: 13, calms: 12 }

/** A plate is of iron until its word has come across. */
export type Plate = 'iron' | number

export interface Lifter {
  /** How high he is to hold the bar, from his shoulders, 0, to straight arms, 1. */
  height: number
  plates: readonly Plate[]
  /** How glad he is, from 0 to 1. */
  glad: number
  /** How hard it is for him, whatever the bar does: somebody is speaking, and he lifts with them. */
  effort: number
  /** He holds still, for whoever does not want to see things move. */
  still: boolean
  step: (seconds: number) => void
  draw: (paper: CanvasRenderingContext2D, width: number, height: number, view: View) => void
  /** Where his hands were in the last picture. */
  hands: () => readonly { x: number; y: number }[]
}

export function createLifter(): Lifter {
  let relief: Relief | null = null
  let sheet: { canvas: HTMLCanvasElement; paint: CanvasRenderingContext2D; image: ImageData; data: Uint32Array } | null = null
  let [clock, shown, speed, strain] = [0, 0, 0, 0]
  let last: { x: number; y: number }[] = []
  /** How far down he is on his knees, how fast that changes, and what he had to hold the last time that somebody looked. */
  let [bent, sinks, had, was] = [BENDS.light, 0, 0, 0]
  let tail: Spot[] = Array.from({ length: NODES }, (_, nth): Spot => [-nth * 0.034, 0.1 - nth * 0.01, -0.05])
  let before = tail

  /** The loose end of his scarf, in a draft that comes from the door. */
  function wave(dt: number): void {
    const now = tail
    tail = tail.map((at, nth): Spot => nth ? plus(plus(at, minus(at, before[nth]), 0.94), [-0.7, -0.35 + Math.sin(clock * 3 - nth * 0.7) * 0.5, 0], dt * dt * 2) : [-0.06, 0.12, -0.07])
    before = now
    for (let round = 0; round < 5; round += 1) for (let nth = 1; nth < NODES; nth += 1) {
      const apart = minus(tail[nth], tail[nth - 1])
      tail[nth] = minus(tail[nth], times(unit(apart), Math.hypot(...apart) - LINK))
    }
  }

  /** His legs take what his arms cannot: he goes down under every new weight and before he pushes, and stretches while the bar goes up. */
  function kneels(dt: number): void {
    const { plates: { length: many }, height, still } = lifter
    const high = Math.max(0, Math.min(1, shown)), low = (many > 0 ? BENDS.heavy : BENDS.light) + strain * 0.012
    const goal = low + (BENDS.straight - low) * high
    if (still) { bent = goal; sinks = 0 } else {
      if (many > had) sinks += Math.min(0.75, 0.35 + (many - had) * 0.07)
      if (height > was + 0.01) sinks += Math.min(0.5, 0.24 + (height - was) * 0.4)
      // What comes down has to be caught.
      if (height < was - 0.3) sinks -= 0.1; else if (speed < -0.4 && shown < 0.16 && height < 0.1) sinks += dt * 5
      sinks += ((goal - bent) * LEGS.quick ** 2 - sinks * LEGS.calms) * dt
      bent += sinks * dt
    }
    had = many; was = height
  }
  /** He stands where he stands, however far down the rest of him is. */
  const legsOf = (body: ReturnType<typeof bodyOf>): [Leg, Leg] => {
    const leg = (side: 1 | -1, nth: 0 | 1): Leg => {
      const shakes = lifter.still ? 0 : strain * Math.sin(clock * 37 + nth) * 0.1
      return planted(inFrame(body.hips, [side * 0.058, 0, -0.02]), plus(FEET[nth], [0, bent, 0]), plus(KNEES[nth], [shakes, 0, 0]), TOES[nth])
    }
    return [leg(1, 0), leg(-1, 1)]
  }

  const lifter: Lifter = {
    height: 0, plates: [], glad: 0.4, effort: 0, still: false,
    hands: () => last,
    step(dt) {
      if (lifter.still) { shown = lifter.height; speed = strain = 0; kneels(dt); return }
      clock += dt
      // Something heavy starts slowly and goes a little too far.
      speed += ((lifter.height - shown) * 70 - speed * 11) * dt
      shown += speed * dt
      const hard = Math.max(lifter.effort, Math.abs(lifter.height - shown) > 0.02 ? 1 : lifter.height > 0.05 ? 0.35 : 0)
      strain += (hard - strain) * Math.min(1, dt * 6)
      wave(dt); kneels(dt)
    },
    draw(paper, width, height, stands) {
      if (!relief || !sheet || relief.width !== width || relief.height !== height) {
        const canvas = document.createElement('canvas')
        canvas.width = width; canvas.height = height
        const paint = canvas.getContext('2d')!, image = new ImageData(width, height)
        relief = new Relief(width, height)
        sheet = { canvas, paint, image, data: new Uint32Array(image.data.buffer) }
      }
      relief.clear()
      // All that he holds goes down with him, so his pose stays as it is.
      const view: View = { ...stands, y: stands.y + bent * stands.scale }
      const shake = strain * Math.sin(clock * 47) * 0.0035, breath = lifter.still ? 0 : Math.sin(clock * 1.9) * 0.004
      const high = Math.max(-0.05, shown), y = LOW + high * (HIGH - LOW) + breath + shake, z = 0.17 - high * 0.11
      const stance: Stance = {
        chest: { turn: 21, bend: 1 - strain * 5, lean: shake * 160, at: [0, breath - strain * 0.008, 0] },
        head: { turn: 31, bend: 4 - high * 13, lean: -5 + shake * 200 }, glad: lifter.glad,
        right: { at: [-HALF_GRIP, y, z + 0.05], point: [0.12, 1, 0.1], palm: [0, -0.1, 1], curl: GRIP },
        left: { at: [HALF_GRIP, y, z - 0.05], point: [-0.12, 1, 0.1], palm: [0, -0.1, 1], curl: GRIP },
      }
      const body = bodyOf(stance, tail)
      const blinks = clock % 4.1 < 0.13 && !lifter.still ? 1 : 0
      const face: Face = {
        open: 0.2 + lifter.glad * 0.7 - strain * 0.25, lid: Math.max(blinks, strain * 0.35 * (1 - lifter.glad)), glad: lifter.glad,
        stars: [1 + lifter.glad * 0.2, 1 + Math.sin(clock * 3) * 0.3, 1 + Math.sin(clock * 2.3 + 1) * 0.3],
      }
      const trunk = drawBody(relief, body, view, face)
      last = [body.right, body.left].map(({ fingers }) => { const [x, y] = seen(view, fingers[2][0]); return { x, y } })
      layLegs(relief, view, body.hips, legsOf(body), 180, ALL.length - CLOTHES.length)
      load(relief, view, body)
      relief.ink(sheet.data, ALL, SHINING, { bold: 3, trunk })
      sheet.paint.putImageData(sheet.image, 0, 0)
      paper.drawImage(sheet.canvas, 0, 0)
    },
  }

  /** The bar in both his palms, whatever his arms can reach, with the same plates at either end. */
  function load(to: Relief, view: View, { right, left }: ReturnType<typeof bodyOf>): void {
    const rod = (from: Spot, end: Spot, wide: number, stuff: number, part: number) => {
      const r = Math.max(1, wide * view.scale)
      to.rod(seen(view, from), seen(view, end), r, r, stuff, part)
    }
    const palm = ({ wrist, fingers }: typeof right): Spot => plus(between(wrist, fingers[2][0], 0.92), [0, 0, 1], 0.026)
    const [a, b] = [palm(right), palm(left)], way = unit(minus(b, a))
    const thick = Math.min(0.036, ROOM / Math.max(1, lifter.plates.length)), end = 0.096 + lifter.plates.length * thick
    rod(plus(a, way, -end), plus(b, way, end), 0.0095, BAR, 200)
    for (const [hand, out, side] of [[a, -1, 0], [b, 1, 1]] as const) {
      rod(plus(hand, way, out * 0.056), plus(hand, way, out * 0.064), 0.021, IRON, 201 + side)
      lifter.plates.forEach((plate, nth) => {
        const at = plus(hand, way, out * (0.07 + (nth + 0.5) * thick)), tall = nth % 2 ? 0.088 : 0.102
        rod(plus(at, [0, 1, 0], -tall), plus(at, [0, 1, 0], tall), thick * 0.46, plate === 'iron' ? IRON : PAINT + plate % PLATES.length, 204 + nth * 2 + side)
      })
    }
  }
  return lifter
}
