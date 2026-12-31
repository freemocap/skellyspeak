import { toCanvas } from '../art/canvas'
import { pigeon, type PigeonPose } from '../art/pigeons'
import type { Sprite } from '../art/pixels'
import { BODY, type Layout } from './stage-layout'

/** Pigeons that walk about where nobody stands, and fly up as soon as somebody comes near. After a while they are back. */

type Doing = 'stands' | 'picks' | 'walks' | 'flees' | 'gone' | 'comes'
interface Bird {
  doing: Doing
  until: number
  x: number
  y: number
  /** How fast it flies away, or where it is going. */
  dx: number
  dy: number
  left: boolean
  nth: number
}
interface Place { x: number; y: number }

/** How near somebody has to come, and how much room it needs beside whoever stands there. */
const [NEAR, ROOM] = [36, BODY * 0.72]
/** How fast it walks, in pixels a second, from how far it comes back, and how long that takes. */
const [WALKS, FROM, LANDS] = [15, { x: 90, y: 110 }, 1.3]
const FEW = 3

interface Pigeons {
  /** `front` is whether somebody has a place before the crowd. */
  lay: (layout: Layout, front: boolean) => void
  /** They are on the ground before the crowd, and not on the edge of a step. */
  readonly before: boolean
  /** Goes on. They have to know who walks and who stands where. */
  step: (seconds: number, walk: readonly Place[], stand: readonly Place[]) => void
  draw: (paper: CanvasRenderingContext2D) => void
}

export function createPigeons(still: boolean): Pigeons {
  let yard = { left: 0, right: 0, top: 0, low: 0 }, birds: Bird[] = [], clock = 0, before = false
  const drawn = new Map<string, Sprite>()
  const art = (pose: PigeonPose, left: boolean) => { const name = `${pose} ${left}`, known = drawn.get(name) ?? pigeon(pose, left); drawn.set(name, known); return toCanvas(known) }
  const within = (from: number, to: number) => from + Math.random() * Math.max(0, to - from)
  const near = (bird: Place, all: readonly Place[], much: number) => all.find(({ x, y }) => Math.abs(x - bird.x) < much && Math.abs(y - bird.y) < BODY)

  function turnTo(bird: Bird, doing: Doing, long: number): void { bird.doing = doing; bird.until = clock + long }
  function idles(bird: Bird): void {
    const dice = Math.random()
    if (dice < 0.4) turnTo(bird, 'picks', within(0.5, 1.6))
    else if (dice < 0.7) { bird.dx = Math.max(yard.left, Math.min(yard.right, bird.x + within(-30, 30))); bird.left = bird.dx < bird.x; turnTo(bird, 'walks', 4) }
    else { if (Math.random() < 0.3) bird.left = !bird.left; turnTo(bird, 'stands', within(0.7, 3)) }
  }
  function flees(bird: Bird, from: Place): void {
    bird.left = from.x > bird.x; bird.dx = (bird.left ? -1 : 1) * within(120, 180); bird.dy = -within(70, 110)
    turnTo(bird, 'flees', 3)
  }

  return {
    get before() { return before },
    lay({ width, height, edges, riser, front: { x } }, front) {
      const last = edges[edges.length - 1] + riser
      before = height - last > 30
      // On the ground if there is any before the steps, a little away from whoever speaks there, or else on the edge of the step at the back.
      yard = before ? { left: front ? Math.min(x + BODY * 1.4, width - 40) : 16, right: width - 12, top: last + 24, low: height - 6 }
        : { left: 12, right: front ? Math.max(20, x + 18) : width - 12, top: edges[0], low: edges[0] }
      const many = Math.min(FEW, Math.floor((yard.right - yard.left) / 34) + 1)
      birds = Array.from({ length: many }, (_, nth) => ({ doing: 'gone', until: clock + nth * 0.1, x: 0, y: 0, dx: 0, dy: 0, left: Math.random() < 0.5, nth }))
    },
    step(dt, walk, stand) {
      clock += dt
      for (const bird of birds) switch (bird.doing) {
        case 'gone': {
          if (clock < bird.until) break
          const to = { x: within(yard.left, yard.right), y: within(yard.top, yard.low) }, first = bird.x === 0
          if (near(to, stand, ROOM) || near(to, walk, BODY)) { bird.until = clock + within(0.4, 2); break }
          bird.dx = to.x; bird.dy = to.y
          // Those who are there from the beginning have not flown in.
          if (first || still) { bird.x = to.x; bird.y = to.y; idles(bird) } else { bird.left = Math.random() < 0.5; turnTo(bird, 'comes', LANDS) }
          break
        }
        case 'comes': {
          // Down in a bow, slower the nearer it is to the ground.
          const left = Math.max(0, bird.until - clock) / LANDS
          bird.x = bird.dx + (bird.left ? FROM.x : -FROM.x) * left; bird.y = bird.dy - FROM.y * left ** 1.6
          if (left === 0) idles(bird)
          break
        }
        case 'flees':
          bird.x += bird.dx * dt; bird.y += bird.dy * dt; bird.dy -= 60 * dt
          if (bird.y < -16 || bird.x < -20 || clock > bird.until) turnTo(bird, 'gone', within(5, 12))
          break
        default: {
          const scare = near(bird, walk, NEAR)
          if (still) break
          if (scare) { flees(bird, scare); break }
          const far = bird.doing === 'walks' ? bird.dx - bird.x : 0
          bird.x += Math.sign(far) * Math.min(Math.abs(far), WALKS * dt)
          if (clock > bird.until || (bird.doing === 'walks' && far === 0)) idles(bird)
        }
      }
    },
    draw(paper) {
      const often = (times: number, nth: number) => Math.floor(clock * times + nth)
      for (const { x, y, doing, left, nth } of [...birds].sort((one, other) => one.y - other.y)) {
        if (doing === 'gone') continue
        const pose: PigeonPose = doing === 'flees' || doing === 'comes' ? often(15, nth) % 2 ? 'down' : 'up'
          : doing === 'walks' && often(7, nth) % 2 ? 'steps' : doing === 'picks' && often(5, nth) % 3 > 0 ? 'picks' : 'stands'
        const own = art(pose, left)
        paper.drawImage(own, Math.round(x) - (own.width >> 1), Math.round(y) - own.height + 1)
      }
    },
  }
}
