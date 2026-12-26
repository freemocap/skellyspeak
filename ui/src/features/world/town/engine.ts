import { sequence } from '../../../domain/world/noise'
import type { Tile } from '../../../domain/world/route'
import { postFor } from '../../../domain/world/post'
import { TILE, canStand, groundAt, type Ground } from '../../../domain/world/town'
import { hiding } from './hiding'
import { advance, lookAt, nearestStand, newWalker, sendTo, standAt, steer, strideFrame, tileAt, type Heading, type Point } from '../../../domain/world/walker'
import type { PersonLook } from '../../../generated/contracts'
import { toCanvas } from '../art/canvas'
import { person, skelly } from '../art/people'
import { hushed } from '../art/thorns'
import { NOTHING_COVERED, type Covered } from '../covered'
import { aim, aimRoom, glide, lensAt, roomZooms, villageZooms, within, type Lens, type Zooms } from './camera'
import { AGAIN, arrivingFolk, figureSheet, live, settledFolk, type Folk } from './folk'
import { lampStrength } from './light'
import { driftInPlace, stayAround, type Mote, type MoteKind } from './motes'
import { createPins } from './pins'
import type { Scenery } from './scenery'
import { carryOn, turnFrom, type Turn } from './turning'
import { createTownView, type Figure, type Flight, type Moment } from './view'

/** Runs one village: time, walking, meeting people, and what the camera follows.
 * React decides what is open and what anything means; this moves it. */

export type Target = { kind: 'villager' | 'building'; id: string }
export type Direction = 'up' | 'down' | 'left' | 'right'
/** Whoever `stays` does not stroll about. */
export interface Cast { id: string; slotId: string; look: PersonLook; stays?: boolean }
/** Somebody behind the thorns. Whoever is `near` enough can be talked with over them. */
export interface Stuck extends Cast { near: boolean }

export interface TownEvents {
  /** Someone or something came within reach, or nothing is any more. */
  near: (target: Target | null) => void
  /** The learner has walked up to what they asked for. */
  reached: (target: Target) => void
  /** A villager says hello, and a few seconds later has finished saying it. */
  greeting: (villagerId: string | null) => void
  /** The learner has set off by themselves. */
  walking: () => void
  /** One of the learner's feet comes down. */
  step: (on: Ground) => void
  /** How near they are to running water: 1 beside it, 0 out of earshot. */
  water: (near: number) => void
  /** Whether the learner has been looked away from, so that they are off the screen. */
  away: (away: boolean) => void
}

export interface TownEngine {
  resize: () => void
  setActive: (active: boolean) => void
  setSun: (degrees: number) => void
  setStill: (still: boolean) => void
  /** Put a village on screen, or a room. `from: 'road'` has the learner walk in from its edge, and a
   * place, by its slot, has them step out of its door. */
  enter: (scenery: Scenery, cast: readonly Cast[], from: 'road' | 'square' | { slotId: string }) => void
  /** The same room with something else in it. */
  refit: (scenery: Scenery) => void
  setCast: (cast: readonly Cast[], arriving: readonly string[]) => void
  /** Whoever is still behind the thorns, seen where they stand. */
  setStuck: (stuck: readonly Stuck[]) => void
  /** Shake and dust a building until `finish` swaps in the new village, or `null`
   * calls the work off. */
  work: (slotId: string | null) => void
  finish: (scenery: Scenery, slotId: string) => void
  /** A drop flies from whoever understood something to the first thorns on the way to a place. */
  pour: (slotId: string, from: Target | 'hero', landed: () => void) => void
  /** The learner walks on along the road, thorns or not. `gone` once they are out of sight. */
  leave: (gone: () => void) => void
  /** Thorns let go, first where the learner would stand for that place, and from there the village
   * turns into the new one. */
  open: (scenery: Scenery, slotId: string) => void
  press: (direction: Direction, held: boolean) => void
  walkTo: (clientX: number, clientY: number) => void
  /** Moves the view along with a hand on the ground, in CSS pixels. It stays there until
   * the learner goes somewhere or `lookBack` returns to them. */
  drag: (across: number, down: number) => void
  /** Let go of while it was moving, in CSS pixels a second: it runs on a little. */
  fling: (across: number, down: number) => void
  lookBack: () => void
  /** Closer to a place on the screen, or farther off, a step at a time. Returns false at the limit. */
  zoom: (closer: boolean, clientX: number, clientY: number) => boolean
  /** The same by any amount, as two fingers go apart. It comes to rest once they `let go`. */
  pinch: (by: number, clientX: number, clientY: number) => void
  letGo: () => void
  /** Walk up to somebody or something, which is then `reached`. `unasked` when nobody
   * pressed anything for it. */
  approach: (target: Target, unasked?: boolean) => void
  /** Walk up beside somebody for a conversation: nothing opens on arrival. */
  join: (target: Target) => void
  /** Do whatever is within reach. */
  interact: () => void
  /** Pick something out. `look` also turns the camera to it, for keyboard users
   * stepping through what may be off screen. */
  point: (target: Target | null, look?: boolean) => void
  /** Keep the camera on something while a panel covers part of the view, in CSS pixels. */
  attend: (target: Target | null, panel?: Covered) => void
  /** Somebody, or the learner as `hero`, moves a little as they speak; null for nobody. */
  speak: (who: string | null) => void
  hearts: (villagerId: string) => void
  /** Coins fly from whoever paid them to a place on the screen. */
  coins: (from: Target | 'hero', to: DOMRect, count: number, landed: () => void) => void
  pin: (target: Target, element: HTMLElement | null) => void
  /** Keeps an element with the learner. What they say leans away from whoever they talk with. */
  pinHero: (element: HTMLElement | null) => void
  dispose: () => void
}

const HERO_PACE = 82
const HERO = 'hero'
/** How close counts as being with somebody, in world pixels. */
const TOGETHER = 30
const AT_DOOR = 20
/** How quickly the view comes to rest at a closeness, and how quickly it stops running on, for each second. */
const SETTLING = 15
const STOPPING = 4.6
/** Two fingers can go this far past the closest and the farthest. It comes back when they let go. */
const GIVE = 1.12
/** How far running water carries, in tiles. */
const EARSHOT = 9
const EARSHOT_SQ = EARSHOT * EARSHOT
/** Cap frame rate at ~60fps so 120-240Hz monitors do not multiply 2D canvas work. */
const MIN_FRAME_MS = 15
const keyOf = (target: Target) => `${target.kind}:${target.id}`

export function createTownEngine({ canvas, layer, events }: { canvas: HTMLCanvasElement; layer: HTMLElement; events: TownEvents }): TownEngine {
  const view = createTownView(canvas)
  const random = sequence(Date.now() & 0xffffff)
  const heroSheet = toCanvas(figureSheet(skelly))
  const sheets = new Map<string, HTMLCanvasElement>()
  const pins = createPins(layer)
  /** The keys that are down, as far as anybody knows. Being sent somewhere counts for more: whoever
   * really holds one is heard again at once, and a key whose release was missed must not keep them. */
  const held = new Set<Direction>()
  const veils = new Map<string, number>()
  const stirs = new Map<string, number>()

  let scenery: Scenery | null = null
  let folk: Folk[] = []
  let hero = newWalker({ x: 0, y: 0 }, HERO_PACE)
  let lens: Lens = { zoom: 1, width: 1, height: 1 }
  let ratio = 1
  let camera: Point = { x: 0, y: 0 }
  /** What lies over the view, in CSS pixels, however close the view is. */
  let panel: Covered = NOTHING_COVERED
  let motes: Mote[] = []
  let weather: Mote[] = []
  let flights: (Flight & { landed: () => void })[] = []
  let jolt: Moment['jolt'] = null
  let mark: Moment['mark'] = null
  let errand: Target | null = null
  let joining: Target | null = null
  let speaking: string | null = null
  let company: Target | null = null
  let pointed: Target | null = null
  let watched: Target | null = null
  let nearby: Target | null = null
  let greeted: { id: string; left: number } | null = null
  let clock = 0
  let sunDegrees = 45
  let still = false
  let active = false
  let focused = true
  let request = 0
  let before = 0
  let lastDraw = 0
  let puffDue = 0
  let lookDue = 0
  let stride = 0
  let waterNear = 0
  let lastWaterScenery: Scenery | null = null
  let lastWaterX = Number.NaN
  let lastWaterY = Number.NaN
  /** Where the view was moved to by hand, by its top left corner, and how fast it runs on, in world pixels a second. */
  let looked: Point | null = null
  let running: Point | null = null
  /** How near the view can be here, how much nearer than usual it wants to be, and the place on the screen that
   * stays where it is while it gets there. */
  let zooms: Zooms = { least: 1, usual: 1, most: 1 }
  let closer = 0
  let holding: Point | null = null
  let pinching = false
  let isAway = false
  let turn: Turn | null = null
  let leaving: (() => void) | null = null
  /** Whoever is behind the thorns, until the change has reached them. */
  let captives: (Stuck & { at: Point; until: number })[] = []
  /** The place everybody belongs to. */
  const places = new Map<string, string>()
  const paleSheets = new Map<string, HTMLCanvasElement>()
  const paleSheet = (id: string, look: PersonLook) => {
    const sheet = paleSheets.get(id) ?? toCanvas(hushed(figureSheet((facing, frame) => person(look, facing, frame))))
    paleSheets.set(id, sheet)
    return sheet
  }

  const world = () => ({ width: (scenery?.map.width ?? 1) * TILE, height: (scenery?.map.height ?? 1) * TILE })
  const unit = () => lens.zoom / ratio
  const covered = (): Covered => { const scale = Math.max(0.01, unit()); return { left: panel.left / scale, right: panel.right / scale, bottom: panel.bottom / scale } }
  const device = () => ({ width: canvas.width, height: canvas.height })
  const wanted = () => Math.max(zooms.least, Math.min(zooms.most, zooms.usual + closer))
  const focus = () => {
    zooms = scenery?.indoors ? roomZooms(device(), world()) : villageZooms(device(), world(), ratio)
    lens = lensAt(device(), wanted())
    pins.scale(unit())
  }
  /** A view that was moved by hand, as far as that goes. */
  const look = (corner: Point) => { looked = within(corner, lens, world(), covered(), scenery?.indoors !== undefined) }
  /** Takes the view to this closeness. Whatever is at a place on the screen, in device pixels, stays there. */
  const bring = (zoom: number, at: Point) => {
    const from = looked ?? camera
    const corner = { x: from.x + at.x / lens.zoom - at.x / zoom, y: from.y + at.y / lens.zoom - at.y / zoom }
    lens = lensAt(device(), zoom)
    pins.scale(unit())
    // A view that follows somebody goes on doing that.
    if (looked) look(corner)
    camera = looked ?? corner
  }
  const placeOn = (clientX: number, clientY: number): Point => { const box = canvas.getBoundingClientRect(); return { x: (clientX - box.left) * ratio, y: (clientY - box.top) * ratio } }
  /** Comes to rest at a closeness, and runs on after a push. */
  const settleView = (seconds: number) => {
    if (!pinching && lens.zoom !== wanted()) {
      const left = wanted() - lens.zoom
      const there = still || Math.abs(left) < 0.02
      bring(there ? wanted() : lens.zoom + left * (1 - Math.exp(-seconds * SETTLING)), holding ?? { x: canvas.width / 2, y: canvas.height / 2 })
      if (there) fillAir()
    }
    if (looked && running) {
      const before = looked
      look({ x: looked.x + running.x * seconds, y: looked.y + running.y * seconds })
      const slower = Math.exp(-seconds * STOPPING)
      running = { x: running.x * slower, y: running.y * slower }
      if (Math.hypot(running.x, running.y) < 6 || (looked.x === before.x && looked.y === before.y)) running = null
    }
  }
  const placeOf = (target: Target): Point | null => {
    if (target.kind === 'villager') return folk.find(entry => entry.id === target.id)?.walker ?? captives.find(entry => entry.id === target.id)?.at ?? null
    const plot = scenery?.map.plots.find(entry => entry.slotId === target.id)
    return plot ? standAt(plot.stop) : null
  }

  /** Where somebody would stand behind something in this village. */
  let hidden: (tile: Tile) => boolean = () => false
  let hiddenIn: Scenery | null = null
  const behindThings = (tile: Tile): boolean => {
    if (hiddenIn !== scenery && scenery) { hiddenIn = scenery; hidden = hiding(scenery) }
    return hidden(tile)
  }
  /** The nearest place from here where they can be seen. */
  const inSight = (tile: Tile): Tile => {
    if (!scenery || !behindThings(tile)) return tile
    let best = tile
    let least = Infinity
    for (let y = tile.y - 4; y <= tile.y + 4; y += 1) for (let x = tile.x - 4; x <= tile.x + 4; x += 1) {
      const away = Math.hypot(x - tile.x, y - tile.y)
      if (away < least && canStand(scenery.map, x, y) && !behindThings({ x, y })) { least = away; best = { x, y } }
    }
    return best
  }

  /** Lets everybody go about their day, but for whoever the learner is on the way to. */
  function release(): void {
    for (const entry of folk) if (entry.mood === 'held' && entry.id !== errand?.id && entry.id !== joining?.id) entry.mood = 'about'
  }

  function toss(kind: MoteKind, at: Point, speed: Point, life: number): void {
    motes.push({ kind, x: at.x, y: at.y, vx: speed.x, vy: speed.y, age: 0, life, twist: random() })
  }

  /** What lives in the air here: snow, petals, leaves, butterflies or fireflies. */
  function fillAir(): void {
    weather = []
    if (!scenery || still) return
    const { snowy, petals, leaves, creatures } = scenery.air
    const add = (kind: MoteKind, count: number, vx: number, vy: number) => {
      for (let index = 0; index < count; index += 1) weather.push({
        kind, x: camera.x + random() * lens.width, y: camera.y + random() * lens.height,
        vx: vx * (0.7 + random() * 0.6), vy: vy * (0.7 + random() * 0.6), age: random() * 60, life: Infinity, twist: random(),
      })
    }
    const area = (lens.width * lens.height) / 100000
    if (snowy) add('snow', Math.round(62 * area), -5, 21)
    // Nothing flies over a village that is asleep.
    else if (creatures) {
      if (lampStrength(sunDegrees) > 0.6) add('firefly', Math.round(13 * area), 0, 0)
      else add('butterfly', Math.max(3, Math.round(4 * area)), 0, 0)
    }
    if (!snowy && petals) add('petal', Math.round(11 * area), 7, 13)
    if (!snowy && leaves) add('leaf', Math.round(8 * area), 9, 14)
  }

  /** Where the camera wants to be: on the learner, or on what they are looking at. */
  function framing(): Point {
    if (looked) return looked
    const subject = company ?? watched
    const seen = subject && placeOf(subject)
    // A house rises well above its door; look at the middle of it.
    const lift = subject?.kind === 'building' ? 34 : 10
    const target = !seen ? { x: hero.x, y: hero.y - 12 }
      : company?.kind === 'villager' ? { x: (hero.x + seen.x) / 2, y: (hero.y + seen.y) / 2 - lift } : { x: seen.x, y: seen.y - lift }
    if (scenery?.indoors) return aimRoom(lens, world(), target, covered())
    return aim(lens, target, covered(), company?.kind === 'villager')
  }

  function step(seconds: number): void {
    if (!scenery) return
    const { map } = scenery
    clock += seconds

    const dx = (held.has('right') ? 1 : 0) - (held.has('left') ? 1 : 0)
    const dy = (held.has('down') ? 1 : 0) - (held.has('up') ? 1 : 0)
    if ((dx || dy) && !company) {
      if (errand) { errand = null; release() }
      if (steer(map, hero, dx, dy, seconds)) events.walking()
      watched = null
      looked = null
    } else if (!advance(hero, seconds)) {
      if (leaving) { const gone = leaving; leaving = null; gone() }
      if (errand) arrive()
      else if (joining) { face(joining); joining = null }
    }

    const foot = strideFrame(hero)
    if (foot !== stride && foot % 2 === 1) { const { x, y } = tileAt(hero); events.step(groundAt(map, x, y)) }
    stride = foot

    const waiting = new Set(captives.map(({ slotId }) => slotId))
    for (const entry of folk) {
      // Nobody sets off before the change has reached them.
      if (waiting.has(places.get(entry.id)!) || !live(map, entry, hero, seconds, random, still, behindThings)) continue
      greeted = { id: entry.id, left: 3.4 }
      events.greeting(entry.id)
    }
    if (greeted && (greeted.left -= seconds) <= 0) { greeted = null; events.greeting(null) }

    if ((lookDue -= seconds) <= 0) { lookDue = 0.12; lookAround() }

    settleView(seconds)
    camera = still || looked ? framing() : glide(camera, framing(), seconds)
    const hides = covered()
    const away = looked !== null && (hero.x < camera.x || hero.y < camera.y || hero.x > camera.x + lens.width - hides.right || hero.y - 24 > camera.y + lens.height - hides.bottom)
    if (away !== isAway) { isAway = away; events.away(away) }

    if (turn) {
      const { age } = turn
      for (const { was, is, x, y } of carryOn(turn, seconds)) if (was?.flowering && !is) for (let index = 0; index < 2; index += 1)
        toss('petal', { x: x + (random() - 0.5) * 30, y: y - 14 - random() * 20 }, { x: 6 + random() * 14, y: -8 + random() * 16 }, 1.6 + random() * 1.2)
      captives = captives.filter(({ until }) => until > age)
      if (age > turn.ends) turn = null
    }
    if (mark && (mark = { ...mark, age: mark.age + seconds }).age > 0.6) mark = null
    if (jolt) {
      jolt = { ...jolt, age: jolt.age + seconds }
      if (jolt.kind === 'work') hammer(jolt.slotId)
      else if (jolt.age > 1.1) jolt = null
    }
    for (const [key, stir] of stirs) if (stir - seconds * 1.7 <= 0) stirs.delete(key); else stirs.set(key, stir - seconds * 1.7)

    if (!still && (puffDue -= seconds) <= 0) {
      puffDue = 0.62
      for (const thing of scenery.smokes) toss('smoke', { x: thing.x + thing.smoke!.x, y: thing.y + thing.smoke!.y }, { x: 3 + random() * 3, y: -9 - random() * 4 }, 3.4)
    }
    if (motes.length > 0) driftInPlace(motes, seconds)
    if (weather.length > 0) {
      driftInPlace(weather, seconds)
      const looking = { x: camera.x, y: camera.y, width: lens.width, height: lens.height }
      for (const mote of weather) stayAround(mote, looking)
    }

    if (flights.length > 0) {
      let kept = 0
      for (let index = 0; index < flights.length; index += 1) {
        const flight = flights[index]
        flight.age += seconds
        if (flight.age < flight.wait + flight.span) {
          if (kept !== index) flights[kept] = flight
          kept += 1
        } else {
          flight.landed()
        }
      }
      flights.length = kept
    }
  }

  /** What there is to hear of a river, the sea or a fountain from here, in ten steps. */
  function listen(): void {
    if (!scenery) return
    const at = tileAt(hero)
    if (scenery === lastWaterScenery && at.x === lastWaterX && at.y === lastWaterY) return
    lastWaterScenery = scenery
    lastWaterX = at.x
    lastWaterY = at.y
    const { map } = scenery
    let leastSq = EARSHOT_SQ
    for (let y = -EARSHOT; y <= EARSHOT; y += 1) {
      const yy = y * y
      if (yy >= leastSq) continue
      for (let x = -EARSHOT; x <= EARSHOT; x += 1) {
        const distSq = x * x + yy
        if (distSq < leastSq && groundAt(map, at.x + x, at.y + y) === 'water') leastSq = distSq
      }
    }
    let least = Math.sqrt(leastSq)
    for (const thing of scenery.fountains) least = Math.min(least, Math.hypot(thing.x - hero.x, thing.y - hero.y) / TILE)
    const near = Math.round((1 - least / EARSHOT) ** 1.6 * 10) / 10
    if (near !== waterNear) { waterNear = near; events.water(near) }
  }

  /** Brush past plants, see through what stands in front, and notice who is close. */
  function lookAround(): void {
    if (!scenery) return
    listen()
    const moving = hero.walked > 0
    if (moving && !still) {
      for (const thing of scenery.swayers) {
        if (Math.abs(thing.x - hero.x) < 9 && Math.abs(thing.y - hero.y) < 8) stirs.set(thing.key, 1)
      }
    }
    for (const thing of scenery.veilers) {
      const middle = thing.x + thing.box.left + thing.box.width / 2
      // Thorns are everywhere, so they let the learner be seen as soon as they touch them.
      const [wide, before] = thing.flowering ? [5, 0] : [-1, 1]
      const behind = hero.y <= thing.y - before && hero.y > thing.y + thing.box.top + 12 && Math.abs(hero.x - middle) < thing.box.width / 2 + wide
      const now = veils.get(thing.key) ?? 1
      const wanted = behind ? 0.42 : 1
      if (now === wanted) continue
      const eased = now + Math.sign(wanted - now) * Math.min(0.2, Math.abs(wanted - now))
      if (eased >= 1) veils.delete(thing.key); else veils.set(thing.key, eased)
    }
    let found: Target | null = null
    let least = TOGETHER
    if (scenery.indoors && folk[0]) {
      const meet = standAt(scenery.indoors.meet)
      if (Math.hypot(meet.x - hero.x, meet.y - hero.y) < AT_DOOR) found = { kind: 'villager', id: folk[0].id }
    } else for (const entry of folk) {
      const away = Math.hypot(entry.walker.x - hero.x, entry.walker.y - hero.y)
      if (away < least) { least = away; found = { kind: 'villager', id: entry.id } }
    }
    // Somebody behind thorns is as near as the learner can get to them.
    if (!found) for (const { id, slotId } of captives.filter(({ near }) => near)) {
      const stop = standAt(scenery.map.plots.find(plot => plot.slotId === slotId)!.stop)
      if (Math.hypot(stop.x - hero.x, stop.y - hero.y) < AT_DOOR) found = { kind: 'villager', id }
    }
    let nearest = AT_DOOR
    if (!found) for (const plot of scenery.map.plots) {
      if (!scenery.signs.has(plot.slotId)) continue
      const stop = standAt(plot.stop)
      const away = Math.hypot(stop.x - hero.x, stop.y - hero.y)
      if (away < nearest) { nearest = away; found = { kind: 'building', id: plot.slotId } }
    }
    if (found?.id !== nearby?.id || found?.kind !== nearby?.kind) { nearby = found; events.near(found) }
  }

  /** The learner turns to where they were going, and whoever is there turns to them. */
  function face(target: Target): void {
    const place = placeOf(target)
    if (!place) return
    if (target.kind === 'building') { hero.heading = 'up'; return }
    lookAt(hero, place)
    const entry = folk.find(person => person.id === target.id)
    if (entry) lookAt(entry.walker, hero)
  }

  function arrive(): void {
    const target = errand
    errand = null
    if (!target || !placeOf(target)) return
    face(target)
    events.reached(target)
  }

  /** Sets off for somebody or something. False when it is not there any more. */
  function goTo(target: Target): boolean {
    if (!scenery) return false
    const { map } = scenery
    looked = null
    errand = null
    joining = null
    watched = null
    held.clear()
    release()
    if (target.kind === 'building') {
      const plot = map.plots.find(entry => entry.slotId === target.id)
      if (plot) sendTo(map, hero, plot.stop)
      return plot !== undefined
    }
    const behind = captives.find(person => person.id === target.id)
    if (behind) {
      if (behind.near) sendTo(map, hero, map.plots.find(plot => plot.slotId === behind.slotId)!.stop)
      return behind.near
    }
    const entry = folk.find(person => person.id === target.id)
    if (!entry) return false
    entry.mood = 'held'
    if (scenery.indoors) { sendTo(map, hero, scenery.indoors.meet); return true }
    const stood = tileAt(entry.walker)
    const at = inSight(stood)
    entry.walker.route = []
    if (at !== stood) { entry.walker.pace = HERO_PACE / 2; sendTo(map, entry.walker, at) }
    // Behind somebody only a head would show, so that is the last place to stand.
    const cost = (tile: Tile) => Math.hypot(tile.x * TILE - hero.x, tile.y * TILE - hero.y) + (tile.y < at.y ? 6 * TILE : 0)
    const beside = [[-1, 0], [1, 0], [-1, 1], [1, 1], [0, 1], [0, -1]]
      .map(([x, y]) => ({ x: at.x + x, y: at.y + y }))
      .filter(tile => canStand(map, tile.x, tile.y))
      .sort((a, b) => cost(a) + (behindThings(a) ? 200 : 0) - cost(b) - (behindThings(b) ? 200 : 0))[0]
    // Side by side already, there is nowhere to go.
    const [across, down] = [Math.abs(entry.walker.x - hero.x), Math.abs(entry.walker.y - hero.y)]
    if (at === stood && across >= 12 && across <= 26 && down <= 12) hero.route = []
    else sendTo(map, hero, beside ?? at)
    return true
  }

  /** Somebody behind the thorns turns to whoever talks with them. */
  const captiveHeading = (id: string, at: Point): Heading => {
    if (company?.id !== id) return 'down'
    const [across, down] = [hero.x - at.x, hero.y - at.y]
    return Math.abs(across) > Math.abs(down) * 1.2 ? (across > 0 ? 'right' : 'left') : down > 0 ? 'down' : 'up'
  }

  function hammer(slotId: string): void {
    const site = scenery?.sites.get(slotId)
    if (!site || still) return
    if (random() > 0.55) toss('puff', { x: site.x + (random() - 0.5) * Math.max(50, site.box.width), y: site.y - random() * 10 }, { x: (random() - 0.5) * 34, y: -10 - random() * 16 }, 0.5 + random() * 0.3)
    if (random() > 0.9) toss('spark', { x: site.x + (random() - 0.5) * 46, y: site.y - 12 - random() * 26 }, { x: (random() - 0.5) * 60, y: -34 - random() * 30 }, 0.55)
  }

  function render(): void {
    if (!scenery) return
    const eye = { x: Math.round(camera.x * lens.zoom) / lens.zoom, y: Math.round(camera.y * lens.zoom) / lens.zoom }
    const lift = (id: string) => id === speaking && !still ? Math.round(Math.max(0, Math.sin(clock * 11)) * 1.6 * lens.zoom) / lens.zoom : 0
    const waiting = new Set(captives.map(({ slotId }) => slotId))
    const figures: Figure[] = folk.filter(({ id }) => !waiting.has(places.get(id)!)).map(entry => ({ id: entry.id, x: entry.walker.x, y: entry.walker.y, heading: entry.walker.heading, frame: strideFrame(entry.walker), sheet: sheets.get(entry.id) ?? heroSheet, lift: lift(entry.id) }))
    for (const { id, at, look } of captives) figures.push({ id, ...at, heading: captiveHeading(id, at), frame: 0, sheet: paleSheet(id, look), lift: lift(id) })
    figures.push({ id: HERO, x: hero.x, y: hero.y, heading: hero.heading, frame: strideFrame(hero), sheet: heroSheet, lift: lift(HERO) })
    figures.sort((a, b) => a.y - b.y)
    const picked = company ? null : pointed ?? nearby
    view.draw({ scenery, lens, eye, clock, sunDegrees, still, figures, motes, weather, picked: picked?.id ?? null, hero, veils, stirs, jolt, mark, flights, turn })
    const hides = covered()
    pins.place(eye, { left: eye.x + hides.left, right: eye.x + lens.width - hides.right })
  }

  function tick(now: number): void {
    request = requestAnimationFrame(tick)
    if (lastDraw > 0 && now - lastDraw < MIN_FRAME_MS) return
    // A slow frame must not send anybody through a wall, and the first one can be
    // stamped a little before the loop was started.
    const seconds = Math.max(0, Math.min(0.05, (now - before) / 1000))
    before = now
    lastDraw = now
    step(seconds)
    render()
  }

  function run(): void {
    const running = active && scenery !== null && !document.hidden && focused
    if (running && request === 0) { before = performance.now(); lastDraw = 0; request = requestAnimationFrame(tick) }
    if (!running && request !== 0) { cancelAnimationFrame(request); request = 0 }
  }
  const onBlur = () => { focused = false; held.clear(); run() }
  const onFocus = () => { focused = true; run() }
  document.addEventListener('visibilitychange', run)
  window.addEventListener('blur', onBlur)
  window.addEventListener('focus', onFocus)
  // A press only ever comes to a window in front, also where nobody says that it is there again.
  window.addEventListener('pointerdown', onFocus, true)

  const settle = (point: Tile): Tile => canStand(scenery!.map, point.x, point.y) ? point : nearestStand(scenery!.map, point) ?? scenery!.entry

  const engine: TownEngine = {
    resize() {
      // Behind another page the scene measures nothing. It keeps the size it had.
      if (canvas.clientWidth === 0 || canvas.clientHeight === 0) return
      ratio = window.devicePixelRatio || 1
      const width = Math.max(1, Math.round(canvas.clientWidth * ratio))
      const height = Math.max(1, Math.round(canvas.clientHeight * ratio))
      view.resize(width, height)
      focus()
      if (!scenery) return
      camera = framing()
      fillAir()
      // Resizing clears the canvas, so fill it again before anybody sees.
      render()
    },
    setActive(next) {
      // Whatever closed while nobody was looking has already let go of the camera.
      if (next && !active && scenery) camera = framing()
      active = next
      held.clear()
      run()
    },
    setSun(degrees) {
      const [was, now] = [lampStrength(sunDegrees) > 0.6, lampStrength(degrees) > 0.6]
      sunDegrees = degrees
      if (was !== now) fillAir()
    },
    setStill(next) { still = next; fillAir() },
    enter(next, cast, from) {
      scenery = next
      const door = typeof from === 'object' ? next.map.plots.find(plot => plot.slotId === from.slotId)?.stop : undefined
      const start = door ? settle(door) : from === 'road' && !still ? next.map.arrival : settle(next.entry)
      hero = newWalker(start, HERO_PACE, from === 'road' ? 'up' : 'down')
      if (from === 'road' && !still) sendTo(next.map, hero, next.entry)
      looked = null; running = null; closer = 0; holding = null; pinching = false; panel = NOTHING_COVERED
      errand = null; joining = null; speaking = null; company = null; watched = null; nearby = null; pointed = null; greeted = null; jolt = null; mark = null; turn = null
      motes = []; folk = []; captives = []
      // Whatever is still in the air was earned all the same.
      for (const flight of flights.splice(0)) flight.landed()
      veils.clear(); stirs.clear()
      engine.setCast(cast, [])
      engine.resize()
      run()
    },
    setCast(cast, arriving) {
      if (!scenery) return
      const { map } = scenery
      for (const { id, slotId, look } of cast) {
        places.set(id, slotId)
        if (!sheets.has(id)) sheets.set(id, toCanvas(figureSheet((facing, frame) => person(look, facing, frame))))
      }
      if (scenery.indoors) {
        const { keeper } = scenery.indoors
        folk = cast.slice(0, 1).map(({ id }) => folk.find(entry => entry.id === id) ?? { ...settledFolk(id, keeper, random), rest: Infinity })
        return
      }
      folk = cast.flatMap(({ id, slotId, stays }) => {
        const known = folk.find(entry => entry.id === id)
        if (known) return [known]
        const plot = map.plots.find(entry => entry.slotId === slotId)
        if (!plot) return []
        const post = inSight(postFor(map, plot))
        const nth = arriving.indexOf(id)
        const settled = nth >= 0 && !still ? arrivingFolk(map, id, post, hero, nth) : settledFolk(id, post, random)
        return [stays ? { ...settled, rest: Infinity } : settled]
      })
    },
    setStuck(stuck) {
      const posts = scenery?.stuck
      captives = stuck.flatMap(person => { const post = posts?.get(person.slotId); return post ? [{ ...person, at: standAt(post), until: Infinity }] : [] })
    },
    refit(next) {
      scenery = next
      veils.clear(); stirs.clear()
      if (!canStand(next.map, tileAt(hero).x, tileAt(hero).y)) Object.assign(hero, standAt(settle(tileAt(hero))), { route: [] })
    },
    work(slotId) { jolt = slotId === null ? null : { slotId, kind: 'work', age: 0 } },
    finish(next, slotId) {
      scenery = next
      veils.clear(); stirs.clear()
      if (!canStand(next.map, tileAt(hero).x, tileAt(hero).y)) Object.assign(hero, standAt(settle(tileAt(hero))), { route: [] })
      jolt = still ? null : { slotId, kind: 'rise', age: 0 }
      const site = next.sites.get(slotId)
      if (site && !still) for (let index = 0; index < 34; index += 1) {
        const side = random() * 2 - 1
        toss('puff', { x: site.x + (side * site.box.width) / 2, y: site.y - random() * 8 }, { x: side * (40 + random() * 50), y: -8 - random() * 26 }, 0.6 + random() * 0.5)
        if (index % 2) toss('spark', { x: site.x + side * 30, y: site.y - site.box.height * (0.3 + random() * 0.6) }, { x: side * 90, y: -60 - random() * 60 }, 0.8 + random() * 0.5)
      }
    },
    pour(slotId, from, landed) {
      const plot = scenery?.map.plots.find(entry => entry.slotId === slotId)
      const giver = from === 'hero' ? hero : placeOf(from) ?? hero
      if (!plot || still) { landed(); return }
      const person = captives.find(entry => entry.slotId === slotId)?.at ?? plot.foot
      const stop = standAt(plot.stop)
      const away = Math.hypot(person.x - stop.x, person.y - stop.y) || 1
      // A step beyond where the learner can stand, towards whoever is stuck: the first thorns there.
      const towards = (reach: number) => ({ x: stop.x + ((person.x - stop.x) / away) * reach, y: stop.y + ((person.y - stop.y) / away) * reach - 6 })
      const { map, overgrown } = scenery!
      const reach = [18, 26, 34, 42, 50, 58].find(far => { const { x, y } = tileAt(towards(far)); return overgrown[y * map.width + x] === 1 }) ?? 22
      const to = towards(reach)
      flights.push({
        kind: 'drop', from: { x: giver.x, y: giver.y - 18 }, over: { x: giver.x + (random() - 0.5) * 10, y: giver.y - 46 - random() * 6 },
        to: { x: to.x + (random() - 0.5) * 8, y: to.y }, wait: 0, age: 0, span: 0.95, poured: true, landed,
      })
    },
    leave(gone) {
      if (!scenery || still) { gone(); return }
      errand = null; joining = null; company = null; watched = null; looked = null; panel = NOTHING_COVERED
      // Slower than usual: they push through.
      hero.pace = HERO_PACE / 2
      hero.route = [...scenery.road]
      leaving = gone
    },
    open(next, slotId) {
      const was = scenery
      const from = was?.map.plots.find(entry => entry.slotId === slotId)
      scenery = next
      veils.clear(); stirs.clear()
      if (!canStand(next.map, tileAt(hero).x, tileAt(hero).y)) Object.assign(hero, standAt(settle(tileAt(hero))), { route: [] })
      fillAir()
      const posts = new Set([...next.stuck.values()].map(post => `${post.x} ${post.y}`))
      const waits = ({ at }: { at: Point }) => { const { x, y } = tileAt(at); return posts.has(`${x} ${y}`) }
      if (still || !was || !from) { captives = captives.filter(waits); return }
      const change = turnFrom(was, next, standAt(from.stop))
      turn = change
      captives = captives.map(entry => waits(entry) ? entry : { ...entry, until: change.reaches(entry.at) + 0.35 })
    },
    press(direction, down) { if (down) held.add(direction); else held.delete(direction) },
    walkTo(clientX, clientY) {
      if (!scenery || company) return
      const box = canvas.getBoundingClientRect()
      const at = { x: camera.x + (clientX - box.left) / unit(), y: camera.y + (clientY - box.top) / unit() }
      errand = null
      joining = null
      watched = null
      looked = null
      held.clear()
      release()
      events.walking()
      if (sendTo(scenery.map, hero, tileAt(at))) mark = { ...standAt(hero.route[hero.route.length - 1] ?? tileAt(at)), age: 0 }
    },
    drag(across, down) {
      if (!scenery) return
      running = null
      const from = looked ?? camera
      look({ x: from.x - across / unit(), y: from.y - down / unit() })
    },
    fling(across, down) { if (looked && !still) running = { x: -across / unit(), y: -down / unit() } },
    lookBack() { looked = null; running = null; holding = null },
    zoom(nearer, clientX, clientY) {
      if (!scenery) return false
      const before = wanted()
      const target = Math.max(zooms.least, Math.min(zooms.most, Math.round(before) + (nearer ? 1 : -1)))
      const nextCloser = target - zooms.usual
      if (nextCloser === closer && Math.abs(target - before) < 1e-6) return false
      closer = nextCloser
      holding = placeOn(clientX, clientY)
      running = null
      looked ??= camera
      return true
    },
    pinch(by, clientX, clientY) {
      if (!scenery) return
      pinching = true
      running = null
      looked ??= camera
      holding = placeOn(clientX, clientY)
      bring(Math.max(zooms.least / GIVE, Math.min(zooms.most * GIVE, lens.zoom * by)), holding)
    },
    letGo() {
      if (!pinching) return
      pinching = false
      closer = Math.max(zooms.least, Math.min(zooms.most, Math.round(lens.zoom))) - zooms.usual
    },
    approach(target, unasked = false) {
      if (!goTo(target)) return
      errand = target
      if (!unasked) events.walking()
    },
    join(target) { if (goTo(target)) joining = target },
    interact() { if (nearby && !company) engine.approach(nearby) },
    point(target, look = false) { pointed = target; watched = look ? target : null },
    attend(target, over = NOTHING_COVERED) {
      if (target && target.id !== company?.id) looked = null
      // Nobody says hello to somebody they have just been talking with.
      const before = company && company.id !== target?.id ? folk.find(person => person.id === company!.id) : undefined
      if (before) before.shy = AGAIN
      company = target
      panel = over
      held.clear()
      if (target?.kind === 'villager') { const entry = folk.find(person => person.id === target.id); if (entry) entry.mood = 'held' }
      if (!target) release()
    },
    speak(who) { speaking = who },
    hearts(villagerId) {
      const at = placeOf({ kind: 'villager', id: villagerId })
      if (at) for (let index = 0; index < 5; index += 1) toss('heart', { x: at.x + (random() - 0.5) * 16, y: at.y - 26 - random() * 6 }, { x: (random() - 0.5) * 16, y: -20 - random() * 16 }, 1.1 + random() * 0.6)
    },
    coins(from, to, count, landed) {
      const at = from === 'hero' ? hero : placeOf(from)
      // While the village is off screen they wait, and fly once it is looked at again.
      if (!at || still) { for (let index = 0; index < count; index += 1) landed(); return }
      const box = canvas.getBoundingClientRect()
      const start = { x: at.x, y: at.y - 20 }
      const end = { x: (to.left + to.width / 2 - box.left) * ratio, y: (to.top + to.height / 2 - box.top) * ratio }
      for (let index = 0; index < count; index += 1) {
        const turn = (index / count) * Math.PI * 2 + random()
        const reach = 14 + random() * 16
        flights.push({ kind: 'coin', from: start, over: { x: start.x + Math.cos(turn) * reach, y: start.y + Math.sin(turn) * reach * 0.6 - reach * 0.8 }, to: end, wait: index * 0.055, age: 0, span: 0.85, landed })
      }
    },
    pin(target, element) {
      pins.set(keyOf(target), element, () => target.kind === 'villager' ? placeOf(target) : scenery?.signs.get(target.id))
    },
    pinHero(element) {
      pins.set(HERO, element, () => {
        const other = company && placeOf(company)
        return { x: hero.x, y: hero.y, leans: other && other.x < hero.x ? 'right' : 'left' }
      })
    },
    dispose() {
      active = false
      run()
      document.removeEventListener('visibilitychange', run)
      window.removeEventListener('blur', onBlur)
      window.removeEventListener('focus', onFocus)
      window.removeEventListener('pointerdown', onFocus, true)
      pins.clear()
    },
  }
  return engine
}
