// The big Skelly of the opening, at work: the same joints, holding a bar or fighting a bag. Whatever moves his joints moves
// him, so a recording of somebody who really lifts would do it as well.
import { bodyOf } from '../../../../../ui/src/features/world/beginning/acting'
import { STUFFS, SHINING, drawBody, seen, type Face, type View } from '../../../../../ui/src/features/world/art/skeleton'
import { Relief, between, inFrame, minus, plus, times, unit, type Spot, type Stuff } from '../../../../../ui/src/features/world/art/solid'
import { RAMPS } from '../../../../../ui/src/features/world/art/palette'
import { PLATES } from './art'
import { sheet } from './kit'

const GRIP = [0.8, 0.95, 0.95, 0.95, 0.95] as const, FIST = [0.9, 1, 1, 1, 1] as const
const metal = (tones: readonly number[]): Stuff => ({ tones: tones.slice(1, 6), line: tones[0] })
const FIRST = STUFFS.length
const ALL = [...STUFFS, metal(RAMPS.silver), metal(RAMPS.grey), ...PLATES.map(metal)]
const [BAR, IRON, PAINT] = [FIRST, FIRST + 1, FIRST + 2]

export interface Lifter {
  /** How high the bar is, from his shoulders to over his head. */ height: number; /** Which plates are there, and which of them have been lifted. */ plates: ('iron' | number)[]
  /** Something that surprised or pleased him. */ glad: number; strain: number
  mode: 'bar' | 'bag'; /** Throws a punch. */ punch: () => void
  step: (dt: number) => void
  draw: (paper: CanvasRenderingContext2D, w: number, h: number, view: View) => void
  /** Where his hands are, seen by the view of the last picture. */ hands: () => { x: number; y: number }[]
}

export function createLifter(): Lifter {
  let relief: Relief | null = null, page: ReturnType<typeof sheet> | null = null
  let clock = 0, shown = 0, speed = 0, thrown = 9, arm = 1, last: { x: number; y: number }[] = []
  const tail: Spot[] = Array.from({ length: 15 }, (_, n) => [-n * 0.034, 0.1 - n * 0.01, -0.05] as Spot)
  let was = tail.map(spot => spot)
  const lifter: Lifter = {
    height: 0, plates: [], glad: 0.4, strain: 0, mode: 'bar',
    punch() { thrown = 0; arm = -arm },
    hands: () => last,
    step(dt) {
      clock += dt; thrown += dt
      // Heavy things start slowly and overshoot a little.
      speed += ((lifter.height - shown) * 70 - speed * 11) * dt; shown += speed * dt
      lifter.strain += ((Math.abs(lifter.height - shown) > 0.02 ? 1 : lifter.height > 0.05 ? 0.35 : 0) - lifter.strain) * Math.min(1, dt * 6)
      const from: Spot = [-0.06, 0.12, -0.07], before = tail.map(spot => spot)
      for (let n = 0; n < tail.length; n += 1) tail[n] = n ? plus(plus(tail[n], minus(tail[n], was[n]), 0.94), [-0.7, -0.35 + Math.sin(clock * 3 - n * 0.7) * 0.5, 0], dt * dt * 2) : from
      was = before
      for (let round = 0; round < 5; round += 1) for (let n = 1; n < tail.length; n += 1) { const apart = minus(tail[n], tail[n - 1]), off = Math.hypot(...apart) - 0.03; tail[n] = minus(tail[n], times(unit(apart), off)) }
    },
    draw(paper, w, h, view) {
      if (!relief || relief.width !== w || relief.height !== h) { relief = new Relief(w, h); page = sheet(w, h) }
      relief.clear()
      const shake = lifter.strain * Math.sin(clock * 47) * 0.0035, breath = Math.sin(clock * 1.9) * 0.004, blink = clock % 4.1 < 0.13 ? 1 : 0
      let stance
      if (lifter.mode === 'bar') {
        const t = Math.max(-0.05, shown), y = 0.105 + t * 0.455 + breath + shake, z = 0.17 - t * 0.11, x = 0.2
        stance = {
          chest: { turn: 21, bend: 1 - lifter.strain * 5, lean: shake * 160, at: [0, breath - lifter.strain * 0.008, 0] as Spot },
          head: { turn: 31, bend: 4 - t * 13, lean: -5 + shake * 200 }, glad: lifter.glad,
          right: { at: [-x, y, z + 0.05] as Spot, point: [0.12, 1, 0.1] as Spot, palm: [0, -0.1, 1] as Spot, curl: GRIP },
          left: { at: [x, y, z - 0.05] as Spot, point: [-0.12, 1, 0.1] as Spot, palm: [0, -0.1, 1] as Spot, curl: GRIP },
        }
      } else {
        const go = thrown < 0.3 ? Math.sin(Math.min(1, thrown / 0.3) * Math.PI) : 0, sway = Math.sin(clock * 5) * 0.012, jab = (side: number) => arm === side ? go : 0
        stance = {
          chest: { turn: 52 + (arm > 0 ? go * 16 : -go * 14), bend: 4 + go * 5, lean: 2, at: [sway + go * 0.03, Math.abs(Math.sin(clock * 5)) * 0.012, 0] as Spot },
          head: { turn: 50, bend: 6 - go * 4, lean: 4 }, glad: 0.35 + lifter.glad * 0.4,
          right: { at: [0.12 + jab(1) * 0.32 + sway, 0.11 + jab(1) * 0.03, 0.2] as Spot, point: [0.8 + jab(1), 0.55 - jab(1) * 0.5, 0.05] as Spot, palm: [0.1, -0.7, -0.5] as Spot, curl: FIST },
          left: { at: [0.2 + jab(-1) * 0.27 + sway, 0.135 + jab(-1) * 0.01, -0.02] as Spot, point: [0.8 + jab(-1), 0.6 - jab(-1) * 0.5, 0] as Spot, palm: [0.1, -0.7, 0.4] as Spot, curl: FIST },
        }
      }
      const body = bodyOf(stance as never, tail)
      const face: Face = { open: lifter.mode === 'bar' ? 0.2 + lifter.glad * 0.7 - lifter.strain * 0.25 : 0.35 + lifter.glad * 0.4, lid: Math.max(blink, lifter.strain * 0.35 * (1 - lifter.glad)), glad: lifter.glad, stars: [1 + lifter.glad * 0.2, 1 + Math.sin(clock * 3) * 0.3, 1 + Math.sin(clock * 2.3 + 1) * 0.3] }
      const trunk = drawBody(relief, body, view, face)
      last = [body.right, body.left].map(({ fingers }) => { const [x, y] = seen(view, fingers[2][0]); return { x, y } })
      if (lifter.mode === 'bar') {
        const { scale } = view
        // The bar lies in both palms, whatever his arms can reach.
        const hold = ({ wrist, fingers }: typeof body.right): Spot => plus(between(wrist, fingers[2][0], 0.92), [0, 0, 1], 0.026)
        const [a, b] = [hold(body.right), hold(body.left)], way = unit(minus(b, a)), count = lifter.plates.length, thick = Math.min(0.036, 0.215 / Math.max(1, count))
        const rod = (from: Spot, to: Spot, wide: number, stuff: number, part: number) => relief!.rod(seen(view, from), seen(view, to), Math.max(1, wide * scale), Math.max(1, wide * scale), stuff, part)
        const reach = 0.066 + count * thick + 0.03
        rod(plus(a, way, -reach), plus(b, way, reach), 0.0095, BAR, 200)
        for (const [end, out, side] of [[a, -1, 0], [b, 1, 1]] as const) {
          rod(plus(end, way, out * 0.056), plus(end, way, out * 0.064), 0.021, IRON, 201 + side)
          lifter.plates.forEach((plate, n) => {
            const at = plus(end, way, out * (0.07 + (n + 0.5) * thick)), tall = 0.088 + (n % 2 ? 0 : 0.014)
            rod(plus(at, [0, 1, 0], -tall), plus(at, [0, 1, 0], tall), thick * 0.46, plate === 'iron' ? IRON : PAINT + plate % PLATES.length, 204 + n * 2 + side)
          })
        }
      }
      relief.ink(page!.data, ALL, SHINING, { bold: 3, trunk })
      page!.canvas.getContext('2d')!.putImageData(page!.image, 0, 0)
      paper.drawImage(page!.canvas, 0, 0)
      void inFrame
    },
  }
  return lifter
}
