import { hash2 } from '../../../domain/world/noise'
import { DRESSED, FLAPS, butterfly } from '../art/butterflies'
import { litSprite, mirrored, type Daylight } from './stage-light'
import type { Store } from './stage-store'

/** The butterflies that are still around. They flutter about near Skelly and what he grows, and a few of them come down together on a
 * beetle that has come too near, and carry it off. */

interface Place { x: number; y: number }
type Doing = 'born' | 'flies' | 'grabs' | 'leaves'
interface Member {
  seed: number
  king: boolean
  x: number
  y: number
  dx: number
  dy: number
  age: number
  beats: number
  goal: Place
  turns: number
  doing: Doing
  grabs: number
  spot: Place
  right: boolean
}

export interface Flock {
  joins: (x: number, y: number, seed: number, king: boolean) => void
  /** Three of them go for this one. */
  dive: (id: number) => void
  /** How far they have lifted it, or null as long as they are on their way. */
  lifts: (id: number) => number | null
  /** `many` is how many of them there are tonight, and `home` where they like to be. */
  step: (seconds: number, many: number, home: Place, wide: number, at: (id: number) => Place | null) => void
  draw: (paper: CanvasRenderingContext2D) => void
  clear: () => void
}

/** So long a new one is crumpled, and so long it tumbles until it has found its wings. */
const [CRUMPLED, TUMBLES] = [0.34, 0.8]
/** Where each of them takes hold of a beetle. */
const HOLDS: readonly Place[] = [{ x: -15, y: -5 }, { x: 0, y: -9 }, { x: 15, y: -5 }]
/** So long they tug at a beetle until they have it off the ground. */
const TUGS = 0.62
/** How large the king is once he flies. */
const KINGLY = 2.8

export function createFlock({ still, store, daylight }: { still: boolean; store: Store; daylight: Daylight }): Flock {
  let members: Member[] = [], [clock, seeds] = [0, 0]
  const held = new Map<number, { there: boolean; lift: number; since: number; /** So long they have been pulling. */ pulls: number }>()
  const made = (x: number, y: number, seed: number, king: boolean, doing: Doing): Member => ({
    seed, king, x, y, dx: 0, dy: 0, age: 0, beats: hash2(seed, 3, 4) * FLAPS, goal: { x, y }, turns: 0, doing, grabs: -1, spot: { x: 0, y: 0 },
    right: false,
  })
  const free = ({ king, doing }: Member) => !king && (doing === 'flies' || doing === 'born')

  return {
    joins(x, y, seed, king) { members.push({ ...made(x, y, seed, king, 'born'), dy: king ? -30 : -52, dx: king ? -8 : (hash2(seed, 5, 1) - 0.6) * 50 }) },
    dive(id) {
      members.filter(free).slice(0, HOLDS.length).forEach((one, nth) => { one.doing = 'grabs'; one.grabs = id; one.spot = HOLDS[nth] })
      held.set(id, { there: false, lift: 0, since: 0, pulls: 0 })
    },
    lifts(id) { const one = held.get(id); return one?.there ? one.lift : one ? null : 0 },
    step(dt, many, home, wide, at) {
      clock += dt
      const flying = members.filter(free)
      // As many as the night says, wherever they have come from.
      for (let nth = flying.length; nth < many; nth += 1) {
        seeds += 1; members.push(made(home.x + (hash2(seeds, 1, 8) - 0.5) * 60, home.y - 10 + (hash2(seeds, 2, 8) - 0.5) * 30, seeds * 5, false, 'flies'))
      }
      for (const one of flying.slice(many)) { one.doing = 'leaves'; one.goal = { x: one.x + (hash2(one.seed, 6, 1) - 0.3) * 160, y: -50 } }
      for (const [id, one] of held) {
        const grabbing = members.filter(({ grabs }) => grabs === id), place = at(id)
        if (!place) {
          held.delete(id)
          for (const member of grabbing) { member.doing = 'leaves'; member.grabs = -1; member.goal = { x: member.x + 50, y: -50 } }
          continue
        }
        one.since += dt
        one.there ||= one.since > 0.6 || (grabbing.length > 0 && grabbing.every(({ x, y, spot }) => Math.hypot(x - place.x - spot.x, y - place.y - spot.y) < 5))
        // It is heavy: they tug at it, it slips back, and only then does it come off the ground, faster and faster.
        if (one.there) {
          one.pulls += dt
          one.lift = one.pulls < TUGS ? Math.max(0, Math.sin(one.pulls / TUGS * Math.PI * 3)) * (1 + one.pulls / TUGS * 2.4)
            : one.lift + dt * Math.min(46, 6 + (one.pulls - TUGS) * 70)
        }
      }
      for (const one of members) {
        const { king, doing } = one
        one.age += dt
        const flutters = doing === 'born' ? (one.age < CRUMPLED ? 1.2 : 6) : 2.6 + 1.4 * Math.sin(clock * 1.3 + one.seed)
        one.beats += dt * FLAPS * (still ? 0 : doing === 'grabs' ? 8 : king ? 1.5 : flutters)
        if (doing === 'born') {
          // It tumbles a little, and then it finds its wings.
          one.dy += (one.age < CRUMPLED ? (king ? 0 : 150) : king ? -14 : -170) * dt; one.dx *= Math.exp(-dt * 1.5)
          one.x += (one.dx + (king ? 0 : Math.sin(one.age * 15) * 36)) * dt; one.y += one.dy * dt
          if (one.age > (king ? 1.4 : TUMBLES)) { one.doing = 'flies'; one.turns = 0 }
          continue
        }
        if (doing === 'grabs') {
          const place = at(one.grabs)
          if (place) one.goal = { x: place.x + one.spot.x, y: place.y + one.spot.y }
        } else if (doing === 'flies' && (one.turns -= dt) <= 0) {
          one.turns = king ? 2.4 : 0.6 + Math.random() * 1.2
          one.goal = king ? { x: wide * (0.42 + Math.random() * 0.24), y: home.y - 10 + (Math.random() - 0.5) * 50 }
            : { x: home.x + (Math.random() - 0.4) * wide * 0.26, y: home.y + (Math.random() - 0.62) * 96 }
        }
        const [ax, ay] = [one.goal.x - one.x, one.goal.y - one.y], far = Math.hypot(ax, ay) || 1, grabs = doing === 'grabs'
        const most = Math.min(grabs ? 300 : king ? 46 : 52, far * (grabs ? 14 : 3)), pull = Math.min(1, dt * (grabs ? 14 : king ? 1.3 : 2.6))
        one.dx += (ax / far * most - one.dx) * pull; one.dy += (ay / far * most - one.dy) * pull
        // Every beat of its wings lifts it a little, and between them it sinks.
        one.x += one.dx * dt; one.y += (one.dy + (still ? 0 : Math.sin(one.beats / FLAPS * Math.PI * 2) * (grabs ? 6 : king ? 12 : 20))) * dt
        if (Math.abs(one.dx) > 6) one.right = one.dx > 0
      }
      members = members.filter(({ doing, y }) => doing !== 'leaves' || y > -36)
    },
    draw(paper) {
      for (const { seed, king, x, y, beats, right, doing, age } of members) {
        const flap = Math.floor(((beats % FLAPS) + FLAPS) % FLAPS)
        const opens = doing === 'born' && age < CRUMPLED * 1.6 && !still ? Math.max(0.25, Math.round(age / CRUMPLED / 1.6 * 4) / 4) : 1
        const { art } = store.lit(
          `fly ${king ? 'king' : seed % DRESSED} ${flap} ${opens}`, `${right} ${daylight.name}`,
          () => ({ art: butterfly(seed, flap, king ? KINGLY : 1, { king, opens }) }),
          made => { const light = litSprite(made, daylight.folk); return right ? mirrored(light) : light }
        )
        paper.drawImage(art, Math.round(x) - (art.width >> 1), Math.round(y - art.height * 0.56))
      }
    },
    clear() { members = []; held.clear() },
  }
}
