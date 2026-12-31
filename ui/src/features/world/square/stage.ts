import { seedFrom } from '../../../domain/world/noise'
import type { PersonLook, RegionLook, SquarePersonView } from '../../../generated/contracts'
import { countsFor } from '../../../platform/diagnostics/resources'
import { bytesIn, letGo } from '../art/canvas'
import type { SquareStage, SquareStageOptions } from './scene'
import { FRONT, createCrowd, type Passer } from './stage-crowd'
import { dollOf, villagerDoll } from './stage-doll'
import { BODY, layOut, type Layout } from './stage-layout'
import { createPigeons } from './stage-pigeons'
import { createGround } from './stage-place'
import { JOY } from './stage-pose'
import { createSpecks, type Place } from './stage-specks'
import { createStrollers } from './stage-strollers'

/** What the square of a town looks like: its houses, its stones, whether it is night, and the people who live there. */
export interface SquarePlan { look: RegionLook; seed: number; night: boolean; town?: readonly PersonLook[] }
/** The same for whoever goes through it by hand, picture by picture. */
export interface Square extends SquareStage { step: (seconds: number) => void }

/** A picture lasts at most so long, in seconds. */
const LONGEST = 0.05
/** So many people have room while only passers-by are there. */
const IDLE = 4
/** One row comes in after the other, and in each of them one person after the other. */
const [ROWS, AFTER] = [0.32, 0.12]
/** Where the mouth is, from the upper edge of somebody. */
const MOUTH = 42
/** Nobody of a round has this number. */
const NOBODY = -1

/** The town square: a crowd on broad steps, and whoever is looking for one of them in front. It is drawn in whole pixels, as large as they
 * can be while everybody has a place. */
export const createSquareStage = (canvas: HTMLCanvasElement, plan: SquarePlan, options: SquareStageOptions): SquareStage => createSquare(canvas, plan, options)

/** `byHand` leaves it to whoever has it to go on with `step`. */
export function createSquare(canvas: HTMLCanvasElement, plan: SquarePlan, { still, onSpots, onBubble, byHand = false }: SquareStageOptions & { byHand?: boolean }): Square {
  const paper = canvas.getContext('2d')
  /** Where nothing can be drawn nobody has to be waited for either. */
  const quiet = still || !paper
  /** For how many people it is laid out, and whether there has to be room for somebody in front of them. */
  let [many, front] = [IDLE, false], layout: Layout = layOut({ wide: 2, high: 2, ratio: 1 }, many, front)
  let people: readonly SquarePersonView[] = [], pointed: number | null = null
  let [active, frame, last] = [true, 0, 0]
  /** What the screen has been told already. */
  const told = { spots: '', bubble: 'null' }
  /** Who waits for something to have happened. */
  let waiting: { over: () => boolean; done: () => void }[] = []

  const ground = createGround(plan, still), specks = createSpecks(quiet), pigeons = createPigeons(quiet)
  const crowd = createCrowd({ still: quiet, layout: () => layout, pointed: () => pointed, ground, strums(passer) { const { x, y } = faceOf(passer); specks.note({ x: x + 12, y: y + 8 }) } })
  const strollers = createStrollers(crowd, quiet, plan.town ?? [])
  const release = countsFor('square', () => bytesIn(canvas) + ground.bytes() + crowd.all.reduce((sum, { doll }) => sum + doll.bytes(), 0))
  const inFront = () => crowd.all.find(({ place, heads }) => place === FRONT && heads !== 'out')
  function faceOf(passer: Passer): Place { const { x, edge } = crowd.stand(passer); return { x, y: edge - BODY / 2 } }

  // --- Its size ---

  /** Those who are there already keep their places where they can. */
  function lay(stay = true): void {
    const [wide, high, ratio] = [canvas.clientWidth, canvas.clientHeight, window.devicePixelRatio || 1]
    if (wide < 2 || high < 2) return
    const next = layOut({ wide, high, ratio }, many, front, stay ? layout : undefined)
    if (JSON.stringify(next) === JSON.stringify(layout)) return
    layout = next
    if (canvas.width !== next.width || canvas.height !== next.height) { canvas.width = next.width; canvas.height = next.height }
    if (paper) ground.lay(next)
    pigeons.lay(next, front)
  }
  function layFor(those: number, before: boolean): void { many = those; front = before; lay(false) }

  // --- The picture ---

  function draw(): void {
    if (!paper) return
    paper.imageSmoothingEnabled = false
    ground.draw(paper)
    layout.edges.forEach((_, row) => { crowd.draw(paper, row); ground.edge(paper, row); if (row === 0 && !pigeons.before) pigeons.draw(paper) })
    if (pigeons.before) pigeons.draw(paper)
    crowd.draw(paper, layout.edges.length); specks.draw(paper)
  }
  function step(dt: number): void {
    ground.step(dt); strollers.step(dt); crowd.step(dt); specks.step(dt)
    const where = (all: readonly Passer[]) => all.map(passer => { const { x, edge } = crowd.stand(passer); return { x, y: edge } })
    pigeons.step(dt, where(crowd.all.filter(({ heads, waits }) => heads !== 'here' && waits <= 0)), where(crowd.all.filter(({ heads }) => heads === 'here')))
    draw(); tell()
  }
  function tick(now: number): void {
    frame = requestAnimationFrame(tick)
    const dt = Math.min(LONGEST, Math.max(0, (now - last) / 1000))
    last = now
    step(dt)
  }
  function run(): void {
    cancelAnimationFrame(frame)
    if (!active || quiet || byHand) return
    last = performance.now()
    frame = requestAnimationFrame(tick)
  }

  // --- What the screen is told ---

  /** Whoever stands there can be pressed, unless they are crossed out or go off with somebody. */
  const free = ({ id, place, heads, crossed, mood }: Passer) => id > NOBODY && place !== FRONT && heads === 'here' && crossed === null && mood !== 'no'
  function tell(): void {
    const { unit, apart, front: { x, foot } } = layout, wide = Math.min(BODY, apart)
    const spots = crowd.all.filter(free).map(passer => {
      const stands = crowd.stand(passer), box = { x: (stands.x - wide / 2) * unit.x, y: (stands.edge - BODY) * unit.y, width: wide * unit.x, height: BODY * unit.y }
      return { person: passer.id, x: Math.round(box.x), y: Math.round(box.y), width: Math.floor(box.width), height: Math.floor(box.height) }
    }).sort((one, other) => one.person - other.person)
    const bubble = inFront()?.heads === 'here' ? { x: Math.round(x * unit.x), y: Math.round((foot - BODY + MOUTH) * unit.y) } : null
    const now = { spots: JSON.stringify(spots), bubble: JSON.stringify(bubble) }
    if (now.spots !== told.spots) { told.spots = now.spots; onSpots(spots) }
    if (now.bubble !== told.bubble) { told.bubble = now.bubble; onBubble(bubble) }
    const met = waiting.filter(({ over }) => over())
    if (met.length > 0) { waiting = waiting.filter(one => !met.includes(one)); for (const { done } of met) done() }
  }
  /** Something else is to be seen, also where nothing goes on by itself. */
  function changed(): void { if (quiet || !active) { crowd.settle(); draw() } tell() }
  const until = (over: () => boolean) => new Promise<void>(done => { waiting.push({ over, done }); changed() })

  lay(false); run()
  return {
    stroll() {
      for (const passer of [...crowd.all]) crowd.leave(passer)
      pointed = null; layFor(IDLE, false); strollers.begin(layout.places.length); changed()
    },
    gather(all, there) {
      strollers.end()
      for (const passer of [...crowd.all]) crowd.leave(passer, { longest: 0.6 })
      people = all; pointed = null; layFor(there.length, true)
      const { places, width } = layout, fromMiddle = (x: number) => Math.abs(x - width / 2), sideOf = (x: number) => x < width / 2 ? -1 : 1
      there.forEach((person, place) => {
        const { x, row } = places[place]
        // Whoever has the longest way goes first, so that nobody has to pass anybody.
        const before = places.filter(other => other.row === row && sideOf(other.x) === sideOf(x) && fromMiddle(other.x) < fromMiddle(x)).length
        crowd.add(person, dollOf(all[person]), place, all[person].seed, { side: sideOf(x), waits: 0.1 + row * ROWS + before * AFTER, longest: 1.05 })
      })
      return until(() => !crowd.all.some(({ place, heads }) => place !== FRONT && heads === 'in'))
    },
    arrive({ npcId, look }) {
      const before = inFront(), seed = seedFrom(npcId) % 1000
      if (before) crowd.leave(before, { side: -1, longest: 0.5 })
      const passer = crowd.add(NOBODY, villagerDoll(look, seed), FRONT, seed, { side: -1, longest: 0.8 })
      crowd.feel(passer, 'seeks'); crowd.glance(-1)
      return until(() => passer.heads !== 'in')
    },
    speak(on) { const passer = inFront(); if (passer) crowd.feel(passer, on ? 'speaks' : 'seeks'); changed() },
    wrong(person) { const passer = crowd.find(person); if (passer) crowd.feel(passer, 'no'); changed() },
    clear() { for (const passer of crowd.all) if (passer.crossed !== null) crowd.cross(passer, false); changed() },
    wave(person) { for (const passer of crowd.all) passer.waves = passer.id === person; changed() },
    found(person, comes) {
      const [passer, seeker] = [crowd.find(person), inFront()]
      if (passer) {
        crowd.feel(passer, 'found'); specks.sparks(faceOf(passer), 22)
        if (seeker) { specks.hearts(faceOf(passer), faceOf(seeker), 6); specks.hearts(faceOf(seeker), faceOf(passer), 5) }
        crowd.leave(passer, { side: -1, waits: JOY, longest: 0.8 })
        if (comes !== null) crowd.add(comes, dollOf(people[comes]), passer.place, people[comes].seed, { side: 1, waits: JOY + 0.25, longest: 1.1 })
      }
      // Whoever has the shorter way waits a little, so that both are gone at the same time.
      if (seeker) { crowd.feel(seeker, 'found'); crowd.leave(seeker, { side: -1, waits: JOY + 0.3, longest: 0.5 }) }
      return until(() => !seeker || !crowd.all.includes(seeker))
    },
    cheer(much) {
      for (const passer of crowd.all) if (passer.heads !== 'out') { passer.crossed = null; crowd.feel(passer, much ? 'cheers' : 'smiles') }
      // Nobody else comes up to the front, so its room is for everybody as soon as the picture gets another size for what comes next.
      front = inFront() !== undefined
      if (much) specks.confetti(layout.width, layout.height)
      changed()
    },
    point(person) { if (pointed !== person) { pointed = person; changed() } },
    purse() { const box = canvas.getBoundingClientRect(), { front: { x, foot }, unit } = layout; return { x: box.left + x * unit.x, y: box.top + (foot - BODY / 2) * unit.y } },
    setActive(on) { if (active !== on) { active = on; if (!on) changed(); run() } },
    resize() { lay(); draw(); tell() },
    dispose() {
      active = false; cancelAnimationFrame(frame); release()
      for (const { done } of waiting.splice(0)) done()
      crowd.clear(); ground.clear(); letGo(canvas)
    },
    step,
  }
}
