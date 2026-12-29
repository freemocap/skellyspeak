import { cellAt, type Globe } from '../../../domain/world/globe-grid'
import { DEG, KINDS, KM, RAD, kmTo, turned, type At } from '../../../domain/world/land'
import { everybodyAt } from '../../../domain/world/spoken-there'
import { heardAt, homeOf, reachOf } from '../../../domain/world/tongues'
import { headingFor } from '../../../domain/world/walker'
import { countsFor } from '../../../platform/diagnostics/resources'
import type { SkellyNetSnapshot } from '../../../state/world/board'
import { FIRST_LAYERS, type EarthView } from '../../../state/world/sky'
import { SkellyNetPainter } from './network-painter'
import { bytesIn, css, cssFrom, letGo } from '../art/canvas'
import { PLAIN } from '../art/cityscape'
import { color, type Color } from '../art/palette'
import type { Facing } from '../art/people'
import { namedIn, pointedAt, type Named, type Outlook } from '../art/sky'
import {
  GROUND_COMES,
  NOTHING,
  PICTURES_GROW,
  PLACES_COME,
  ROUND,
  THINGS_COME,
  baseScale,
  closest,
  farthest,
  geoAt,
  globeGrain,
  isFlat,
  landingScale,
  measureViewport,
  nearness,
  nextZoomStop,
  outOfPicture,
  pinPoint,
  projectPoint,
  restingZoom,
  sharpness,
  isWhole,
  turnAlong,
  zoomMeter,
  type Camera,
  type Covered,
  type Viewport,
} from './camera'
import { planFlight, stepFlight, type Flight } from './flight'
import { GlobePainter } from './globe-painter'
import { ahead, isAfloat, layOver, paceFrom, setOff, stepJourney, untilSeen, whereabouts, type Journey } from './journey'
import { getMarks, looksOf, looksReady } from './marks'
import { clamp, coming, glide, soft, wheelTurn } from './motion'
import { PH, PW, T, isWater, offPage, onPage, pageBytes, pageNear, type Page, type PageAt } from './page'
import { createPageClient, type PageClient } from './page-worker'
import { writePlaceNames, type PlaceName } from './place-names'
import { Presence, extentOf, type Shown } from './presence'
import { ROOMY, RingScene, Stage, sceneOfPage, shadeOf, type Actor, type Light } from './ring-painter'
import { writeSkyNames } from './sky-names'
import { inOneLine, writeNames, type Called } from './tongue-names'
import { OverlandWorld, citySize, isStation, type OverlandSpot, whereIs } from './state'
import { trailOver } from './trail'
import { Traveller } from './traveller'

/** Runs the continuous globe-to-overland canvas: one camera, background page painting,
 * ring halos, Skelly on foot and by boat, place names, tooltips, and automatic idle sleep.
 *
 * Caps draws at 60 fps and stops scheduling animation frames once the map has settled
 * and been untouched, so an idle view costs next to nothing. */

export interface HeroState extends At {
  face: Facing
  left: boolean
  /** He is in his boat, or about to hop into it. */
  afloat: boolean
  /** The place that he is on his way to. */
  to: OverlandSpot | null
}

/** What the map says by itself, in the language of the app. */
export interface OverlandWords {
  water: string
  onceMore: string
  /** What a place is called. */
  named: (spot: OverlandSpot) => string
  /** What it is called to go in there. */
  enter: (spot: OverlandSpot) => string
  /** What is spoken where people of all countries work together. */
  everybody: string
  /** What to call a language, by its code and by what its speakers call it. */
  tongue: (code: string, own: string) => Called
  /** What a planet, a star or a constellation is called. */
  inTheSky: (thing: Named) => string
}

/** From where one looks at the world right now. */
export interface Looking {
  /** From as far away as one can get, 0, to as close, 1. */
  meter: number
  /** Skelly stays in the middle. */
  follow: boolean
  /** The globe can be seen as one. */
  far: boolean
  /** It has not become the map yet that one walks on. */
  above: boolean
  /** All of the globe is to be seen, and as large as it can be. */
  whole: boolean
}

export interface OverlandCallbacks {
  onSelect: (spot: OverlandSpot | null) => void
  onEnter: (at: At, spot: OverlandSpot | null) => void
  onZoomChange: (now: Looking) => void
  onNews: (text: string) => void
  onTooltip: (tip: { text: string; x: number; y: number } | null) => void
}

/** A language that glows on the globe, in its color. */
export interface Glowing { code: string; ink: Color }

export interface OverlandEngine {
  readonly eye: Camera
  readonly hero: HeroState
  resize: () => void
  setActive: (active: boolean) => void
  setStill: (still: boolean) => void
  syncWorld: (quick?: boolean) => void
  select: (spot: OverlandSpot | null) => void
  flyTo: (to: At, scale: number, then?: () => void) => void
  flyHome: () => void
  flyGlobe: () => void
  zoomStep: (way: 1 | -1, px?: number, py?: number) => void
  zoomTo: (s: number, px?: number, py?: number) => void
  /** Lets languages glow wherever they are spoken, and dims the lights of all places where none of them is. */
  light: (tongues: readonly Glowing[]) => void
  /** What the globe and the sky around it show, at which moment, and in which weather. */
  view: (view: EarthView) => void
  /** Updates the SkellyNet golden-roads & sea-cable overlay on the living globe and flat overland map. */
  network: (snapshot: SkellyNetSnapshot | null) => void
  /** Temporarily previews the SkellyNet overlay while hovering the HUD toggle. */
  peekNetwork: (on: boolean) => void
  /** Turns the whole globe to where a language is at home. */
  turnTo: (code: string) => void
  /** Turns to a place, sends Skelly there and says what there is to know about it. */
  visit: (spot: OverlandSpot) => void
  /** In, wherever Skelly is. `slowly`: from far off one sees all of the way down first. */
  goIn: (spot: OverlandSpot, slowly?: boolean) => void
  /** Panels lie over so much of the map, in CSS pixels: its middle is the middle of the rest. */
  keepClear: (under: Covered) => void
  makeRoomForCard: (spot: OverlandSpot, cardRect: DOMRect) => void
  wake: () => void
  isSleeping: () => boolean
  dispose: () => void
}

/** A place on the screen: where, and how much there is of its light and of its picture. */
interface Seen extends Shown { x: number; y: number; light: number; picture: number }

interface Sheet {
  at: PageAt
  page: Page
  scene: RingScene
  used: number
}

const MIN_FRAME_MS = 1000 / 60
/** How long ambient motion (sparkles, waves, clouds) runs after the last input before sleeping. */
const IDLE_SLEEP_MS = 4500
/** Lightning goes on for a while longer, in few pictures a second. */
const DOZE_MS = 90_000
const DOZE_FRAME_MS = 125
/** How often it looks which panels lie over the map. */
const PANELS_MS = 160
/** After so many seconds it lets go of whatever nobody sees any more. */
const UNSEEN_S = 2.5

/** How far around Skelly the brambles are seen through on the map, in pixels of its art. */
const XRAY = 34
/** Up to here, by how close it is to the map one walks on, one looks at the whole world. From here on it is a part of
 * the land. */
const HOUSES = 0.3
/** From here on, by how much closer than the whole globe, there is room for a star with its points. */
const STARRY = 2.1
/** About as many brambles as are on the screen at once. From farther off one sees fewer of them, not smaller ones. */
const MOST_BRAMBLES = 34
/** On how much of the land they stand, seen from close by. */
const BRAMBLED = 0.115
/** How long a page of the map takes to come where one is waiting for it, in seconds. */
const PAGE_COMES = 0.5
/** So much time of one picture may go into drawing places that nobody has seen yet, in milliseconds. */
const DRAWING_MS = 4
/** From so far off on, by how much of the globe there is, one does not point at places any more. */
const POINTED = 0.8
/** How far from a place one may press for it, in CSS pixels: with a finger, and in the middle of the screen with the keys. */
const [FINGER, KEYS] = [26, 70]
/** How soon after the first press the second one belongs to it, in milliseconds. For as long a card that opens lets presses
 * through to the map (`.overland-card`). */
const TWICE = 320
/** So close to him on the screen, in CSS pixels, a place is where he is. */
const BESIDE = 40
/** How far he follows the trails of the map, in tiles. Anything farther he goes straight. */
const TRAILS = 60
/** How far he walks with the arrow keys, in tiles a second. */
const STROLLS = 8.25
/** How long it takes until the map keeps up with him, in seconds. */
const FOLLOWS = 0.6
/** What is not wider than this on his way, in pixels of his art, is neither land nor water to him. */
const TINY = 12
/** Whoever goes in somewhere far away has Skelly with them by the time it gets dark, in seconds. */
const HURRY = 0.55
const HIGHLIGHT_FILL = cssFrom([255, 240, 170, Math.round(0.28 * 255)])
const THREAD_OUTLINE = css(color('3a2410'))
const THREAD_CORE = css(color('ffe38a'))
const HALO_RGB = [255, 214, 120] as const
const HALO_MID_RGB = [255, 190, 80] as const
const HALO_OUT_RGB = [255, 170, 60] as const

export function createOverlandEngine({
  surface,
  canvas,
  tagsHost,
  globe,
  outlines,
  world,
  callbacks,
  words,
  coveredRects,
  initialHero,
  initialEye,
  skipIntro = false,
  whole = false,
}: {
  /** Whatever happens on the map happens in here: on its picture, or on a name that is written over it. */
  surface: HTMLElement
  canvas: HTMLCanvasElement
  tagsHost: HTMLElement
  globe: Globe
  outlines: Uint8Array
  world: OverlandWorld
  callbacks: OverlandCallbacks
  words: () => OverlandWords
  coveredRects: () => DOMRect[]
  initialHero: At
  initialEye?: Partial<Camera>
  skipIntro?: boolean
  /** Opens on the whole globe and stays there until somebody presses something. */
  whole?: boolean
}): OverlandEngine {
  const ctx = canvas.getContext('2d', { alpha: false })
  if (!ctx) {
    // Headless / jsdom test fallback: expose selection and camera controls without 2D drawing.
    const hero: HeroState = {
      lat: initialHero.lat,
      lon: initialHero.lon,
      face: 'down',
      left: false,
      afloat: false,
      to: null,
    }
    const eye: Camera = {
      lat: initialEye?.lat ?? hero.lat,
      lon: initialEye?.lon ?? hero.lon,
      s: initialEye?.s ?? 32,
    }
    let shown: OverlandSpot | null = null
    return {
      eye,
      hero,
      resize() {},
      setActive() {},
      setStill() {},
      syncWorld() {},
      select(spot) {
        shown = spot
        callbacks.onSelect(spot)
      },
      flyTo(to, scale, then) {
        eye.lat = to.lat
        eye.lon = to.lon
        eye.s = scale
        then?.()
      },
      flyHome() {
        eye.lat = hero.lat
        eye.lon = hero.lon
      },
      flyGlobe() {
        eye.s = 2
      },
      zoomStep() {},
      zoomTo(s) { eye.s = s },
      light() {},
      network() {},
      peekNetwork() {},
      view() {},
      turnTo() {},
      visit(spot) {
        hero.lat = spot.place.lat
        hero.lon = spot.place.lon
        shown = spot
        callbacks.onSelect(spot)
      },
      goIn(spot) { callbacks.onEnter(spot.place, spot) },
      keepClear() {},
      makeRoomForCard() {},
      wake() {},
      isSleeping: () => true,
      dispose() {
        void shown
      },
    }
  }
  const front: CanvasRenderingContext2D = ctx
  const globePainter = new GlobePainter(globe)
  const skellyNetPainter = new SkellyNetPainter()
  /** Where each of the languages that glow is spoken. */
  let reaches: ReadonlyMap<string, Uint8Array> = new Map()
  const stage = new Stage()
  const marks = getMarks()
  const pageClient: PageClient = createPageClient(
    globe,
    outlines,
    world.spots.map(s => ({ lat: s.place.lat, lon: s.place.lon })),
  )

  const measured = (covered = NOTHING): Viewport => {
    const [width, height] = [canvas.clientWidth || innerWidth, canvas.clientHeight || innerHeight]
    return measureViewport(width, height, sharpness(width, height, devicePixelRatio), covered)
  }
  let vp: Viewport = measured()
  canvas.width = vp.width
  canvas.height = vp.height

  const hero: HeroState = {
    lat: initialHero.lat,
    lon: initialHero.lon,
    face: 'down',
    left: false,
    afloat: false,
    to: null,
  }
  const startRegional = skipIntro && !initialEye?.s
  const eye: Camera = startRegional
    ? {
      lat: initialEye?.lat ?? hero.lat,
      lon: initialEye?.lon ?? hero.lon,
      s: landingScale(vp),
    }
    : {
      lat: initialEye?.lat ?? 12,
      lon: initialEye?.lon ?? turned(hero.lon - 40),
      s: initialEye?.s ?? vp.fit,
    }

  let active = true
  let still = false
  let clock = 0
  let follow = startRegional
  /** From 0 to 1: the map sets off softly when it begins to go with him. */
  let following = 0
  let sheet: Sheet | null = null
  let older: Sheet | null = null
  let fade = 1
  /** How much there is of a page that came while one was looking at where it belongs. */
  let arrived = 1
  const sheets = new Map<string, Sheet>()
  const asked = new Set<string>()
  /** Which places are on the screen, and how much of each. */
  const presence = new Presence(world)
  /** The places where one of the glowing languages is spoken. Null while none is chosen. */
  let glowing: ReadonlySet<OverlandSpot> | null = null
  const knots = new Map<OverlandSpot, number>()
  const placeOrder = new Map<OverlandSpot, number>()
  const orderOf = (s: OverlandSpot) => {
    const known = placeOrder.get(s)
    if (known !== undefined) return known
    const n = placeOrder.size
    placeOrder.set(s, n)
    return n
  }

  let flight: Flight | null = null
  let wish: { s: number; px: number; py: number; at: At | null } | null = null
  /** How fast the zoom is on its way there. */
  let pace = 0
  let hovered: OverlandSpot | null = null
  let shown: OverlandSpot | null = null
  let globeStale = true
  let skipCounter = 0

  let rafId = 0
  let lastFrameMs = 0
  let lastActivityMs = performance.now()
  let needsDraw = true
  let disposed = false

  const looks = (s: OverlandSpot) => looksOf({ id: s.place.id, lat: s.place.lat, lon: s.place.lon, icon: s.place.icon, isFlag: s.camp !== null, size: s.place.drawn ?? citySize(s.place), look: s.place.look ?? PLAIN, land: landUnder(s) }, orderOf(s))
  const landUnder = ({ place }: OverlandSpot) => { const { lat, lon } = whereIs(place); return KINDS[globe.ground[cellAt(lat, lon)] - 1] ?? 'temperate' }
  /** Whether one of the languages that glow is spoken there. */
  const lit = (s: OverlandSpot) => glowing === null || glowing.has(s)
  const landOnGlobe = (at: At) => globe.ground[cellAt(at.lat, at.lon)] > 0
  const base = () => baseScale(vp)
  const flat = () => isFlat(vp, eye.s, sheet !== null)
  const plane = () => sheet?.at ?? pageNear(eye.lat, eye.lon)
  const placeTile = (at: PageAt, s: OverlandSpot) => {
    const p = onPage(at, s.place.lat, s.place.lon)
    return { x: Math.floor(p.x) + 0.5, y: Math.floor(p.y) + 1 }
  }
  const seen = (at: At) => projectPoint(vp, eye, sheet?.at ?? null, at)
  const stood = (s: OverlandSpot) => {
    if (!flat()) return seen(s.place)
    const p = plane()
    const c = onPage(p, eye.lat, eye.lon)
    const q = placeTile(p, s)
    return { x: vp.cx + (q.x - c.x) * eye.s, y: vp.cy + (q.y - c.y) * eye.s, front: 1 }
  }

  const lights = (): Light[] =>
    world.rings.map(r => ({
      power: world.fresh(r),
      flare: r.flare,
      dry: clamp(Math.floor((0.7 - world.fresh(r)) / 0.7 * 4), 0, 3),
    }))

  function layOn(on: Sheet, quick = false): void {
    const list = world.spots
      .filter(s => s.r > 0 || s.goal > 0)
      .map(s => ({ ...placeTile(on.at, s), r: s.r, ring: Math.max(0, world.rings.indexOf(s.ring!)) }))
      .filter(d => d.x > -24 && d.y > -24 && d.x < PW + 24 && d.y < PH + 24)
    for (const s of world.spots) {
      if (s.camp !== null && world.look(s) === 'free') {
        const p = placeTile(on.at, s)
        if (p.x > 0 && p.y > 0 && p.x < PW && p.y < PH) on.scene.clear(p.x, p.y, 1.7)
      }
    }
    on.scene.lay(list, lights(), quick)
  }

  function layGlobe(): void {
    globePainter.lay(
      world.spots
        .filter(s => s.r > 0)
        .map(s => ({
          lat: s.place.lat,
          lon: s.place.lon,
          r: s.r,
          power: world.fresh(s.ring),
          flare: s.ring?.flare ?? 0,
        })),
    )
  }

  function want(at: PageAt): void {
    if (sheets.has(at.key) || asked.has(at.key) || disposed) return
    asked.add(at.key)
    void pageClient.request(at.row, at.col).then(page => {
      asked.delete(at.key)
      if (!page || disposed) return
      const localPlaces = world.near(at, 1700).map(s => {
        const p = onPage(at, s.place.lat, s.place.lon)
        return { x: Math.floor(p.x) + 0.5, y: Math.floor(p.y) + 1, wide: s.camp !== null ? 0 : extentOf(s)[0] / 2 / T }
      })
      const scene = sceneOfPage(page, localPlaces)
      const built: Sheet = { at, page, scene, used: performance.now() }
      sheets.set(at.key, built)
      keepPages(2, built)
      layOn(built, true)
      wake()
    })
  }

  /** Lets go of the pages that were looked at longest ago, but for so many, the ones that are to be seen, and `next`. */
  function keepPages(most: number, next: Sheet | null = null): void {
    for (const { at } of [...sheets.values()].filter(one => one !== sheet && one !== older && one !== next).sort((a, b) => a.used - b.used)) if (sheets.size > most) sheets.delete(at.key)
  }

  /** Where somebody who comes closer is going to be once they are down on the map, or nowhere while they do not. */
  function heading(): At | null {
    const closer = wish ? wish.s > eye.s * 1.05 : pinch !== null, to = wish ? wish.at : pinch?.at ?? null, left = eye.s / base()
    if (!closer || left > 1) return null
    return to ? { lat: to.lat + (eye.lat - to.lat) * left, lon: turned(to.lon + turned(eye.lon - to.lon) * left) } : eye
  }
  function turnPages(): void {
    // A page takes a second. Whoever is on their way down finds it there.
    const next = eye.s > base() * 0.1 ? heading() : null
    if (next) want(pageNear(next.lat, next.lon))
    if (eye.s < base() * 0.3 && !flight) return
    const at = pageNear(eye.lat, eye.lon)
    const on = sheet && onPage(sheet.at, eye.lat, eye.lon)
    const inside = on && Math.abs(on.x - PW / 2) < 24 && Math.abs(on.y - PH / 2) < 33
    if (sheet && (sheet.at.key === at.key || inside)) {
      sheet.used = performance.now()
      return
    }
    if (eye.s > base() * 0.3 && !next) want(at)
    const page = sheets.get(at.key)
    if (page) {
      older = sheet && on && on.x > 0 && on.y > 0 && on.x < PW && on.y < PH && eye.s > base() * 0.7 ? sheet : null
      fade = older ? 0 : 1
      // Nobody has seen the land up to here but from above.
      if (!sheet) arrived = still || eye.s < base() * GROUND_COMES[0] ? 1 : 0
      sheet = page
      page.used = performance.now()
      layOn(page, true)
    } else if (on && (on.x < 0 || on.y < 0 || on.x > PW || on.y > PH)) {
      sheet = null
    }
  }

  function syncWorld(quick = false): void {
    if (quick) {
      for (const s of world.spots) s.r = s.goal
      knots.clear()
    }
    presence.again()
    if (sheet) layOn(sheet, quick)
    layGlobe()
    globeStale = false
    wake()
  }

  // --- Skelly on his way ---
  let journey: Journey | null = null
  /** How close somebody was when the land and the water on his way were looked at. */
  let planned = 0
  /** The place that he is at. */
  let there: OverlandSpot | null = null
  /** Somebody has pressed the name of a place, so he goes in as soon as he is there. */
  let entering: OverlandSpot | null = null
  /** Nobody has moved the map since he was sent off, so it keeps him in the picture. */
  let attended = false
  /** Whether he has been in the picture since then, and whether the globe turns so that he stays there. */
  let [watched, turning] = [false, false]
  /** Whether there is water at a spot, by what is drawn there. */
  function isWet(at: At): boolean {
    const p = flat() && sheet ? onPage(sheet.at, at.lat, at.lon) : null
    return p && openTile(p.x, p.y) ? isWater(sheet!.page, p.x, p.y) : globePainter.isWater(at)
  }
  /** Where he stands when he is at a place: beside its houses, or before them where they are many, and his feet are as low
   * as they are. It is the side that he comes from if there is land, and only beside a small island he stays in his boat. */
  function besideOf(s: OverlandSpot, from: At | null = null): At {
    const on = pageNear(s.place.lat, s.place.lon), { x, y } = placeTile(on, s), side = from && onPage(on, from.lat, from.lon).x < x ? -1.9 : 1.9
    const spots = (extentOf(s)[0] / T > 2 * 1.9 ? [side, -side, 0] : [side, -side]).map(aside => offPage(on, x + aside, y + 0.1)), { lat, lon } = spots.find(landOnGlobe) ?? spots[0]
    return { lat: clamp(lat, -89.9, 89.9), lon }
  }
  /** Whether he is before the houses of a place or right beside them, `aside` tiles from them at most. */
  function standsAtIt(s: OverlandSpot, aside = 1.3): boolean {
    const on = pageNear(s.place.lat, s.place.lon), { x, y } = placeTile(on, s), h = onPage(on, hero.lat, hero.lon)
    return Math.hypot(h.x - x, h.y - y) < extentOf(s)[0] / 2 / T + aside
  }
  const atFeet = (aside?: number): OverlandSpot | null => world.near(hero, 10 * KM).filter(s => standsAtIt(s, aside)).sort((a, b) => kmTo(hero, a.place) - kmTo(hero, b.place))[0] ?? null
  // Somebody has put him where he is because of a place, so that is the one, even if the map has moved it a little.
  there = atFeet(4)
  if (there && kmTo(hero, there.place) < KM) Object.assign(hero, besideOf(there))
  hero.afloat = isWet(hero)
  const traveller = new Traveller(hero.afloat)
  /** Whether he is at a place, as anybody would say who looks at the screen. From space that is a whole country. */
  function isClose(s: OverlandSpot): boolean {
    if (s === there || standsAtIt(s)) return true
    const [he, it] = [seen(hero), stood(s)]
    return he.front > 0.05 && it.front > 0.05 && Math.hypot(he.x - it.x, he.y - it.y) < BESIDE * vp.ratio
  }
  /** Whether somebody sees him if he is at a spot, or at least his head. */
  function inSight(at: At): boolean {
    const { x, y, front } = seen(at), beyond = 20 * vp.ratio
    return front > 0.05 && x > -beyond && x < vp.width + beyond && y > 0 && y < vp.height + 3 * beyond
  }

  /** Sends him somewhere, over whatever is in between. If he is on his way already he turns from where he is. */
  function send(to: At, spot: OverlandSpot | null, within = Infinity): void {
    const goal = spot ? besideOf(spot, hero) : to, near = flat() && sheet !== null && kmTo(hero, goal) < TRAILS * KM
    // Whoever was in too much of a hurry to be seen begins anew.
    journey = setOff(hero, goal, { by: near ? trailOver(sheet!.page, hero, goal) : null, now: journey?.within === Infinity ? journey : null, within })
    lookOver(journey)
    hero.to = spot
    there = null
    // From the side one sees best how he walks and rows. Only where he goes nearly straight up or down he turns from there.
    hero.face = 'side'
    hero.left = turned(goal.lon - hero.lon) < 0
    if (still) go(0)
    wake()
  }
  /** Somebody has pressed a spot of the globe or of the map, or a place. The camera stays, and only close to the ground
   * it goes with him. */
  function direct(to: At, spot: OverlandSpot | null): void {
    attended = true
    if (spot && (spot === hero.to || spot === there)) return
    clearTimeout(introTimer)
    flight = null
    follow = flat() && inSight(hero) && (follow || !spot)
    watched = turning = false
    send(to, spot)
  }
  /** Finds the land and the water on his way, as closely as somebody sees them from here. */
  function lookOver(way: Journey): void {
    planned = eye.s
    layOver(way, isWet, Math.max(TINY * (flat() ? eye.s / T : heroGrain()) / eye.s * KM, paceFrom(nearness(vp, eye.s)) * 0.1))
  }

  function faceTo(dx: number, dy: number): void {
    const heading = headingFor(dx, dy, hero.face !== 'side' ? hero.face : hero.left ? 'left' : 'right')
    hero.left = heading === 'left'
    hero.face = heading === 'left' || heading === 'right' ? 'side' : heading
  }
  function go(dt: number): void {
    // Where he stands still he is where the ground is that is drawn there, and from close by one sees more of it.
    if (!journey) { if (!keyed()) hero.afloat = isWet(hero); return }
    if (Math.abs(Math.log(eye.s / planned)) > 0.25) lookOver(journey)
    const done = still || stepJourney(journey, dt, paceFrom(nearness(vp, eye.s)), follow ? 0 : untilSeen(journey, inSight))
    Object.assign(hero, done ? journey.to : whereabouts(journey))
    if (done) { journey = null; arrive(); return }
    hero.afloat = isAfloat(journey)
    const [from, to] = [seen(hero), seen(ahead(journey))]
    faceTo(to.x - from.x, to.y - from.y)
  }

  /** Keeps him in the picture for whoever has sent him off and looks on. Wherever he comes into it by himself, the globe
   * stands still. */
  function keepInPicture(dt: number): void {
    if (!attended || follow || flight || still || flat()) { turning = false; return }
    const later = journey ? whereabouts(journey, 0.25) : hero, soon = seen(later).front > 0 ? later : hero
    watched ||= inSight(hero)
    if (journey && watched && !turning) turning = outOfPicture(vp, eye, soon, under) > outOfPicture(vp, eye, hero, under) + vp.ratio
    if (turning) turning = turnAlong(vp, eye, soon, under, dt)
  }

  function arrive(): void {
    const to = hero.to, wanted = to !== null && to === entering
    hero.to = null
    hero.afloat = isWet(hero)
    there = to ?? atFeet()
    entering = null
    // He turns to whoever looks on. The boat stays as it lies.
    if (!hero.afloat && (to || !flat())) hero.face = 'down'
    if (attended && flat()) follow = true
    if (wanted) goIn(to)
    else wake()
  }

  const held = new Set<string>()
  const keyDir = () => ({
    x: (held.has('ArrowRight') || held.has('d') ? 1 : 0) - (held.has('ArrowLeft') || held.has('a') ? 1 : 0),
    y: (held.has('ArrowDown') || held.has('s') ? 1 : 0) - (held.has('ArrowUp') || held.has('w') ? 1 : 0),
  })
  const keyed = () => { const { x, y } = keyDir(); return x !== 0 || y !== 0 }
  /** Whether a page has a tile there. A skeleton walks on any of them, brambles or not, and rows where there is water. */
  function openTile(x: number, y: number): boolean { return x >= 0 && y >= 0 && x < PW && y < PH }

  /** The arrow keys turn the globe, as long as there is no ground to walk on. The place in the middle is the one meant. */
  function turnByKeys(k: { x: number; y: number }, dt: number): void {
    const by = 0.6 * Math.min(vp.width, vp.height) * dt / (ROUND * eye.s) / RAD
    flight = null
    follow = false
    attended = false
    eye.lon = turned(eye.lon + k.x * by / Math.max(0.2, Math.cos(eye.lat * RAD)))
    eye.lat = clamp(eye.lat - k.y * by, -84, 84)
    hovered = hit(vp.cx, vp.cy, KEYS)
    byKeys = true
  }
  /** On the map they walk him, and he forgets where he was sent. */
  function walkByKeys(dt: number): boolean {
    if (!keyed()) return false
    const k = keyDir()
    entering = null
    if (!sheet || eye.s < base() * 0.7) { turnByKeys(k, dt); return false }
    flight = null
    follow = true
    const { at } = sheet, { x, y } = onPage(at, hero.lat, hero.lon), step = STROLLS * dt / Math.hypot(k.x, k.y)
    // He is still on his way here from somewhere else.
    if (!openTile(x, y)) return false
    journey = null
    hero.to = null
    const [toX, toY] = [clamp(x + k.x * step, 0, PW - 0.01), clamp(y + k.y * step, 0, PH - 0.01)]
    Object.assign(hero, offPage(at, toX, toY))
    faceTo(k.x, k.y)
    there = atFeet()
    // Along a coast he does not hop in and out with every step: both what is under him and what is before him has to change.
    const wet = isWet(hero)
    if (wet === isWet(offPage(at, toX + k.x * 0.6, toY + k.y * 0.6))) hero.afloat = wet
    return true
  }

  function flyTo(to: At, s1: number, then?: () => void, dive = false): void {
    wish = null
    follow = false
    if (still) {
      eye.lat = clamp(to.lat, -84, 84)
      eye.lon = turned(to.lon)
      eye.s = clamp(s1, farthest(vp), closest(vp))
      if (s1 > base() * 0.6) want(pageNear(to.lat, to.lon))
      flight = null
      then?.()
      wake()
      return
    }
    pace = 0
    flight = planFlight(vp, eye, to, clamp(s1, farthest(vp), closest(vp)), then, dive)
    if (s1 > base() * 0.6) want(pageNear(to.lat, to.lon))
    wake()
  }

  function zoomTo(s: number, px = vp.cx, py = vp.cy): void {
    flight = null
    const to = clamp(s, farthest(vp), closest(vp))
    const centered = Math.hypot(px - vp.cx, py - vp.cy) < 4
    if (!centered) follow = attended = false
    if (still) {
      const pinAt = centered ? null : geoAt(vp, eye, sheet?.at ?? null, px, py)
      eye.s = to
      if (pinAt && !follow) pinPoint(vp, eye, sheet?.at ?? null, pinAt, px, py)
      wish = null
      wake()
      return
    }
    wish = { s: to, px, py, at: centered ? null : geoAt(vp, eye, sheet?.at ?? null, px, py) }
    wake()
  }

  // --- Drawing ---
  /** How large a pixel of the globe is on the map. */
  const globeGrid = () => globeGrain(vp.width, vp.height, vp.ratio)
  /** How large a pixel of the picture of a place is: as on the globe from far off, and as on the map from close by. */
  const placeGrid = (near: number) => { const P = globeGrid(); return P + (eye.s / T - P) * near }

  function actorsOn(at: PageAt, cx: number, cy: number, vw: number, vh: number): Actor[] {
    const list: Actor[] = [], close = eye.s / base(), whole = eye.s / vp.fit, here = coming(close, ...PLACES_COME)
    for (const one of presence.seen) {
      const { s, as } = one, picture = presence.picture(s) * here
      const p = placeTile(at, s)
      const x = p.x * T
      const y = p.y * T
      if (x < cx - 90 || x > cx + vw + 90 || y < cy - 60 || y > cy + vh + 90) continue
      // Where there is no room for a picture, or not yet, there is its light.
      const light = presence.light(one, close, whole) * (1 - presence.picture(s)) * here
      if (light > 0.02) {
        const art = markOf(one)
        list.push({
          y: y - 2,
          draw: (paper, ox, oy) => {
            paper.globalAlpha = light * (lit(s) ? 0.9 : 0.6)
            paper.drawImage(art, Math.round(x - ox) - (art.width >> 1), Math.round(y - oy) - art.height + 2)
            paper.globalAlpha = 1
          },
        })
      }
      if (picture <= 0.02) continue
      const seen = looks(s)
      // Somebody has told about it.
      if (s.told && as !== 'free') {
        list.push({
          y: 1e6,
          draw: (paper, ox, oy) => {
            const bob = still ? 0 : Math.round(Math.sin(clock * 3 + p.x) * 2)
            paper.globalAlpha = picture
            paper.drawImage(marks.asking, Math.round(x - ox) - 8 + (seen.w >> 1), Math.round(y - oy) - 34 + bob)
            paper.globalAlpha = 1
          },
        })
      }
      const knot = knots.get(s) ?? 0
      list.push({
        y,
        draw: (paper, ox, oy) => {
          const X = Math.round(x - ox)
          const Y = Math.round(y - oy) + Math.round((1 - picture) * 4)
          const sh = shadeOf(Math.min(52, seen.w - 4))
          paper.globalAlpha = picture
          paper.drawImage(sh, X - (sh.width >> 1) + 2, Y - (sh.height >> 1))
          const left = X - (seen.w >> 1)
          const top = Y + 6 - seen.h + 2
          if (s === hovered || s === shown) {
            paper.fillStyle = HIGHLIGHT_FILL
            paper.beginPath()
            paper.ellipse(X, Y + 1, seen.w * 0.72, seen.w * 0.34, 0, 0, Math.PI * 2)
            paper.fill()
          }
          if (as !== 'free') {
            paper.drawImage(seen.snared, left - seen.dx, top - seen.dy)
          } else {
            const frames = seen.free
            paper.drawImage(frames[still ? 0 : Math.floor(clock * 5) % frames.length], left, top)
            if (knot > 0 && s.camp === null) {
              const g = seen.going()
              paper.drawImage(g[clamp(Math.floor((1 - knot) * g.length), 0, g.length - 1)], left - seen.dx, top - seen.dy)
            }
          }
          if (s.place.capital) paper.drawImage(marks.star, X - (marks.star.width >> 1), top - marks.star.height - 1)
          paper.globalAlpha = 1
        },
      })
    }

    list.push({
      y: onPage(at, hero.lat, hero.lon).y * T,
      draw: (paper, ox, oy) => traveller.draw(paper, hero, spot => { const { x, y } = onPage(at, spot.lat, spot.lon); return { x: x * T - ox, y: y * T - oy, front: 1 } }, 1, hero),
    })
    return list
  }

  /** Where the map is drawn first when its scale lies between two whole ones: larger than it has to be, in whole pixels,
   * and then a little smaller. Otherwise its pixels would be of different sizes, and flicker as one comes closer. */
  const between = document.createElement('canvas').getContext('2d')
  /** Whether the last picture needed that. */
  let halfway = false
  function drawSheet(on: Sheet, alpha: number): void {
    const q = eye.s / T
    const whole = Math.abs(q - Math.round(q)) < 0.001
    const p = onPage(on.at, eye.lat, eye.lon)
    const left = p.x * T - vp.cx / q
    const top = p.y * T - vp.cy / q
    const cx = Math.floor(left)
    const cy = Math.floor(top)
    const vw = Math.ceil(vp.width / q) + 2
    const vh = Math.ceil(vp.height / q) + 2
    stage.fit(vw, vh)
    const h = onPage(on.at, hero.lat, hero.lon)
    const under = on.scene.covered(h.x, h.y)
    on.scene.paint(stage, cx, cy, vw, vh, still ? 0 : clock, actorsOn(on.at, cx, cy, vw, vh), {
      xray: under ? { x: h.x * T, y: h.y * T - 11, reach: XRAY } : null,
      share: clamp(MOST_BRAMBLES / (vp.width * vp.height / eye.s ** 2 * BRAMBLED), 0.2, 1),
      // Where there are people, there is light, and one can see it through the brambles.
      glows: presence.seen.flatMap(({ s, as }) => { const much = presence.picture(s); return as === 'free' || !lit(s) || much < 0.02 ? [] : [{ ...placeTile(on.at, s), wide: extentOf(s)[0] * 2 + 34, much }] }),
      standing: coming(eye.s / base(), ...THINGS_COME),
    })
    const ox = (cx - left) * q
    const oy = (cy - top) * q
    front.globalAlpha = alpha
    front.imageSmoothingEnabled = false
    halfway = !whole && q <= 4
    if (!halfway || !between) front.drawImage(stage.canvas, 0, 0, vw, vh, whole ? Math.round(ox) : ox, whole ? Math.round(oy) : oy, vw * q, vh * q)
    else {
      const up = Math.ceil(q), [w, h] = [vw * up, vh * up], had = between.canvas, [wide, tall] = [Math.max(had.width, w), Math.max(had.height, h)]
      if (wide * tall > w * h * ROOMY) { had.width = w; had.height = h } else if (wide > had.width || tall > had.height) { had.width = wide; had.height = tall }
      between.imageSmoothingEnabled = false
      between.globalCompositeOperation = 'copy'
      between.drawImage(stage.canvas, 0, 0, vw, vh, 0, 0, w, h)
      front.imageSmoothingEnabled = true
      front.drawImage(between.canvas, 0, 0, w, h, ox, oy, vw * q, vh * q)
      front.imageSmoothingEnabled = false
    }
    front.globalAlpha = 1
  }

  const covers = (on: Sheet): boolean => {
    const p = onPage(on.at, eye.lat, eye.lon)
    return p.x - vp.cx / eye.s > 0 && p.y - vp.cy / eye.s > 0 && p.x + (vp.width - vp.cx) / eye.s < PW && p.y + (vp.height - vp.cy) / eye.s < PH
  }

  function drawHalos(): void {
    const far = clamp(1.4 - eye.s / (base() * 0.3), 0, 1)
    if (!far || !view.layers.brambles || view.layers.languages) return
    front.globalCompositeOperation = 'lighter'
    for (const ring of world.rings) {
      let lat = 0
      let lon = 0
      let wide = 0
      const h = ring.heart.place
      for (const m of ring.members) {
        lat += m.place.lat
        lon += turned(m.place.lon - h.lon)
      }
      const at = { lat: lat / ring.members.length, lon: h.lon + lon / ring.members.length }
      for (const m of ring.members) wide = Math.max(wide, kmTo(at, m.place) / KM + m.r)
      const p = seen(at)
      if (p.front < 0.1) continue
      const power = 0.15 + 0.85 * world.fresh(ring)
      const pulse = still ? 1 : 1 + 0.05 * Math.sin(clock * 2)
      const r = Math.max(wide * eye.s * 1.5, 26 * vp.ratio * Math.min(1, eye.s / vp.fit)) * pulse
      const g = front.createRadialGradient(p.x, p.y, r * 0.2, p.x, p.y, r)
      g.addColorStop(0, cssFrom([...HALO_RGB, Math.round(0.5 * power * far * 255)]))
      g.addColorStop(0.45, cssFrom([...HALO_MID_RGB, Math.round(0.26 * power * far * 255)]))
      g.addColorStop(1, cssFrom([...HALO_OUT_RGB, 0]))
      front.fillStyle = g
      front.fillRect(p.x - r, p.y - r, r * 2, r * 2)
    }
    front.globalCompositeOperation = 'source-over'
  }

  let view: EarthView = { layers: FIRST_LAYERS, moment: null, clouds: null, lightning: [] }
  let skellyNet: SkellyNetSnapshot | null = null
  let networkPeek = false
  /** What stands for a place where there is no picture of it. */
  function markOf({ s, weight, size }: Shown): HTMLCanvasElement {
    const own = weight >= 9, bright = own || lit(s) || s === hovered || s === shown
    if (own) return s.camp !== null ? marks.flag : s.place.village ? marks.free : marks.sight
    if (isStation(s.place)) return marks.station
    if (s.place.icon) return bright ? marks.sight : marks.dimSight
    return (bright ? marks.lights : marks.dim)[weight >= 2.4 && size === 0 ? 2 : size]
  }
  /** Where a place is. From close by it stands on the tile that it has on the map. */
  function standsAt({ place }: OverlandSpot, near: number): { x: number; y: number; front: number } {
    const there = seen(place)
    if (near <= 0) return there
    const { x, y } = onPage(plane(), place.lat, place.lon), on = seen(offPage(plane(), Math.floor(x) + 0.5, Math.floor(y) + 1))
    return { x: there.x + (on.x - there.x) * near, y: there.y + (on.y - there.y) * near, front: there.front }
  }
  /** The places of the globe, and over the map one walks on as long as they are not there yet: `much` of them, and
   * `ground` of that map. */
  function drawPlaces(much: number, ground: number): void {
    const close = eye.s / base(), whole = eye.s / vp.fit, near = coming(close, ...PICTURES_GROW)
    front.globalAlpha = much
    // Over the map of languages stand their names, and nothing else.
    if (view.layers.languages && close < HOUSES) { drawHero(); return }
    const here = presence.seen.flatMap((one): Seen[] => {
      const { x, y, front: facing } = standsAt(one.s, near)
      return facing < 0.06 || x < -160 || y < -160 || x > vp.width + 160 || y > vp.height + 160 ? [] : [{ ...one, x, y, light: one.s === hovered || one.s === shown ? 1 : presence.light(one, close, whole) * Math.min(1, facing * 4), picture: presence.picture(one.s) }]
    })
    const pictured = here.filter(({ picture }) => picture > 0.02).sort((a, b) => a.y - b.y)
    for (const one of pictured) drawShine(one, much * (1 - coming(ground, 0, 0.8)), near)
    // The lights of large cities lie on top of those of small ones.
    for (const one of here.sort((a, b) => a.weight - b.weight)) drawLight(one, whole, much)
    for (const one of pictured) drawPicture(one, much, near)
    front.globalAlpha = much
    drawHero()
  }
  function drawLight(one: Seen, whole: number, much: number): void {
    const { s, weight, size, star, x, y, light, picture } = one
    const dot = Math.max(2, Math.round(vp.ratio * (Math.min(vp.width, vp.height) / vp.ratio < 560 ? 1.4 : 2)))
    const first = s === hovered || s === shown, dim = !lit(s) && !first && weight < 9
    const put = (art: HTMLCanvasElement, k: number, shows: number) => {
      if (shows < 0.02) return
      front.globalAlpha = much * shows
      front.drawImage(art, Math.round(x - art.width * k / 2), Math.round(y - art.height * k / 2), Math.round(art.width * k), Math.round(art.height * k))
    }
    const shows = light * (1 - picture) * (dim ? 0.5 : 1), art = markOf(one), k = dot * (first ? 1.6 : 1)
    if (!dim && size > 2 && shows > 0.02) {
      const r = art.width * k * (1.5 + size * 0.22)
      front.globalAlpha = much * shows * (0.14 + size * 0.06)
      front.drawImage(marks.halo, x - r, y - r, r * 2, r * 2)
    }
    put(art, k, shows)
    if (star) {
      // From far off there is only room for its middle.
      const points = first ? 1 : coming(whole, STARRY * 0.8, STARRY * 1.3), there = coming(whole, 0.4, 0.95) * (1 - picture) * (dim ? 0.5 : 0.85), fine = Math.max(1, dot * 0.5) * (first ? 1.5 : 1)
      put(marks.speck, fine, there * (1 - points))
      put(marks.star, fine, there * points)
    }
    if (s === shown && picture < 1) put(marks.ring, dot * (still ? 1 : 1 + 0.12 * Math.sin(clock * 5)), 1 - picture)
  }

  /** Halfway down, places are houses, drawn in the same pixels as the land they stand on, with light around them. On the
   * way to the map they grow to the size that they have there. */
  function drawShine({ s, as, x, y, picture }: Seen, much: number, near: number): void {
    const q = placeGrid(near), first = s === hovered || s === shown
    if (as !== 'free' && !lit(s) && !first) return
    const r = (extentOf(s)[0] * 0.7 + 20) * q * (first ? 1.3 : 1)
    front.globalAlpha = much * picture * (first ? 0.9 : 0.5)
    front.drawImage(marks.halo, x - r, y - 6 * q - r * 0.8, r * 2, r * 1.6)
  }
  function drawPicture({ s, as, picture, x, y }: Seen, much: number, near: number): void {
    const q = placeGrid(near), art = looks(s), { star } = marks, [picked, dx, dy] = as === 'free' ? [art.free[0], 0, 0] : [art.snared, art.dx, art.dy]
    const [left, top] = [Math.round(x - (art.w >> 1) * q), Math.round(y + (8 - art.h + (1 - picture) * 4) * q)]
    front.globalAlpha = much * picture
    front.drawImage(picked, left - Math.round(dx * q), top - Math.round(dy * q), Math.round(picked.width * q), Math.round(picked.height * q))
    if (s.place.capital) front.drawImage(star, Math.round(x - (star.width >> 1) * q), Math.round(top - (star.height + 1) * q), Math.round(star.width * q), Math.round(star.height * q))
  }

  /** How large a pixel of him is on the globe. Beside one that is only a marble he would be a giant. */
  const heroGrain = () => Math.max(1, Math.round(Math.max(vp.kmin, Math.round(vp.ratio * 1.5)) * clamp(eye.s / vp.fit, 0.3, 1)))
  function drawHero(): void { if (seen(hero).front > 0.05) traveller.draw(front, hero, seen, heroGrain(), hero) }

  function drawThread(): void {
    const s = shown?.told && !world.seen(shown) ? shown : hovered?.told && !world.seen(hovered) ? hovered : null
    if (!s?.told) return
    const a = seen(s.told)
    const b = stood(s)
    if (a.front < 0.05 || b.front < 0.05) return
    const long = Math.hypot(b.x - a.x, b.y - a.y)
    const gap = 13 * vp.ratio
    const size = Math.max(3, Math.round(3.4 * vp.ratio))
    const offset = still ? 0 : (clock * 26 * vp.ratio) % gap
    for (let d = offset; d < long; d += gap) {
      const x = a.x + (b.x - a.x) * d / long
      const y = a.y + (b.y - a.y) * d / long - Math.sin((d / long) * Math.PI) * Math.min(60 * vp.ratio, long * 0.14)
      if (x < 0 || y < 0 || x > vp.width || y > vp.height) continue
      front.fillStyle = THREAD_OUTLINE
      front.fillRect(Math.round(x) - 1, Math.round(y) - 1, size + 2, size + 2)
      front.fillStyle = THREAD_CORE
      front.fillRect(Math.round(x), Math.round(y), size, size)
    }
  }

  /** Gets the exact coast of what is on the screen, once the globe is so close that its grid would show. */
  let looking = false
  function lookCloser(radius: number, wide: number, tall: number): void {
    const step = 180 / Math.PI / radius
    if (looking || step > 0.13) return
    const across = step / Math.max(0.12, Math.cos(eye.lat * RAD)), has = globePainter.coast?.window
    if (has && has.down < step * 1.7 && has.down > step * 0.45) {
      const [middle, up] = [turned(has.west + has.across * has.width / 2 - eye.lon), has.north - has.down * has.height / 2 - eye.lat]
      if (Math.abs(middle) + across * wide * 0.55 < has.across * has.width / 2 && Math.abs(up) + step * tall * 0.55 < has.down * has.height / 2) return
    }
    looking = true
    const [width, height] = [Math.min(2200, Math.ceil(wide * 1.7)), Math.min(1600, Math.ceil(tall * 1.7), Math.ceil(180 / step))]
    void pageClient.coast({ west: eye.lon - across * width / 2, north: eye.lat + step * height / 2, across, down: step, width, height }).then(coast => {
      looking = false
      if (!coast || disposed) return
      globePainter.coast = coast
      wake()
    })
  }

  /** Whether there was anything of the globe in the last picture. */
  let globeSeen = false
  /** For how many seconds nobody has seen the globe, or the map one walks on. */
  let [globeGone, mapGone] = [0, 0]
  /** Lets go of what only one of the two is drawn with, once it has been the other for a while. It is there again with the
   * next picture that needs it. */
  function tidy(dt: number): void {
    const moves = flight !== null || wish !== null || pinch !== null
    globeGone += dt
    mapGone = sheet && eye.s > base() * GROUND_COMES[0] ? 0 : mapGone + dt
    if (globeGone > UNSEEN_S) globePainter.rest()
    if (mapGone > UNSEEN_S) {
      stage.rest()
      letGo(between?.canvas)
      if (!moves && eye.s < base() * 0.1) { sheet = older = null; keepPages(1) }
    } else if (!moves && !halfway) letGo(between?.canvas)
  }
  function drawWorld(): void {
    const alpha = sheet ? coming(eye.s / base(), ...GROUND_COMES) * soft(arrived) : 0
    globeSeen = alpha < 1 || !sheet || !covers(sheet) || fade < 1
    if (globeSeen) {
      globeGone = 0
      const P = globeGrid()
      if (globeStale) {
        layGlobe()
        globeStale = false
      }
      const gw = Math.ceil(vp.width / P)
      const gh = Math.ceil(vp.height / P)
      lookCloser((ROUND * eye.s) / P, gw, gh)
      // From close by one wants to see the land, and not where a language is spoken.
      globePainter.tint = clamp(1.25 - eye.s / (base() * 0.34), 0, 1)
      const { layers } = view
      globePainter.moment = new Date(view.moment ?? Date.now())
      // Whoever steps back sees more of the sky.
      globePainter.focal = Math.min(gw, gh) * (1.05 + 0.3 * clamp(eye.s / vp.fit, 0, 1))
      globePainter.bare = !layers.brambles
      globePainter.babel = layers.languages
      // Clouds are in the way of whoever wants to find a place.
      const clouds = clamp(1.7 - eye.s / vp.fit / 1.6, 0, 1) * (layers.brambles && !layers.languages ? 0.42 : 0.9)
      globePainter.paint({ eye, radius: ROUND * eye.s / P, width: gw, height: gh, cx: vp.cx / P, cy: vp.cy / P }, still ? 0 : clock, clouds, still)
      front.imageSmoothingEnabled = false
      front.drawImage(globePainter.canvas, 0, 0, gw, gh, 0, 0, gw * P, gh * P)
      if (alpha < 1) {
        drawHalos()
      }
    }
    if (sheet && alpha > 0) {
      if (older && fade < 1) drawSheet(older, alpha)
      drawSheet(sheet, older ? alpha * soft(fade) : alpha)
    }
    if ((view.layers.network || networkPeek) && !view.layers.languages) {
      skellyNetPainter.draw(front, {
        vp,
        eye,
        sheetAt: flat() ? sheet?.at ?? null : null,
        network: skellyNet,
        project: seen,
        selectedPlaceId: shown?.place.id ?? hovered?.place.id ?? null,
        clock,
        still,
        globeGrain: globeGrid(),
        onFlatMap: alpha > 0.5,
      })
    }
    // Places never leave the screen on the way from the globe to the map: they go when the same ones are there.
    const over = 1 - coming(alpha * coming(eye.s / base(), ...PLACES_COME), 0.8, 1)
    if (over > 0) {
      drawPlaces(over, alpha)
      front.globalAlpha = 1
    }
    drawThread()
  }

  // --- Names ---
  // What comes from the keys, or from a finger, has come down on nothing before.
  const placeNames = writePlaceNames(tagsHost, (spot, event) => { if (event.detail === 0 || spot === pressing) pressName(spot, event.detail > 1) })
  const names = writeNames(tagsHost, at => { const { x, y, front } = seen(at); return { x: x / vp.ratio, y: y / vp.ratio, front } }, 34, (code, own) => words().tongue(code, own))
  const skyNames = writeSkyNames(tagsHost)
  /** How the sky is seen, in the pixels of the globe. */
  const outlook = (): Outlook => { const P = globeGrid(); return { eye, at: globePainter.moment, cx: vp.cx / P, cy: vp.cy / P, focal: globePainter.focal } }
  function writeSky(taken: readonly { x: number; y: number; w: number; h: number }[]): void {
    const share = globeGrid() / vp.ratio, [x, y, r] = [vp.cx / vp.ratio, vp.cy / vp.ratio, ROUND * eye.s / vp.ratio]
    skyNames.place(namedIn(outlook(), view.layers).map(thing => ({ ...thing, x: thing.x * share, y: thing.y * share })), taken, words().inTheSky, (a, b) => Math.hypot(a - x, b - y) < r + 6)
  }
  /** What lies over the map, in CSS pixels. The page has to be laid out anew to find that out, so it is asked only now and then. */
  let [lying, askedAt]: [readonly { x: number; y: number; w: number; h: number }[], number] = [[], -Infinity]
  function panels() {
    const now = performance.now()
    if (now - askedAt < PANELS_MS) return lying
    askedAt = now
    const host = canvas.getBoundingClientRect()
    return lying = coveredRects().map(({ left, right, top, bottom }) => ({ x: (left + right) / 2 - host.left, y: (top + bottom) / 2 - host.top, w: right - left, h: bottom - top }))
  }
  function drawTags(): void {
    const closeness = eye.s / base(), far = closeness < HOUSES, { layers } = view
    const taken = panels()
    if (far && layers.skyNames) writeSky(taken)
    else skyNames.hide()
    if (far && layers.languages) { placeNames.hide(); names.place(taken); return }
    names.hide()
    // On a marble nobody can tell where he is.
    const stands = eye.s / vp.fit < POINTED ? null : there
    placeNames.place(presence.seen.flatMap((one): PlaceName[] => {
      const { s, as, weight, size } = one, here = s === stands, pointed = s === hovered || s === shown
      if (!here && !pointed && (!layers.names || (s.camp !== null && !s.place.name) || Math.max(presence.picture(s), far ? presence.light(one, closeness, eye.s / vp.fit) : 0) < 0.6)) return []
      const p = stood(s)
      if (p.front < 0.16 || p.x < -60 || p.y < -30 || p.x > vp.width + 60 || p.y > vp.height + 30) return []
      const drop = closeness > 0.84 ? (9 * eye.s) / T : far ? 5 * vp.ratio : 8 * globeGrid()
      return [{
        spot: s, text: here ? words().enter(s) : words().named(s), x: p.x / vp.ratio, y: (p.y + drop) / vp.ratio, size, far, here, pointed,
        kind: as === 'free' ? (s.camp !== null ? 'flag' : 'free') : s.place.icon ? 'sight' : 'tangled',
        order: here ? -3 : pointed ? -2 : weight >= 9 ? -1 : s.place.city ?? 2000 - weight * 100,
      }]
    }), taken)
  }

  // --- Frame loop with 60 fps cap & idle sleep ---
  function hasActiveMotion(): boolean {
    if (flight || journey || wish || turning || traveller.moving || held.size > 0 || fade < 1 || arrived < 1 || presence.moving || (globeSeen && globePainter.unfinished) || under !== clear) return true
    if (sheet?.scene.isStirring) return true
    for (const s of world.spots) if (s.r !== s.goal) return true
    for (const r of world.rings) if (r.flare > 0) return true
    for (const { s, as } of presence.seen) {
      const k = knots.get(s)
      const to = as === 'free' ? 0 : 1
      if (k !== undefined && k !== to) return true
    }
    if (follow && (Math.abs(eye.lat - hero.lat) > 0.001 || Math.abs(turned(eye.lon - hero.lon)) > 0.001)) return true
    return false
  }

  function shouldStayAwake(nowMs: number): boolean {
    if (!active || disposed || document.hidden) return false
    if (needsDraw || hasActiveMotion()) return true
    if (still) return false
    return nowMs - lastActivityMs < IDLE_SLEEP_MS
  }
  /** Whether there is weather to watch, for whoever only looks on. */
  const dozes = (nowMs: number) => !still && active && !disposed && !document.hidden && nowMs - lastActivityMs < DOZE_MS && eye.s < base() * 0.3 && view.lightning.length > 0
  let dozeTimer = 0

  function wake(): void {
    lastActivityMs = performance.now()
    needsDraw = true
    clearTimeout(dozeTimer)
    if (!rafId && active && !disposed && !document.hidden) {
      lastFrameMs = 0
      rafId = requestAnimationFrame(frame)
    }
  }

  /** What panels cover of the map, and what they will as soon as the globe has made room. */
  let under = NOTHING
  let clear = NOTHING
  function refit(): void {
    const before = vp
    const close = eye.s / baseScale(before)
    vp = measured(under)
    if (canvas.width !== vp.width || canvas.height !== vp.height) {
      canvas.width = vp.width
      canvas.height = vp.height
    }
    // All of the globe stays all of the globe, whatever room there is for it.
    eye.s = eye.s < before.fit * 1.12 ? eye.s / before.fit * vp.fit : clamp(close * base(), farthest(vp), closest(vp))
    presence.again()
  }
  function makeRoom(dt: number): void {
    if (under === clear) return
    const k = 1 - Math.exp(-dt * 10), toward = (side: keyof Covered) => under[side] + (clear[side] - under[side]) * k
    const next = { left: toward('left'), right: toward('right'), top: toward('top'), bottom: toward('bottom') }
    under = (['left', 'right', 'top', 'bottom'] as const).every(side => Math.abs(next[side] - clear[side]) < 0.5) ? clear : next
    refit()
  }

  /** What is there when somebody opens the map has been there all along. */
  let firstLook = true
  let growDelay = 0
  function tick(dt: number): void {
    clock += dt
    makeRoom(dt)
    let moving = false
    if (growDelay > 0) {
      growDelay = Math.max(0, growDelay - dt)
      moving = true
    } else {
      for (const s of world.spots) {
        if (s.r !== s.goal) {
          moving = true
          s.r = s.goal > s.r ? Math.min(s.goal, s.r + dt * 4.5) : Math.max(s.goal, s.r - dt * 3.4)
        }
      }
    }
    for (const { s, as } of presence.seen) {
      const k = knots.get(s)
      const to = as === 'free' ? 0 : 1
      if (k === undefined) knots.set(s, to)
      else if (k !== to) knots.set(s, to ? 1 : Math.max(0, k - dt * 0.8))
    }
    let bright = false
    if (growDelay === 0) {
      for (const r of world.rings) {
        if (r.flare > 0) {
          r.flare = Math.max(0, r.flare - dt * 0.55)
          bright = true
        }
      }
    }
    if (moving || bright) {
      skipCounter += 1
      if (sheet && eye.s > base() * 0.6) {
        if (moving) layOn(sheet)
        else sheet.scene.lights = lights()
      }
      if (skipCounter % 3 === 0 || !moving) globeStale = true
    }
    if (sheet) sheet.scene.tick(dt)
    fade = Math.min(1, fade + dt * 3)
    if (fade === 1) older = null
    arrived = Math.min(1, arrived + dt / PAGE_COMES)

    if (flight) {
      const on = flight, goal = pageNear(on.b.lat, on.b.lon), done = stepFlight(on, dt, vp, eye, sheets.has(goal.key))
      // On the way to Skelly it may be another page by now, because he has gone on.
      if (on.s1 > base() * 0.6 && on.t > on.long / 2) want(goal)
      if (done) flight = null
      if (done || on.t >= on.long * on.due) {
        const { then } = on
        on.then = undefined
        then?.()
      }
    } else if (wish) {
      const w = wish, next = glide(eye.s, w.s, pace, dt)
      eye.s = next.s
      pace = next.pace
      if (next.done) wish = null
      if (w.at && !follow) pinPoint(vp, eye, sheet?.at ?? null, w.at, w.px, w.py)
    } else pace = 0

    const strolls = walkByKeys(dt)
    go(dt)
    traveller.tick(dt, hero, { afloat: hero.afloat, haste: journey ? Math.min(1.2, journey.pace / paceFrom(nearness(vp, eye.s))) : strolls ? 0.5 : 0, still })
    following = follow && !flight ? Math.min(1, following + dt / FOLLOWS) : 0
    if (following > 0) {
      const k = 1 - Math.exp(-dt * 5 * soft(following))
      eye.lat += (hero.lat - eye.lat) * k
      eye.lon = turned(eye.lon + turned(hero.lon - eye.lon) * k)
      if (Math.abs(eye.lat - hero.lat) < 0.0005 && Math.abs(turned(eye.lon - hero.lon)) < 0.0005) {
        eye.lat = hero.lat
        eye.lon = hero.lon
      }
    }
    keepInPicture(dt)

    turnPages()
    const until = performance.now() + DRAWING_MS
    presence.choose({ vp, eye, base: base(), grid: globeGrid(), first: [shown, hovered, there], hero: flat() && inSight(hero) ? hero : null, lit })
    presence.tick(dt, still || firstLook, s => {
      if (looksReady(s.place.id)) return true
      if (!firstLook && performance.now() > until) return false
      looks(s)
      return true
    })
    firstLook = false
    drawWorld()
    drawTags()
    tidy(dt)
    needsDraw = false
    callbacks.onZoomChange({ meter: zoomMeter(vp, eye.s), follow, far: eye.s < base() * 0.3, above: eye.s < base() * 0.6, whole: isWhole(vp, eye.s) })
  }

  function frame(nowMs: number): void {
    rafId = 0
    if (!active || disposed || document.hidden) return
    if (lastFrameMs && nowMs - lastFrameMs < MIN_FRAME_MS * 0.92 && !needsDraw) {
      rafId = requestAnimationFrame(frame)
      return
    }
    const dt = lastFrameMs ? Math.min(DOZE_FRAME_MS / 1000, (nowMs - lastFrameMs) / 1000) : 0.016
    lastFrameMs = nowMs
    // Nobody moves further in one picture than in a twentieth of a second.
    tick(needsDraw || hasActiveMotion() ? Math.min(0.05, dt) : dt)
    if (shouldStayAwake(nowMs)) rafId = requestAnimationFrame(frame)
    else if (dozes(nowMs)) dozeTimer = window.setTimeout(() => { if (!rafId && !disposed) rafId = requestAnimationFrame(frame) }, DOZE_FRAME_MS)
  }

  // --- Pointer, wheel, and keyboard input ---
  function hit(px: number, py: number, reach = 0): OverlandSpot | null {
    let best: OverlandSpot | null = null
    let least = Infinity
    const close = eye.s / base(), whole = eye.s / vp.fit
    // From so far off nobody can tell one place from another.
    if (whole < POINTED) return null
    const grain = placeGrid(coming(close, ...PICTURES_GROW))
    for (const one of presence.seen) {
      const { s, weight, star } = one, big = presence.picture(s) > 0.5
      if (!big && !star && presence.light(one, close, whole) < 0.35) continue
      const p = stood(s)
      if (p.front < 0.1) continue
      const [w, h] = extentOf(s)
      const tall = big ? (h / 2 - 3) * grain : 0
      const r = Math.max((reach || (big ? 18 : 13)) * vp.ratio, big ? w * 0.56 * grain : 0)
      const d = Math.hypot(p.x - px, p.y - tall - py)
      // Of two that lie close together the larger one is meant, unless it is clearly the other.
      const weighed = d - (big ? 0 : Math.min(5, weight) * 2 * vp.ratio)
      if (d < r && weighed < least) {
        least = weighed
        best = s
      }
    }
    return best
  }

  /** What is seen in the sky at a spot, by its name. */
  function overhead(px: number, py: number): string | null {
    if (eye.s > base() * 0.6) return null
    if (geoAt(vp, eye, sheet?.at ?? null, px, py)) return null
    const P = globeGrid()
    const thing = pointedAt(outlook(), view.layers, px / P, py / P, 12 * vp.ratio / P)
    return thing && words().inTheSky(thing)
  }

  let restTimer = 0
  /** Somebody has turned the globe until a place was in the middle, so that is the one the keys are about. */
  let byKeys = false
  function pointAt(s: OverlandSpot | null): void {
    clearTimeout(restTimer)
    byKeys = false
    if (hovered !== s) wake()
    hovered = s
    callbacks.onTooltip(null)
  }
  function hoverAt(x: number, y: number): void {
    const px = x * vp.ratio
    const py = y * vp.ratio
    // Whoever moves from a place down to its name still means that place.
    pointAt(hit(px, py) ?? (hovered && placeNames.leadsTo(hovered, stood(hovered).y / vp.ratio, x, y) ? hovered : null))
    surface.style.cursor = hovered ? 'pointer' : 'grab'
    const above = hovered ? null : overhead(px, py)
    if (above) callbacks.onTooltip({ text: above, x, y })
    // A place says its name under itself. What is spoken around there belongs to the map of the languages.
    if (above || !view.layers.languages) return
    const spoken = (at: At) => heardAt(at.lat, at.lon).map(({ code, own }) => inOneLine(words().tongue(code, own))).join(', ')
    if (hovered) callbacks.onTooltip({ text: everybodyAt(whereIs(hovered.place).lat) ? words().everybody : spoken(whereIs(hovered.place)), x, y })
    else if (!flat()) restTimer = window.setTimeout(() => {
      const at = geoAt(vp, eye, sheet?.at ?? null, px, py)
      if (at && landOnGlobe(at) && !flight) callbacks.onTooltip({ text: spoken(at), x, y })
    }, 260)
  }

  function select(spot: OverlandSpot | null): void {
    if (spot !== entering) entering = null
    shown = spot
    callbacks.onSelect(spot)
    wake()
  }
  /** Says what there is to know about a place, and sends him there. */
  function press(s: OverlandSpot): void {
    select(s)
    direct(s.place, s)
  }
  /** The name of a place is the way in: at once if he is there, or as soon as he arrives. Whoever cannot wait presses it again. */
  function pressName(s: OverlandSpot, again: boolean): void {
    if (again || entering === s || isClose(s)) { goIn(s); return }
    entering = s
    press(s)
  }

  /** Down to a place, or to open land, and in. It gets dark while the ground still comes closer, so that both are one
   * movement. `slowly`: all of the way down first. */
  function descend(at: At, s: OverlandSpot | null, slowly = false): void {
    const enter = () => callbacks.onEnter(at, s)
    if (still || eye.s > base() * 0.6) { enter(); return }
    flyTo(at, base() * (s ? 1 : 2), enter, !slowly)
  }
  function goIn(s: OverlandSpot, slowly = false): void {
    entering = null
    if (s !== there && !standsAtIt(s, 4)) send(s.place, s, HURRY)
    descend(s.place, s, slowly)
  }

  /** In at a spot of the screen, whatever is there. */
  function enterAt(px: number, py: number, reach = 0): void {
    const s = hit(px, py, reach)
    if (s) goIn(s)
    else camp(geoAt(vp, eye, sheet?.at ?? null, px, py))
  }
  /** Into the open land around a spot. */
  function camp(at: At | null): void {
    if (!at) return
    const flagHere = world.near(at, 34).find(o => o.camp !== null && o.done > 0)
    if (flagHere) {
      callbacks.onEnter(flagHere.place, flagHere)
      return
    }
    let best: At | null = null
    let least = Infinity
    for (let dy = -3; dy <= 3; dy += 1) {
      for (let dx = -3; dx <= 3; dx += 1) {
        const q = {
          lat: at.lat + (dy * 9) / DEG,
          lon: turned(at.lon + (dx * 9) / DEG / Math.max(0.1, Math.cos(at.lat * RAD))),
        }
        const d = Math.hypot(dx, dy)
        if (d < least && landOnGlobe(q)) {
          least = d
          best = q
        }
      }
    }
    if (!best) {
      callbacks.onNews(words().water)
      return
    }
    entering = null
    send(best, null, HURRY)
    descend(best, null)
  }

  /** One press sends him wherever it was, over land or water and from however far off. It never moves the camera instead. */
  function tap(s: OverlandSpot | null, px: number, py: number, finger = false): void {
    if (s) { press(s); return }
    select(null)
    // A finger cannot point at anything without a press.
    const above = finger ? overhead(px, py) : null
    if (above) { callbacks.onTooltip({ text: above, x: px / vp.ratio, y: py / vp.ratio }); return }
    const at = geoAt(vp, eye, sheet?.at ?? null, px, py)
    if (at) direct(at, null)
  }

  /** What was pressed last. */
  interface Tap { t: number; x: number; y: number; at: At | null }
  let lastTap: Tap | null = null
  const fingers = new Map<number, { x: number; y: number }>()
  /** `first`: this is the second of two presses, and that was the one before it. */
  let grip: { x: number; y: number; at: At | null; far: boolean; long: number; name: OverlandSpot | null; first: Tap | null } | null = null
  let pinch: { d: number; s: number; at: At | null } | null = null
  /** The name that the mouse has come down on, until it turns out that it pulls the map along. */
  let pressing: OverlandSpot | null = null
  /** Where on the map something happened, in CSS pixels. */
  const spotOn = (e: MouseEvent) => { const { left, top } = surface.getBoundingClientRect(); return { x: e.clientX - left, y: e.clientY - top } }
  let turnTimer = 0
  let beyond = 0
  let beyondTimer = 0

  /** Somebody wants to come closer where there is nothing closer. The second time they go in. */
  function further(px: number, py: number): void {
    beyond += 1
    clearTimeout(beyondTimer)
    beyondTimer = window.setTimeout(() => { beyond = 0 }, 900)
    if (beyond >= 2) {
      beyond = 0
      enterAt(px, py)
    } else {
      callbacks.onNews(words().onceMore)
    }
  }
  function zoomStep(way: 1 | -1, px = vp.cx, py = vp.cy): void {
    const from = wish?.s ?? eye.s
    if (way > 0 && from >= closest(vp) * 0.99) { further(px, py); return }
    beyond = 0
    zoomTo(nextZoomStop(vp, from, way), px, py)
  }

  /** Lets the zoom come to rest where only one map is to be seen, and in whole pixels if they are near. */
  const rest = (px = vp.cx, py = vp.cy) => {
    const target = restingZoom(vp, wish?.s ?? eye.s)
    if (target !== null) zoomTo(target, px, py)
  }

  /** The name that a press is about. */
  const nameAt = (e: PointerEvent): OverlandSpot | null => {
    if (e.pointerType === 'mouse') return placeNames.of(e.target)
    const { x, y } = spotOn(e)
    return e.target instanceof Node && surface.contains(e.target) ? placeNames.under(x, y) : null
  }
  // Whoever presses anything else on the way there does not want to go in any more.
  const onAnyPress = (e: PointerEvent) => { if (entering && nameAt(e) !== entering) entering = null }

  const onPointerDown = (e: PointerEvent) => {
    const { x, y } = spotOn(e), px = x * vp.ratio, py = y * vp.ratio, mouse = e.pointerType === 'mouse'
    // By the second of two presses the map may have moved on under it, and a name may be there now. It is still the map that is meant.
    const first = lastTap && e.timeStamp - lastTap.t < TWICE && Math.hypot(px - lastTap.x, py - lastTap.y) < FINGER * vp.ratio ? lastTap : null, name = first ? null : nameAt(e)
    pressing = mouse ? name : null
    // The browser says when the mouse has pressed a name. The map can be pulled along by it as well.
    if (!mouse || !name) surface.setPointerCapture(e.pointerId)
    fingers.set(e.pointerId, { x, y })
    callbacks.onTooltip(null)
    wake()
    if (fingers.size === 2) {
      const [a, b] = [...fingers.values()]
      const mx = ((a.x + b.x) / 2) * vp.ratio
      const my = ((a.y + b.y) / 2) * vp.ratio
      if (grip) clearTimeout(grip.long)
      grip = null
      pressing = null
      attended = false
      pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), s: eye.s, at: geoAt(vp, eye, sheet?.at ?? null, mx, my) }
      follow = false
      flight = null
      wish = null
      return
    }
    if (e.button !== 0) return
    grip = {
      x: px,
      y: py,
      at: geoAt(vp, eye, sheet?.at ?? null, px, py),
      far: false,
      name,
      first,
      long: e.pointerType === 'mouse'
        ? 0
        : window.setTimeout(() => {
          if (grip && !grip.far) {
            grip = null
            pressing = null
            if (name) goIn(name)
            else enterAt(px, py, FINGER)
          }
        }, 520),
    }
  }

  const onPointerMove = (e: PointerEvent) => {
    const { x, y } = spotOn(e)
    const px = x * vp.ratio
    const py = y * vp.ratio
    // The button of the mouse was let go of somewhere else.
    if (grip && e.pointerType === 'mouse' && e.buttons === 0) onPointerCancel(e)
    if (fingers.has(e.pointerId)) fingers.set(e.pointerId, { x, y })
    if (pinch && fingers.size === 2) {
      const [a, b] = [...fingers.values()]
      const d = Math.hypot(a.x - b.x, a.y - b.y) / Math.max(1, pinch.d)
      eye.s = clamp(pinch.s * d, farthest(vp), closest(vp))
      if (pinch.at) pinPoint(vp, eye, sheet?.at ?? null, pinch.at, ((a.x + b.x) / 2) * vp.ratio, ((a.y + b.y) / 2) * vp.ratio)
      wake()
      return
    }
    if (!grip) {
      if (e.pointerType !== 'mouse') return
      const name = placeNames.of(e.target)
      if (name) pointAt(name)
      else hoverAt(x, y)
      return
    }
    if (!grip.far && Math.hypot(px - grip.x, py - grip.y) > 6 * vp.ratio) {
      grip.far = true
      pressing = null
      clearTimeout(grip.long)
      if (grip.name) surface.setPointerCapture(e.pointerId)
      follow = false
      attended = false
      flight = null
      wish = null
      surface.style.cursor = 'grabbing'
    }
    if (!grip.far) return
    if (grip.at) {
      pinPoint(vp, eye, sheet?.at ?? null, grip.at, px, py)
    } else {
      eye.lon = turned(eye.lon - (px - grip.x) / (ROUND * eye.s) / RAD)
      eye.lat = clamp(eye.lat + (py - grip.y) / (ROUND * eye.s) / RAD, -84, 84)
      grip.x = px
      grip.y = py
    }
    wake()
  }

  const onPointerUp = (e: PointerEvent) => {
    fingers.delete(e.pointerId)
    if (pinch) {
      if (fingers.size < 2) {
        const { x, y } = spotOn(e)
        pinch = null
        rest(x * vp.ratio, y * vp.ratio)
      }
      return
    }
    const g = grip
    grip = null
    if (!g) return
    clearTimeout(g.long)
    if (g.far) {
      surface.style.cursor = 'grab'
      return
    }
    const { x, y } = spotOn(e), finger = e.pointerType !== 'mouse'
    if (g.name) {
      if (finger) placeNames.press(g.name)
      return
    }
    const px = x * vp.ratio
    const py = y * vp.ratio
    lastTap = g.first ? null : { t: e.timeStamp, x: px, y: py, at: geoAt(vp, eye, sheet?.at ?? null, px, py) }
    if (!g.first) tap(hit(px, py, finger ? FINGER : 0), px, py, finger)
    // He is on his way there since the first of the two. The second one brings the spot closer.
    else if (g.first.at) { const spot = seen(g.first.at); zoomStep(1, spot.x, spot.y) }
  }

  const onPointerCancel = (e: PointerEvent) => {
    fingers.delete(e.pointerId)
    if (grip) clearTimeout(grip.long)
    grip = null
    pinch = null
    pressing = null
  }

  /** After a touch the browser presses once more, on whatever is there by then: a card that has just opened, or a name
   * that has moved under the finger. Only what the finger came down on is meant. */
  const onTouchEnd = (e: TouchEvent) => {
    if (!e.cancelable) return
    e.preventDefault()
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
  }

  const onPointerLeave = () => pointAt(null)

  const onContextMenu = (e: MouseEvent) => {
    e.preventDefault()
    if ((e as PointerEvent).pointerType !== 'touch') {
      const { x, y } = spotOn(e), name = placeNames.of(e.target)
      fingers.clear()
      grip = null
      if (name) goIn(name)
      else enterAt(x * vp.ratio, y * vp.ratio)
    }
  }

  let lastTurn = 0
  const onWheel = (e: WheelEvent) => {
    e.preventDefault()
    const { x, y } = spotOn(e), name = placeNames.of(e.target)
    // Over a name one comes closer to its place, and not to the spot below it.
    const { x: px, y: py } = name ? stood(name) : { x: x * vp.ratio, y: y * vp.ratio }
    const turn = wheelTurn(e.deltaMode === 1 ? e.deltaY * 30 : e.deltaY, e.ctrlKey), from = wish?.s ?? eye.s
    // Whoever comes down with one long turn of the wheel does not want to go in yet.
    const anew = e.timeStamp - lastTurn > 130
    lastTurn = e.timeStamp
    if (turn > 0 && from >= closest(vp) * 0.995) { if (anew) further(px, py); return }
    zoomTo(from * Math.exp(turn), px, py)
    clearTimeout(turnTimer)
    turnTimer = window.setTimeout(() => rest(px, py), 260)
  }

  const onKeyDown = (e: KeyboardEvent) => {
    const tag = (e.target as HTMLElement | null)?.tagName
    if (!active || e.defaultPrevented || tag === 'SELECT' || tag === 'INPUT' || tag === 'TEXTAREA') return
    if (e.key.startsWith('Arrow') || /^[wasd]$/.test(e.key)) {
      held.add(e.key)
      if (e.key.startsWith('Arrow')) e.preventDefault()
      wake()
    } else if (e.key === '+' || e.key === '=') {
      zoomStep(1)
    } else if (e.key === '-') {
      zoomStep(-1)
    } else if (e.key === 'Escape') {
      select(null)
    } else if (e.key === 'Enter' && !e.repeat && (e.target === document.body || e.target === surface)) {
      // Whoever has the map in hand goes in where he stands. Otherwise there has to be a card that says where.
      const next = byKeys && hovered !== shown ? hovered : null, inside = shown ?? (e.target === surface ? there : null)
      if (next) press(next)
      else if (inside) goIn(inside)
    }
  }

  const onKeyUp = (e: KeyboardEvent) => {
    held.delete(e.key)
  }

  const onBlur = () => {
    held.clear()
  }

  const onVisibilityChange = () => {
    if (!document.hidden && active) wake()
    else if (rafId) {
      cancelAnimationFrame(rafId)
      rafId = 0
    }
  }

  const resize = () => {
    under = clear
    refit()
    rest()
    wake()
  }

  surface.addEventListener('pointerdown', onPointerDown)
  surface.addEventListener('pointermove', onPointerMove)
  surface.addEventListener('pointerup', onPointerUp)
  surface.addEventListener('pointercancel', onPointerCancel)
  surface.addEventListener('pointerleave', onPointerLeave)
  surface.addEventListener('touchend', onTouchEnd, { passive: false })
  surface.addEventListener('contextmenu', onContextMenu)
  surface.addEventListener('wheel', onWheel, { passive: false })
  window.addEventListener('pointerdown', onAnyPress, true)
  window.addEventListener('keydown', onKeyDown)
  window.addEventListener('keyup', onKeyUp)
  window.addEventListener('blur', onBlur)
  window.addEventListener('resize', resize)
  document.addEventListener('visibilitychange', onVisibilityChange)
  // The graphics chip has started anew, and everything on this canvas is gone. All else is drawn from ordinary memory.
  canvas.addEventListener('contextrestored', wake)

  const counted = [
    countsFor('map canvas', () => bytesIn(canvas)),
    countsFor('globe picture', () => globePainter.bytes),
    countsFor('globe cells', () => globePainter.cellBytes),
    countsFor('languages on the globe', () => [...reaches.values()].reduce((sum, reach) => sum + reach.byteLength, 0)),
    countsFor('map stage', () => stage.bytes + bytesIn(between?.canvas)),
    countsFor('map pages', () => [...new Set([...sheets.values(), ...sheet ? [sheet] : [], ...older ? [older] : []])].reduce((sum, { page, scene }) => sum + pageBytes(page) + scene.bytes, 0)),
  ]

  // Initial state & intro flight: preserve pending ring growth when returning from a cleared spot.
  const hasGrowth = world.spots.some(s => s.r !== s.goal)
  growDelay = hasGrowth && !still ? 0.35 : 0
  syncWorld(!hasGrowth || still)
  want(pageNear(hero.lat, hero.lon))
  let introTimer = 0
  if (!initialEye?.s && !skipIntro && !whole) {
    const landS = landingScale(vp)
    introTimer = window.setTimeout(() => {
      if (!disposed && !flight && !wish) {
        flyTo(hero, landS, () => { follow = true })
      }
    }, 1100)
  }
  wake()

  return {
    eye,
    hero,
    resize,
    setActive(next) {
      active = next
      held.clear()
      if (active) wake()
      else if (rafId) {
        cancelAnimationFrame(rafId)
        rafId = 0
      }
    },
    setStill(next) {
      still = next
      wake()
    },
    syncWorld,
    select,
    flyTo,
    flyHome() {
      flyTo(hero, Math.max(eye.s, base() * 2), () => { follow = true })
    },
    flyGlobe() {
      flyTo({ lat: clamp(eye.lat, -35, 35), lon: eye.lon }, vp.fit)
    },
    zoomStep,
    zoomTo,
    light(tongues) {
      reaches = new Map(tongues.map(({ code }) => [code, reaches.get(code) ?? reachOf(code, globe.ground)]))
      globePainter.tongues = tongues.map(({ code, ink }) => ({ reach: reaches.get(code)!, ink }))
      const lit = globePainter.tongues
      glowing = lit.length === 0 ? null : new Set(world.spots.filter(({ place }) => { const cell = cellAt(place.lat, place.lon); return lit.some(({ reach }) => reach[cell] > 60) }))
      wake()
    },
    visit(spot) {
      press(spot)
      flyTo(spot.place, Math.max(eye.s, base() * 0.5))
    },
    view(next) {
      view = next
      globePainter.weather = next.clouds
      globePainter.thunder = next.lightning
      globePainter.shows = next.layers
      wake()
    },
    network(next) {
      skellyNet = next
      wake()
    },
    peekNetwork(on) {
      if (networkPeek === on) return
      networkPeek = on
      wake()
    },
    turnTo(code) {
      const home = homeOf(code)
      if (home) flyTo({ lat: clamp(home.lat, -40, 40), lon: home.lon }, vp.fit * 1.08)
    },
    goIn,
    keepClear(next) {
      if (next.left === clear.left && next.right === clear.right && next.top === clear.top && next.bottom === clear.bottom) return
      clear = next
      // Nobody has seen it anywhere else yet.
      if (still || clock === 0) resize()
      else wake()
    },
    makeRoomForCard(spot, rect) {
      // While he walks there the map goes with him, and he comes to stand in the middle.
      if (shown !== spot || flight || (follow && journey) || !rect.width) return
      const host = surface.getBoundingClientRect(), next = measureViewport(host.width, host.height, vp.ratio, clear), p = stood(spot)
      if (p.front < 0.1) return
      // The middle of the map may be on its way to somewhere else, and the place goes with it.
      const x = (p.x + next.cx - vp.cx) / vp.ratio, y = (p.y + next.cy - vp.cy) / vp.ratio
      const [left, top] = [rect.left - host.left, rect.top - host.top], broad = left < host.width * 0.3
      const under = x > left - 44 && y > top - (broad ? 44 : 20) && y < top + rect.height + 60
      const off = x < 24 || y < 70 || x > host.width - 24 || y > host.height - 24
      if (!under && !off) return
      const to = broad ? spot.place : geoAt(vp, eye, sheet?.at ?? null, vp.cx + p.x - left / 2 * vp.ratio, vp.cy + p.y - host.height / 2 * vp.ratio)
      if (to) flyTo(to, eye.s)
    },
    wake,
    isSleeping: () => rafId === 0,
    dispose() {
      disposed = true
      clearTimeout(dozeTimer)
      clearTimeout(introTimer)
      clearTimeout(restTimer)
      clearTimeout(turnTimer)
      clearTimeout(beyondTimer)
      if (grip) clearTimeout(grip.long)
      if (rafId) cancelAnimationFrame(rafId)
      rafId = 0
      pageClient.dispose()
      surface.removeEventListener('pointerdown', onPointerDown)
      surface.removeEventListener('pointermove', onPointerMove)
      surface.removeEventListener('pointerup', onPointerUp)
      surface.removeEventListener('pointercancel', onPointerCancel)
      surface.removeEventListener('pointerleave', onPointerLeave)
      surface.removeEventListener('touchend', onTouchEnd)
      surface.removeEventListener('contextmenu', onContextMenu)
      surface.removeEventListener('wheel', onWheel)
      window.removeEventListener('pointerdown', onAnyPress, true)
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', onBlur)
      window.removeEventListener('resize', resize)
      document.removeEventListener('visibilitychange', onVisibilityChange)
      canvas.removeEventListener('contextrestored', wake)
      // Whoever still knows this map does not keep its memory.
      for (const out of counted) out()
      sheets.clear()
      sheet = older = null
      reaches = new Map()
      globePainter.tongues = []
      globePainter.rest()
      stage.rest()
      letGo(canvas, between?.canvas)
      placeNames.clear()
      skyNames.clear()
      names.clear()
    },
  }
}
