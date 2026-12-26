import type { Atlas } from '../../../domain/world/atlas'
import { darkness, sunHeight, sunOverhead, type SunPosition } from '../../../domain/world/sun'
import { edgeOf, toCanvas } from '../art/canvas'
import { WALK_FRAMES } from '../art/people'
import type { RampName } from '../art/palette'
import { NOTHING_COVERED, type Covered } from '../covered'
import { LEAN, REST, approach, fitStage, nearestTurn, newOrbit, over, steady, type Orbit, type Stage } from './orbit'
import { FLAG_FRAMES, GROWING, flag, hamlet, ornamentArt, placeOrnaments, project, type Ornament } from './ornaments'
import type { Planet, PlanetView } from './planet'
import { HORIZON, createGlobeView, type Standing } from './view'

/** Runs the globe: turning it by hand, flying to a place, and what stands on it.
 * React decides what is chosen and what that opens; this moves it. */

export interface Place {
  id: string
  lat: number
  lon: number
  cloth: RampName
  /** The learner can go here; every other place is only named when asked about. */
  open: boolean
  /** Set once the learner has a village here. */
  settled: { level: number; wall: RampName; roof: RampName } | null
  /** How far around it the brambles have let go, in degrees; 0 where they have not. */
  clearing: number
}

export interface GlobeEvents {
  /** The pointer rests on a place, or on none any more. */
  over: (id: string | null) => void
  /** A place was pressed, or the bare planet was. */
  pressed: (id: string | null) => void
}

export interface GlobeEngine {
  resize: () => void
  setActive: (active: boolean) => void
  setStill: (still: boolean) => void
  setClock: (at: Date) => void
  setPlaces: (places: readonly Place[]) => void
  /** Hang over a place. `from: 'ground'` pulls back up from it, as when leaving a village. */
  start: (place: { lat: number; lon: number }, from: 'orbit' | 'ground', settle: boolean) => void
  /** Fly to a place and ring it, or pull back when nothing is chosen any more. */
  choose: (id: string | null) => void
  /** How much of the scene a panel hides, in CSS pixels. */
  cover: (covered: Covered) => void
  /** Pick a place out while a control elsewhere is pointed at. */
  point: (id: string | null) => void
  /** Fall towards a place; whatever covers the view hides the landing. */
  dive: (id: string) => void
  /** The world before there were any brambles, seen low over its edge, with somebody walking along
   * it. `from` is where they will come from. */
  remember: (from: { lat: number; lon: number }, wanderer: HTMLCanvasElement) => void
  /** They come, over all of it within so many seconds, while the view rises. `done` once they have it. */
  overrun: (seconds: number, done: () => void) => void
  turn: (east: number, north: number) => void
  lean: (factor: number) => void
  pin: (id: string, element: HTMLElement | null) => void
  dispose: () => void
}

interface Tag { element: HTMLElement; width: number; height: number; shown: boolean; placed: string }
interface Ship extends Ornament { art: readonly HTMLCanvasElement[]; shade: number; /** The brambles have it. */ wild: boolean }

const DEGREES = 180 / Math.PI
const REACH = 30
const TAP = 6
/** How long the globe is left alone before it starts to turn by itself. */
const IDLE = 2.2
/** The world before the brambles: how close it is, how far down the scene its edge lies, how fast it
 * turns in degrees a second, and how many steps a second somebody takes on it. */
const BEFORE = { close: 1.7, edge: 0.46, turn: 4, steps: 5 }
/** Cap active rendering at ~60fps (prevents 2-4x waste on 120-240Hz monitors)
 * and throttle idle auto-sway/twinkling to ~20fps. */
const ACTIVE_FRAME_MS = 15
const IDLE_FRAME_MS = 48

export function createGlobeEngine({ canvas, atlas, planet, events, bars }: {
  canvas: HTMLCanvasElement
  atlas: Atlas
  planet: Planet
  events: GlobeEvents
  /** CSS pixels always taken along the top and the foot of the scene. */
  bars: () => { head: number; foot: number }
}): GlobeEngine {
  const view = createGlobeView(canvas, planet)
  const tags = new Map<string, Tag>()
  const pointers = new Map<number, { x: number; y: number }>()
  const flags = new Map<RampName, readonly HTMLCanvasElement[]>()
  const cottages = new Map<string, HTMLCanvasElement>()

  let stage: Stage = { zoom: 1, width: 1, height: 1, radius: 1, cx: 0.5, cy: 0.5 }
  let ratio = 1
  let orbit = newOrbit(20, 0)
  let speed: Orbit = { ...REST }
  let goal: Orbit | null = null
  let rate = 5
  /** Where the globe sways around; it turns all the way when there is nowhere to stay near. */
  let home: number | null = null
  let started = orbit.lon
  let places: readonly Place[] = []
  let dark = new Map<string, boolean>()
  let ships: Ship[] = []
  let brambles: readonly HTMLCanvasElement[] = []
  /** The clearings the planet was last painted with. */
  let cleared = ''
  let sun: SunPosition = { lat: 0, lon: 0 }
  let at = new Date(0)
  let chosen: { id: string; since: number } | null = null
  let hovered: string | null = null
  let pointed: string | null = null
  let covered: Covered = NOTHING_COVERED
  /** Heights of the rows along the top and the bottom. */
  let edges = { head: 0, foot: 0 }
  let still = false
  let active = false
  let focused = true
  let request = 0
  let before = 0
  let lastDraw = 0
  let clock = 0
  let idle = 0
  let swing = 0
  let sortDue = 0
  let travelled = 0
  let movedAt = 0
  let spread = 0
  let stale = true
  /** How far the brambles have come. Until they set off there is no telling how long they take. */
  let coming: { grow: (share: number) => (lat: number, lon: number) => boolean; from: { lat: number; lon: number }; share: number; painted: number; seconds: number | null; done: () => void } | null = null
  let wanderer: HTMLCanvasElement | null = null

  const css = () => stage.zoom / ratio
  const planetView = (): PlanetView => ({ lat: orbit.lat, lon: orbit.lon, radius: stage.radius * orbit.close, cx: stage.cx + orbit.dx, cy: stage.cy + orbit.dy })
  const find = (id: string | null) => id === null ? undefined : places.find(place => place.id === id)

  function shadeEverything(): void {
    sun = sunOverhead(at)
    for (const ship of ships) { const dim = darkness(sunHeight(ship.lat, ship.lon, at)); ship.shade = dim > 0.8 ? 2 : dim > 0.3 ? 1 : 0 }
    dark = new Map(places.map(place => [place.id, darkness(sunHeight(place.lat, place.lon, at)) > 0.5]))
    stale = true
  }

  function artOf(place: Place, step: number): HTMLCanvasElement {
    if (place.settled) {
      const { wall, roof, level } = place.settled
      const key = `${wall}:${roof}:${Math.min(3, level)}:${dark.get(place.id)}`
      const known = cottages.get(key) ?? toCanvas(hamlet(wall, roof, level, dark.get(place.id) ?? false))
      cottages.set(key, known)
      return known
    }
    const waving = flags.get(place.cloth) ?? Array.from({ length: FLAG_FRAMES }, (_, frame) => toCanvas(flag(place.cloth, frame)))
    flags.set(place.cloth, waving)
    return waving[step % FLAG_FRAMES]
  }

  function step(seconds: number): void {
    clock += seconds
    if (coming?.seconds === null) { if (!still) orbit.lon += seconds * BEFORE.turn } else if (coming) comeOver(coming, coming.seconds, seconds)
    const free = pointers.size === 0
    if (goal && free) {
      if (still) { Object.assign(orbit, goal); goal = null; stale = true } else if (!approach(orbit, speed, goal, rate, seconds)) goal = null
      idle = 0
    } else if (free) {
      const coasting = Math.abs(speed.lon) + Math.abs(speed.lat) > 0.6
      if (coasting) {
        orbit.lon += speed.lon * seconds
        orbit.lat = steady(orbit.lat + speed.lat * seconds)
        const fade = Math.exp(-3 * seconds)
        speed.lon *= fade
        speed.lat *= fade
        idle = 0
        stale = true
      } else if (!still && !chosen && hovered === null && pointed === null) {
        idle += seconds
        if (idle > IDLE) {
          // Sway around home, or keep turning; either way it gathers pace slowly.
          const pace = Math.min(1, (idle - IDLE) / 2.5)
          swing += seconds * pace
          orbit.lon += (home === null ? 2.4 : 2.6 * Math.cos(swing * 0.16)) * pace * seconds
        }
      }
    }
    if (chosen) chosen.since += seconds
    if ((sortDue -= seconds) <= 0) { sortDue = 0.12; arrange() }
  }

  function takeOver(has: (lat: number, lon: number) => boolean): void {
    for (const ship of ships) ship.wild = GROWING.has(ship.kind) && has(ship.lat, ship.lon)
    stale = true
  }

  function comeOver(now: NonNullable<typeof coming>, takes: number, seconds: number): void {
    now.share = still ? 1 : Math.min(1, now.share + seconds / takes)
    // Often enough to look like growing, and seldom enough to cost nothing.
    if (now.share < 1 && now.share - now.painted < 0.012) return
    now.painted = now.share
    // Slow at first, and then everywhere at once.
    takeOver(now.grow(now.share ** 1.5))
    if (now.share === 1) { coming = null; now.done() }
  }

  /** Where the middle of the planet has to be for its edge to lie low in the scene. */
  const lowered = () => stage.height * BEFORE.edge + stage.radius * BEFORE.close - stage.cy

  function render(): void {
    const seen = planetView()
    const wave = still ? 0 : Math.floor(clock * 6)
    const picked = pointed ?? hovered
    const standing: Standing[] = ships.map((ship, index) => {
      const afloat = ship.kind === 'boat' || ship.kind === 'whale' || ship.kind === 'berg'
      return { lat: ship.lat, lon: ship.lon, art: (ship.wild ? brambles : ship.art)[ship.shade], lift: afloat && !still ? Math.sin(clock * 1.4 + index) * 0.7 - 0.7 : 0 }
    })
    for (const [index, place] of places.entries()) standing.push({ lat: place.lat, lon: place.lon, art: artOf(place, wave + index), picked: place.id === picked || place.id === chosen?.id, chosen: place.id === chosen?.id ? chosen.since : null })
    const setOut = coming?.seconds === null && !still
    view.draw({ stage, view: seen, sun, clock, turned: orbit.lon - started, still, standing, wanderer: wanderer && { sheet: wanderer, heading: setOut ? 'right' : 'down', frame: setOut ? Math.floor(clock * BEFORE.steps) % WALK_FRAMES : 0 } })
    for (const [id, tag] of tags) {
      const place = find(id)
      if (!tag.shown || !place) continue
      const spot = project(place.lat, place.lon, seen)
      const rise = artOf(place, 0).height + 3
      const placed = `translate3d(${Math.round(spot.x * css())}px, ${Math.round((spot.y - rise) * css())}px, 0) translate(-50%, -100%)`
      if (placed !== tag.placed) { tag.placed = placed; tag.element.style.transform = placed }
    }
    stale = false
  }

  /** Name as many places as fit without covering each other: what the learner is
   * looking at first, then their own villages, then wherever else they can go, and
   * the rest once there is room. */
  function arrange(): void {
    const seen = planetView()
    const free = { left: covered.left, right: canvas.clientWidth - covered.right, top: edges.head, bottom: canvas.clientHeight - Math.max(edges.foot, covered.bottom) }
    const claims: { left: number; right: number; top: number; bottom: number }[] = []
    const picked = pointed ?? hovered
    const order = (place: Place) => place.id === picked ? 0 : place.id === chosen?.id ? 1 : place.settled ? 2 : place.open ? 3 : tags.get(place.id)?.shown ? 4 : 5
    for (const place of [...places].sort((a, b) => order(a) - order(b))) {
      const tag = tags.get(place.id)
      if (!tag) continue
      const spot = project(place.lat, place.lon, seen)
      const x = spot.x * css()
      const y = (spot.y - artOf(place, 0).height - 3) * css()
      const claim = { left: x - tag.width / 2 - 4, right: x + tag.width / 2 + 4, top: y - tag.height - 4, bottom: y + 2 }
      const wanted = order(place) < 4 || orbit.close > 1.35
      const clear = claims.every(other => claim.right < other.left || claim.left > other.right || claim.bottom < other.top || claim.top > other.bottom)
        // Never half under a menu. What the learner points at is named wherever it is.
        && (order(place) === 0 || (claim.left > free.left && claim.right < free.right && claim.top > free.top && claim.bottom < free.bottom))
      const shown = wanted && spot.depth > HORIZON + 0.1 && clear && orbit.close < LEAN.most + 0.4
      if (shown) claims.push(claim)
      if (shown === tag.shown) continue
      tag.shown = shown
      tag.element.toggleAttribute('data-shown', shown)
      stale = true
    }
  }

  function isBusy(): boolean {
    // At the beginning somebody walks on it, and then the brambles come.
    const beginning = coming !== null && (!still || coming.seconds !== null)
    return beginning || pointers.size > 0 || goal !== null || Math.abs(speed.lon) + Math.abs(speed.lat) > 0.6 || stale
  }

  function tick(now: number): void {
    const busy = isBusy()
    if (still && !busy) { request = 0; return }
    request = requestAnimationFrame(tick)
    const minGap = busy ? ACTIVE_FRAME_MS : IDLE_FRAME_MS
    if (lastDraw > 0 && now - lastDraw < minGap) return
    const seconds = Math.max(0, Math.min(0.1, (now - before) / 1000))
    before = now
    lastDraw = now
    const waiting = goal !== null
    step(seconds)
    // Standing still, the globe is only drawn again when something about it changed.
    if (!still || stale || waiting) render()
    if (still && !isBusy() && request !== 0) { cancelAnimationFrame(request); request = 0 }
  }

  function run(): void {
    const running = active && ships.length > 0 && !document.hidden && focused && (!still || isBusy())
    if (running && request === 0) { before = performance.now(); lastDraw = 0; request = requestAnimationFrame(tick) }
    if (!running && request !== 0) { cancelAnimationFrame(request); request = 0 }
  }

  const onBlur = () => { focused = false; pointers.clear(); run() }
  const onFocus = () => { focused = true; run() }

  function placeAt(clientX: number, clientY: number): string | null {
    const box = canvas.getBoundingClientRect()
    const seen = planetView()
    let best: string | null = null
    let least = REACH
    for (const place of places) {
      const spot = project(place.lat, place.lon, seen)
      if (spot.depth <= HORIZON) continue
      // Aim for the middle of the drawing rather than the ground under it.
      const away = Math.hypot(clientX - box.left - spot.x * css(), clientY - box.top - (spot.y - 7) * css())
      if (away < least) { least = away; best = place.id }
    }
    return best
  }

  function rest(id: string | null): void {
    if (id === hovered) return
    hovered = id
    stale = true
    canvas.style.cursor = id === null ? 'grab' : 'pointer'
    events.over(id)
    arrange()
    run()
  }

  const spreadOf = () => { const [a, b] = [...pointers.values()]; return Math.hypot(a.x - b.x, a.y - b.y) }
  const listeners: { [K in keyof HTMLElementEventMap]?: (event: HTMLElementEventMap[K]) => void } = {
    pointerdown(event) {
      canvas.setPointerCapture?.(event.pointerId)
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY })
      if (pointers.size === 1) { travelled = 0; movedAt = event.timeStamp }
      if (pointers.size === 2) spread = spreadOf()
      speed = { ...REST }
      idle = 0
    },
    pointermove(event) {
      const last = pointers.get(event.pointerId)
      if (!last) { if (event.pointerType !== 'touch') rest(placeAt(event.clientX, event.clientY)); return }
      const [dx, dy] = [event.clientX - last.x, event.clientY - last.y]
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY })
      travelled += Math.hypot(dx, dy)
      if (travelled < TAP) return
      goal = null
      stale = true
      const share = 1 / pointers.size
      const turn = (DEGREES * share) / (stage.radius * orbit.close * css())
      const east = (-dx * turn) / Math.max(0.35, Math.cos(orbit.lat / DEGREES))
      const north = dy * turn
      orbit.lon += east
      orbit.lat = steady(orbit.lat + north)
      // Remember the throw, smoothed over the last few moves.
      const seconds = Math.max(0.004, Math.min(0.05, (event.timeStamp - movedAt) / 1000))
      movedAt = event.timeStamp
      speed.lon = speed.lon * 0.6 + (east / seconds) * 0.4
      speed.lat = speed.lat * 0.6 + (north / seconds) * 0.4
      if (pointers.size === 2) { const now = spreadOf(); if (spread > 0) orbit.close = Math.max(LEAN.rest, Math.min(LEAN.most, orbit.close * (now / spread))); spread = now }
      rest(null)
      run()
    },
    pointerup(event) {
      const known = pointers.delete(event.pointerId)
      // Held for a moment before letting go, it was set down rather than thrown.
      if (still || event.timeStamp - movedAt > 90) speed = { ...REST }
      if (known && pointers.size === 0 && travelled < TAP) events.pressed(placeAt(event.clientX, event.clientY))
    },
    pointercancel(event) { pointers.delete(event.pointerId); speed = { ...REST } },
    pointerleave(event) { if (!pointers.has(event.pointerId)) rest(null) },
    wheel(event) { event.preventDefault(); engine.lean(Math.exp(-event.deltaY * 0.0014)) },
  }
  for (const [kind, listen] of Object.entries(listeners)) canvas.addEventListener(kind, listen as EventListener, { passive: false })
  document.addEventListener('visibilitychange', run)
  window.addEventListener('blur', onBlur)
  window.addEventListener('focus', onFocus)
  // A press only ever comes to a window in front, also where nobody says that it is there again.
  window.addEventListener('pointerdown', onFocus, true)

  const aimAt = (place: Place, close: number) => over(place, orbit, close, covered, stage, ratio)

  const engine: GlobeEngine = {
    resize() {
      // Behind another page the scene measures nothing. It keeps the size it had.
      if (canvas.clientWidth === 0 || canvas.clientHeight === 0) return
      ratio = window.devicePixelRatio || 1
      edges = bars()
      stage = fitStage({ width: canvas.clientWidth, height: canvas.clientHeight }, ratio, edges.head, edges.foot)
      view.resize(stage, Math.max(1, Math.round(canvas.clientWidth * ratio)), Math.max(1, Math.round(canvas.clientHeight * ratio)))
      for (const tag of tags.values()) { tag.width = tag.element.offsetWidth; tag.height = tag.element.offsetHeight; tag.placed = '' }
      const place = find(chosen?.id ?? null)
      // On its way there it keeps going, to where the place is now. At rest it holds on to it.
      if (place && goal) goal = aimAt(place, goal.close)
      else if (place) orbit = aimAt(place, orbit.close)
      if (coming?.seconds === null) orbit.dy = lowered()
      arrange()
      // Resizing clears the canvas, so fill it again before anybody sees.
      if (ships.length > 0) render()
    },
    setActive(next) { active = next; pointers.clear(); run() },
    setStill(next) { still = next; stale = true; run() },
    setClock(now) { at = now; shadeEverything(); run() },
    setPlaces(next) {
      places = next
      if (ships.length === 0) {
        const art = ornamentArt()
        ships = placeOrnaments(atlas, next).map(ornament => ({ ...ornament, art: art[ornament.kind].map(toCanvas), shade: 0, wild: false }))
        brambles = art.bramble.map(toCanvas)
      }
      const clearings = next.filter(({ clearing }) => clearing > 0).map(({ lat, lon, clearing }) => ({ lat, lon, reach: clearing }))
      const key = JSON.stringify(clearings)
      if (key !== cleared) {
        cleared = key
        takeOver(planet.overgrow(clearings))
      }
      // Outlines are made ahead of time, so the first hover does not hitch.
      for (const place of next) edgeOf(artOf(place, 0))
      shadeEverything()
      run()
    },
    start(place, from, settle) {
      orbit = newOrbit(steady(place.lat), place.lon, from === 'ground' && !still ? LEAN.landing * 0.8 : LEAN.rest)
      speed = { ...REST }
      goal = from === 'ground' && !still ? newOrbit(steady(place.lat), place.lon) : null
      rate = 3.4
      home = settle ? place.lon : null
      started = place.lon
      chosen = null
      swing = 0
      idle = 0
      stale = true
      run()
    },
    choose(id) {
      const place = find(id)
      if (!place) {
        if (!chosen) return
        chosen = null
        covered = NOTHING_COVERED
        rate = 4
        goal = { ...newOrbit(orbit.lat, orbit.lon) }
      } else if (chosen?.id !== place.id) {
        chosen = { id: place.id, since: 0 }
        home = place.lon
        rate = 4
        // As close as the learner has come by themselves, not as it is while still rising.
        goal = aimAt(place, Math.max(LEAN.place, goal?.close ?? orbit.close))
      }
      stale = true
      arrange()
      run()
    },
    cover(next) {
      covered = next
      const place = find(chosen?.id ?? null)
      if (place) { goal = aimAt(place, goal?.close ?? orbit.close); rate = 4 }
      stale = true
      arrange()
      run()
    },
    point(id) { if (id === pointed) return; pointed = id; stale = true; arrange(); run() },
    dive(id) {
      const place = find(id)
      if (!place) return
      chosen = null
      covered = NOTHING_COVERED
      rate = 4.6
      goal = still ? null : { ...newOrbit(steady(place.lat), nearestTurn(orbit.lon, place.lon), LEAN.landing) }
      stale = true
      arrange()
      run()
    },
    remember(from, somebody) {
      const grow = planet.overrun(from)
      coming = { grow, from, share: 0, painted: 0, seconds: null, done() {} }
      takeOver(grow(0))
      cleared = ''
      wanderer = somebody
      orbit = { ...newOrbit(steady(from.lat - 8), from.lon - 32, BEFORE.close), dy: lowered() }
      started = orbit.lon
      goal = null
      home = null
      run()
    },
    overrun(seconds, done) {
      if (!coming) return
      Object.assign(coming, { seconds, done })
      const { lat, lon } = coming.from
      home = nearestTurn(orbit.lon, lon - 16)
      goal = newOrbit(steady(lat - 8), home)
      // As long as they take, so that nothing has come to rest before they have it all.
      rate = 5 / seconds
      stale = true
      run()
    },
    turn(east, north) {
      goal = { ...(goal ?? orbit), lon: (goal ?? orbit).lon + east / orbit.close, lat: steady((goal ?? orbit).lat + north / orbit.close) }
      rate = 9
      run()
    },
    lean(factor) {
      goal = { ...(goal ?? orbit), close: Math.max(LEAN.rest, Math.min(LEAN.most, (goal ?? orbit).close * factor)) }
      rate = 9
      run()
    },
    pin(id, element) {
      if (!element) { tags.delete(id); return }
      tags.set(id, { element, width: element.offsetWidth, height: element.offsetHeight, shown: element.hasAttribute('data-shown'), placed: '' })
    },
    dispose() {
      active = false
      run()
      for (const [kind, listen] of Object.entries(listeners)) canvas.removeEventListener(kind, listen as EventListener)
      document.removeEventListener('visibilitychange', run)
      window.removeEventListener('blur', onBlur)
      window.removeEventListener('focus', onFocus)
      window.removeEventListener('pointerdown', onFocus, true)
      tags.clear()
    },
  }
  return engine
}
