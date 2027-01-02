import { cellAt, type Globe } from '../../../domain/world/globe-grid'
import { DEG, KINDS, KM, RAD, kmTo, turned, type At } from '../../../domain/world/land'
import { eyeQuat, quatFromAt, setEyeQuat } from '../../../domain/world/quat'
import { everybodyAt } from '../../../domain/world/spoken-there'
import { heardAt, homeOf, reachOf } from '../../../domain/world/tongues'
import { COUNTRY } from '../../../domain/world/outskirts'
import { TILE } from '../../../domain/world/town'
import { headingFor, type Point } from '../../../domain/world/walker'
import { countsFor } from '../../../platform/diagnostics/resources'
import { noteRenderEvent, noteRenderFrame, noteRenderScene, noteWorkerTiming } from '../../../platform/diagnostics/render-perf'
import type { SkellyNetSnapshot } from '../../../state/world/board'
import { FIRST_LAYERS, type EarthView } from '../../../state/world/sky'
import { joinSight } from './network-join'
import { SkellyNetPainter } from './network-painter'
import { bytesIn, css, cssFrom, letGo } from '../art/canvas'
import { PLAIN } from '../art/cityscape'
import { color, type Color } from '../art/palette'
import { PERSON, type Facing } from '../art/people'
import { namedIn, pointedAt, type Named, type Outlook } from '../art/sky'
import { firstSight, type Sight } from '../town/camera'
import type { Portrait } from '../town/portrait'
import { gameSign, type GameRole } from '../town-range'
import {
  GROUND_COMES,
  LIGHTS_COME,
  MAX_GLOBE_LAT,
  NOTHING,
  PICTURES_GROW,
  PLACES_COME,
  ROUND,
  THINGS_COME,
  baseScale,
  closest,
  dragGlobe,
  farthest,
  geoAt,
  globeGrain,
  heroGrain,
  isFlat,
  landingScale,
  leavesFrom,
  leavesTo,
  lightGrain,
  measureViewport,
  nearness,
  nextZoomStop,
  outOfPicture,
  pinPoint,
  placeGrain,
  projectPoint,
  restingZoom,
  scaleForRefit,
  sharpness,
  isWhole,
  turnAlong,
  zoomMeter,
  type Camera,
  type Covered,
  type Viewport,
} from './camera'
import { Dive, PER_TILE, partway } from './dive'
import { planFlight, stepFlight, type Flight } from './flight'
import { numbersOf } from './babel-inks'
import { GlobePainter } from './globe-painter'
import { installOverlandBenchmark } from './perf-benchmark'
import { ahead, isAfloat, layOver, paceFrom, setOff, stepJourney, untilSeen, whereabouts, type Journey } from './journey'
import { LEAVES_KEPT, keepLand, placesIn, takeLand, type Sheet } from './kept-land'
import type { LeafAsk } from './leaf'
import { Leaves } from './leaves'
import { getMarks, lightOf, looksOf, looksReady, ringOf } from './marks'
import { clamp, coming, glide, soft, wheelTurn } from './motion'
import { LEAF, LT, PH, PW, T, isWater, offPage, onPage, pageBytes, pageNear, type PageAt } from './page'
import { createPageClient, type PageClient } from './page-worker'
import { writePlaceNames, type PlaceName } from './place-names'
import { Portraits, footOn, inVillage } from './portraits'
import { Presence, extentOf, type Shown } from './presence'
import { ROOMY, Stage, sceneOfPage, shadeOf, spark, type Actor, type Light } from './ring-painter'
import { writeSkyNames } from './sky-names'
import { inOneLine, writeNames, type Called } from './tongue-names'
import { OverlandWorld, acrossOf, citySize, isStation, keepFor, type OverlandSpot, type Renewed, whereIs } from './state'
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
  /** What a place with a game in it is called. */
  games: Readonly<Record<GameRole, string>>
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
  /** Zoomed out farther than the whole globe (marble view). */
  marble?: boolean
}

export interface OverlandCallbacks {
  onSelect: (spot: OverlandSpot | null) => void
  /** Somebody goes in there, or into open land. Says `false` if nothing is going to come of it. */
  onEnter: (at: At, spot: OverlandSpot | null) => boolean | void
  /** The places that somebody is close to, or on their way to, the likeliest first. Whoever has pictures of them can draw
   * them now. */
  onNear?: (spots: readonly OverlandSpot[]) => void
  /** They are on their way down into a village, or up out of one. */
  onDive?: (under: boolean) => void
  /** A town joins SkellyNet, and so many others have its line by now: none at first, and then one after the other. */
  onLinked?: (towns: number) => void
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
  /** Something about the same places has changed: they change on the map, and everything else goes on. Says whether that
   * is news to it. With other places it takes another map, since the land is painted around them. */
  renew: (world: OverlandWorld) => boolean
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
  /** Steps back so far that one sees whom a new hub is linked to, and lets its lines go out to them. */
  join: (villageId: string) => void
  /** Turns the whole globe to where a language is at home. */
  turnTo: (code: string) => void
  /** Turns to a place, sends Skelly there and says what there is to know about it. */
  visit: (spot: OverlandSpot) => void
  /** In, wherever Skelly is: down there in one movement. */
  goIn: (spot: OverlandSpot) => void
  /** Panels lie over so much of the map, in CSS pixels: its middle is the middle of the rest. */
  keepClear: (under: Covered) => void
  makeRoomForCard: (spot: OverlandSpot, cardRect: DOMRect) => void
  /** All of these are only there where something can be drawn. Whether somebody is on the way down into a village. */
  diving?: () => boolean
  /** Here is the village that they are on the way to: says when they are down there, or that they have turned around. */
  land?: (portrait: Portrait) => Promise<boolean>
  /** Nothing has come of it, so it goes back up. */
  turnBack?: () => void
  /** What a village looks like that somebody may go to next, and whether that is known already. */
  portray?: (portrait: Portrait) => void
  portrays?: (place: string) => boolean
  /** Nobody is close to any of them now. */
  forget?: () => void
  /** What is to be seen at the moment. */
  picture?: HTMLCanvasElement
  wake: () => void
  isSleeping: () => boolean
  dispose: () => void
}

/** Somebody comes up out of a village: what it looks like, what of it they saw last, and where in it he was. */
export interface Rise { portrait: Portrait; sight: Sight; hero: Point }

/** A place on the screen: where, and how much there is of its light and of its picture. */
interface Seen extends Shown { x: number; y: number; facing: number; light: number; picture: number }

const MIN_FRAME_MS = 1000 / 60
/** Ambient shimmer/wave cadence when the camera and hero are still (~16 fps instead of 60 fps). */
const IDLE_FRAME_MS = 60
/** How long ambient motion (sparkles, waves, clouds) runs after the last input before sleeping. */
const IDLE_SLEEP_MS = 2500
/** Lightning goes on for a while longer, in few pictures a second. */
const DOZE_MS = 90_000
const DOZE_FRAME_MS = 125
/** How often it looks which panels lie over the map. */
const PANELS_MS = 160
/** After so many seconds it lets go of whatever nobody sees any more. */
const UNSEEN_S = 2.5

/** How far around Skelly the brambles are seen through on the map, in pixels of its art. */
const XRAY = 34
/** Free land without an end, in tiles, for whoever wants to see no brambles. */
const EVERYWHERE = 2000
/** Up to here, by how close it is to the map one walks on, one looks at the whole world. From here on it is a part of
 * the land. */
const HOUSES = 0.3
/** Up to here one sees the land from above, and from here on the map one walks on comes. The colors of languages have gone by
 * then. */
const ABOVE = 0.6
/** How large the lights of places are on the whole globe, compared with the land seen from above, and how many pixels more
 * they are across for whoever walks about. There the large places have pictures, and only small ones are lights. */
const FAR_OFF = 0.62, AFOOT = 3
/** How much there is of the lights that nobody is here for, compared with the others, and of the sights that lie between the
 * towns: there are more of those, and the towns are what somebody looks for. */
const COOLER = 0.88, QUIETER = 0.6
/** How thick the clouds are at most. One still sees what lies under them. */
const CLOUDY = 0.55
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
const POINTED = 0.6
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
/** Whoever goes in somewhere far away has Skelly with them by the time they are close, in seconds. */
const HURRY = 0.55
/** How far past the closest view of the map the wheel and two fingers go over a village before one is on the way down. */
const [GIVES, COMMITS] = [1.4, 1.2]
/** Within how many tiles of a place its village is meant, by whoever comes closer than that. */
const MEANT = 1.6
/** Without a village to go down to yet, one gets so much closer than the map goes, and from then on only so fast. */
const HOVERS = { from: 1.6, pace: 0.06, least: 0.4 }
/** How long villages have taken to be ready lately, in seconds: the way down takes about as long. */
let took = 0.9
/** What is known of a village before there is one: how large it is, and all of the land around it. */
const VILLAGE = { width: 40 * TILE, height: 30 * TILE }
const WHOLE = { left: (VILLAGE.width - COUNTRY.width * TILE) / 2, top: (VILLAGE.height - COUNTRY.height * TILE) / 2, width: COUNTRY.width * TILE, height: COUNTRY.height * TILE }
/** From where to where the soft edges of a village are filled in, by how much of the way down there is done. */
const SOLID = [0.6, 0.95] as const
/** How often it says which places one is close to, in seconds. */
const LOOKS_AHEAD = 0.25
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
  world: opened,
  callbacks,
  words,
  coveredRects,
  initialHero,
  initialEye,
  skipIntro = false,
  whole = false,
  rise = null,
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
  rise?: Rise | null
}): OverlandEngine {
  let world = opened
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
      renew(next) {
        const news = next !== world
        world = next
        return news
      },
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
      join() {},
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
  installOverlandBenchmark(() => globe)
  const globePainter = new GlobePainter(globe)
  const skellyNetPainter = new SkellyNetPainter()
  /** Where each of the languages that glow is spoken. */
  let reaches: ReadonlyMap<string, Uint8Array>
  const stage = new Stage()
  const marks = getMarks()
  // What was painted before somebody went down into a village is still there. With one more place on the map, the land
  // around that has changed: it is painted anew, and shown as it was until then.
  const before = takeLand(globe), places = placesIn(world.spots), same = before?.places === places
  reaches = before?.reaches ?? new Map()
  if (before && !same) before.client.dispose()
  const pageClient: PageClient = before && same ? before.client : createPageClient(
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
  let wholeState = isWhole(vp, eye.s)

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
  const sheets = new Map<string, Sheet>(before?.sheet ? [[before.sheet.at.key, before.sheet]] : [])
  const asked = new Set<string>()
  /** The page from before that has to be painted anew. */
  let stale = same ? null : before?.sheet ?? null
  const leaves = new Leaves((at, ask) => pageClient.leaf(at.row, at.col, ask), around, () => wake(), before?.leaves)
  if (!same) leaves.anew()
  /** The villages that are known as they are. */
  const portraits = new Portraits({ whereOf: ({ place, at }) => world.get(place)?.place ?? at, aside: id => aside(id), solid: id => solid(id) })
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
  let lastTagKey = ''
  let haloCache: { version: number; rings: { ring: OverlandWorld['rings'][number]; at: At; wide: number }[] } | null = null
  let haloVersion = 0

  const looks = (s: OverlandSpot) => looksOf({ id: s.place.id, lat: s.place.lat, lon: s.place.lon, icon: s.place.icon, isFlag: s.camp !== null, size: s.place.drawn ?? citySize(s.place), look: s.place.look ?? PLAIN, land: landUnder(s) }, orderOf(s))
  const landUnder = ({ place }: OverlandSpot) => { const { lat, lon } = whereIs(place); return KINDS[globe.ground[cellAt(lat, lon)] - 1] ?? 'temperate' }
  /** Whether one of the languages that glow is spoken there. */
  const lit = (s: OverlandSpot) => glowing === null || glowing.has(s)
  const landOnGlobe = (at: At) => globe.ground[cellAt(at.lat, at.lon)] > 0
  const base = () => baseScale(vp)
  const flat = () => isFlat(vp, eye.s, sheet !== null)
  const plane = () => sheet?.at ?? pageNear(eye.lat, eye.lon)
  const placeTile = (at: PageAt, s: OverlandSpot) => footOn(at, s.place)
  const seen = (at: At) => projectPoint(vp, eye, sheet?.at ?? null, at)
  const stood = (s: OverlandSpot) => {
    if (!flat()) return seen(s.place)
    const p = plane()
    const c = onPage(p, eye.lat, eye.lon)
    const q = placeTile(p, s)
    return { x: vp.cx + (q.x - c.x) * eye.s, y: vp.cy + (q.y - c.y) * eye.s, front: 1 }
  }

  /** Nobody wants to see any brambles, so all land looks as if it were free. */
  const bare = () => !view.layers.brambles
  /** The map of languages, if somebody wants to see one. */
  const chart = () => view.layers.languages ? view.chart ?? null : null

  const lights = (): Light[] =>
    bare() ? [{ power: 1, flare: 0, dry: 0 }] : world.rings.map(r => ({
      power: world.fresh(r),
      flare: r.flare,
      dry: clamp(Math.floor((0.7 - world.fresh(r)) / 0.7 * 4), 0, 3),
    }))

  function layOn(on: Sheet, quick = false): void {
    const list = bare() ? [{ x: PW / 2, y: PH / 2, r: EVERYWHERE, ring: 0 }] : world.spots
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
    if ((sheets.has(at.key) && stale?.at.key !== at.key) || asked.has(at.key) || disposed) return
    asked.add(at.key)
    const reqStart = performance.now()
    noteRenderEvent('page_requested', { key: at.key })
    void pageClient.request(at.row, at.col).then(page => {
      asked.delete(at.key)
      noteWorkerTiming('page', performance.now() - reqStart)
      if (!page || disposed) return
      const buildStart = performance.now()
      const localPlaces = world.near(at, 1700).map(s => {
        const p = onPage(at, s.place.lat, s.place.lon)
        return { x: Math.floor(p.x) + 0.5, y: Math.floor(p.y) + 1, wide: s.camp !== null ? 0 : extentOf(s)[0] / 2 / T }
      })
      const scene = sceneOfPage(page, localPlaces)
      const built: Sheet = { at, page, scene, used: performance.now() }
      if (stale?.at.key === at.key) {
        // It takes the place of the one from before without a gap.
        if (sheet === stale) { older = stale; fade = 0; sheet = built }
        stale = null
      }
      sheets.set(at.key, built)
      keepPages(2, built)
      layOn(built, true)
      noteRenderEvent('page_ready', { key: at.key, workerMs: Math.round(buildStart - reqStart), sceneMs: Math.round(performance.now() - buildStart) })
      wake()
    })
  }

  /** Lets go of the pages that were looked at longest ago, but for so many, the ones that are to be seen, and `next`. */
  function keepPages(most: number, next: Sheet | null = null): void {
    for (const one of [...sheets.values()].filter(one => one !== sheet && one !== older && one !== next).sort((a, b) => a.used - b.used)) {
      if (sheets.size > most) {
        one.scene.rest()
        sheets.delete(one.at.key)
      }
    }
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
    if (eye.s < base() * 0.3 && !flight && !way) return
    // On the way down there is only one that matters.
    const at = way ? pageNear(way.at.lat, way.at.lon) : pageNear(eye.lat, eye.lon)
    const on = sheet && onPage(sheet.at, eye.lat, eye.lon)
    const inside = on && Math.abs(on.x - PW / 2) < 24 && Math.abs(on.y - PH / 2) < 33
    if (sheet && (sheet.at.key === at.key || inside)) {
      if (sheet === stale) want(sheet.at)
      sheet.used = performance.now()
      return
    }
    if (eye.s > base() * 0.3 && !next) want(at)
    const page = sheets.get(at.key), here = page && way ? onPage(at, eye.lat, eye.lon) : null
    if (page && (!here || (here.x > 0 && here.y > 0 && here.x < PW && here.y < PH))) {
      older = sheet && on && on.x > 0 && on.y > 0 && on.x < PW && on.y < PH && eye.s > base() * 0.7 ? sheet : null
      fade = older ? 0 : 1
      // Nobody has seen the land up to here but from above.
      if (!sheet) arrived = still || eye.s < base() * GROUND_COMES[0] || way?.up ? 1 : 0
      sheet = page
      page.used = performance.now()
      layOn(page, true)
    } else if (on && (on.x < 0 || on.y < 0 || on.x > PW || on.y > PH)) {
      sheet = null
    }
  }

  /** What there is in and around a leaf of the map: free land, and places. */
  function around(at: PageAt, x: number, y: number): LeafAsk & { sign: string } {
    const near = world.near(offPage(at, x + LEAF / 2, y + LEAF / 2), 900).map(s => ({ s, ...placeTile(at, s) }))
    // It is painted for when a ring has grown as far as it does.
    const discs = bare() ? [{ x: x + LEAF / 2, y: y + LEAF / 2, r: EVERYWHERE, power: 1 }] : near.filter(({ s, x: px, y: py }) => s.goal > 0 && Math.hypot(px - x - LEAF / 2, py - y - LEAF / 2) < s.goal + LEAF + 4).map(({ s, x: px, y: py }) => ({ x: px, y: py, r: s.goal, power: Math.round(world.fresh(s.ring) * 6) / 6 }))
    const places = near.filter(({ x: px, y: py }) => px > x - 4 && py > y - 4 && px < x + LEAF + 4 && py < y + LEAF + 4).map(({ s, x: px, y: py }) => ({ x: px, y: py, wide: s.camp !== null ? 0.4 : extentOf(s)[0] / 2 / T * 0.7, tilled: s.camp === null && world.look(s) === 'free' }))
    return { x, y, discs, places, sign: [...discs.map(({ x: px, y: py, r, power }) => [px, py, r.toFixed(1), power.toFixed(1)].join(',')), ...places.map(({ x: px, y: py, tilled }) => `${px},${py},${tilled}`)].join(' ') }
  }
  /** Whoever is on their way to where the leaves are finds them there, and so does whoever stands before that. */
  function turnLeaves(dt: number): void {
    leaves.tick(dt, still)
    const to = way ? { at: way.dive.goal, s: Math.min(way.dive.s1, closest(vp)) } : flight ? { at: flight.b, s: flight.s1 } : wish ? { at: wish.at ? { lat: wish.at.lat + (eye.lat - wish.at.lat) * eye.s / wish.s, lon: turned(wish.at.lon + turned(eye.lon - wish.at.lon) * eye.s / wish.s) } : eye, s: wish.s } : { at: eye, s: eye.s }
    if (!sheet || Math.max(to.s, eye.s) < base() * 1.15) return
    const s = Math.max(to.s, leavesFrom(vp)), { x, y } = onPage(sheet.at, to.at.lat, to.at.lon)
    if (x < 0 || y < 0 || x > PW || y > PH) return
    leaves.want(sheet.at, { x: x + (vp.width / 2 - vp.cx) / s, y: y + (vp.height / 2 - vp.cy) / s }, vp.width / s / 2 + 1, vp.height / s / 2 + 1)
  }

  function syncWorld(quick = false): void {
    leaves.again()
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
    layOver(way, isWet, Math.max(TINY * (flat() ? heroGrain(vp, eye.s) : globeHero()) / eye.s * KM, paceFrom(nearness(vp, eye.s)) * 0.1))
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
    if (!attended || follow || flight || way || still || flat()) { turning = false; return }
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
    const lat = clamp(eye.lat - k.y * by, -MAX_GLOBE_LAT, MAX_GLOBE_LAT)
    const lon = turned(eye.lon + k.x * by / Math.max(0.25, Math.cos(lat * RAD)))
    setEyeQuat(eye, quatFromAt(lat, lon))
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

  function flyTo(to: At, s1: number, then?: () => void): void {
    if (way) return
    wish = null
    follow = false
    if (still) {
      setEyeQuat(eye, quatFromAt(clamp(to.lat, -84, 84), turned(to.lon)))
      eye.s = clamp(s1, farthest(vp), closest(vp))
      if (s1 > base() * 0.6) want(pageNear(to.lat, to.lon))
      flight = null
      then?.()
      wake()
      return
    }
    pace = 0
    flight = planFlight(vp, eye, to, clamp(s1, farthest(vp), closest(vp)), then)
    if (s1 > base() * 0.6) want(pageNear(to.lat, to.lon))
    wake()
  }

  function zoomTo(s: number, px = vp.cx, py = vp.cy, most = closest(vp)): void {
    if (way) return
    flight = null
    const to = clamp(s, farthest(vp), most)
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
  const placeGrid = (near: number) => { const P = globeGrid(); return P + (placeGrain(vp, eye.s) - P) * near }

  /** Whether the way leads to a place, or comes from there. */
  const isMeant = (id: string): boolean => way !== null && (way.place === id || way.portrait?.place === id)
  /** How much there is of a place, for whoever leaves the map for another one: less and less. */
  const aside = (id: string): number => way && !isMeant(id) ? 1 - coming(eye.s, closest(vp), closest(vp) * HOVERS.from) : 1
  /** How much of the edges of its village is there for whoever is about to see nothing else: down there it has none. */
  const solid = (id: string): number => way && isMeant(id) ? coming(eye.s, way.full * SOLID[0], way.full * SOLID[1]) : 0
  /** How much there is of its sign: none of it where its village is to be seen. */
  const signOf = ({ place: { id } }: OverlandSpot): number => (1 - portraits.much(id, vp, eye.s)) * aside(id)

  function actorsOn(at: PageAt, cx: number, cy: number, vw: number, vh: number): Actor[] {
    const list: Actor[] = [], close = eye.s / base(), whole = eye.s / vp.fit, here = coming(close, ...PLACES_COME)
    for (const one of presence.seen) {
      const { s, as } = one, picture = presence.picture(s) * here * signOf(s)
      const p = placeTile(at, s)
      const x = p.x * T
      const y = p.y * T
      if (x < cx - 90 || x > cx + vw + 90 || y < cy - 60 || y > cy + vh + 90) continue
      // Where there is no room for a picture, or not yet, there is its light.
      const light = presence.light(one, close, whole) * (1 - presence.picture(s)) * here * signOf(s)
      if (light > 0.02) {
        list.push({
          x,
          foot: y,
          y: y - 2,
          draw: (paper, ox, oy) => {
            const [X, Y] = [Math.round(x - ox), Math.round(y - oy)]
            drawMark(paper, one, X, Y, 1, light)
            if (!s.place.capital) return
            paper.globalAlpha = light
            paper.drawImage(marks.star, X - (marks.star.width >> 1), Y - (marks.star.height >> 1))
            paper.globalAlpha = 1
          },
        })
      }
      if (picture <= 0.02) continue
      const seen = looks(s)
      // Somebody has told about it.
      if (s.told && as !== 'free') {
        list.push({
          x,
          foot: y,
          y: 1e6,
          draw: (paper, ox, oy) => {
            const bob = still ? 0 : Math.round(Math.sin(clock * 3 + p.x) * 2)
            paper.globalAlpha = picture
            paper.drawImage(marks.asking, Math.round(x - ox) - 8 + (seen.w >> 1), Math.round(y - oy) - 34 + bob)
            paper.globalAlpha = 1
          },
        })
      }
      const knot = as === 'free' ? knots.get(s) ?? 0 : 0, caught = as !== 'free' && !bare()
      list.push({
        x,
        foot: y,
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
          if (caught) {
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

    return list
  }
  /** How large a pixel of him is: as large as in the village by the time he is there. */
  const himGrain = (): number => {
    const grain = heroGrain(vp, eye.s), from = closest(vp)
    if (!way || eye.s <= from) return grain
    const down = way.up ? way.dive.from.s : way.dive.s1
    return grain + (down / PER_TILE - grain) * clamp(Math.log(eye.s / from) / Math.log(down / from), 0, 1)
  }
  const heroActor = (at: PageAt): Actor => ({
    y: onPage(at, hero.lat, hero.lon).y * T,
    draw: (paper, ox, oy) => traveller.draw(paper, hero, spot => { const { x, y } = onPage(at, spot.lat, spot.lon); return { x: x * T - ox, y: y * T - oy, front: 1 } }, 1, hero),
  })

  /** Where the map is drawn first when its scale lies between two whole ones: larger than it has to be, in whole pixels,
   * and then a little smaller. Otherwise its pixels would be of different sizes, and flicker as one comes closer. */
  const between = document.createElement('canvas').getContext('2d')
  /** Whether the last picture needed that. */
  let halfway = false
  /** Lays what was drawn at its own size on the screen, `q` times as large. */
  function lay(from: HTMLCanvasElement, vw: number, vh: number, q: number, ox: number, oy: number, alpha: number): void {
    const whole = Math.abs(q - Math.round(q)) < 0.001
    front.globalAlpha = alpha
    front.imageSmoothingEnabled = false
    const activelyZooming = flight !== null || way !== null || wish !== null || pinch !== null || turning
    // During active zoom, draw directly instead of allocating/blitting a 2x-4x supersampling canvas twice per frame;
    // once motion stops, full supersampled sharpness applies whenever scale is fractional.
    halfway = !whole && q <= 4 && !activelyZooming
    if (!halfway || !between) front.drawImage(from, 0, 0, vw, vh, whole ? Math.round(ox) : ox, whole ? Math.round(oy) : oy, vw * q, vh * q)
    else {
      const up = Math.ceil(q), [w, h] = [vw * up, vh * up], had = between.canvas, [wide, tall] = [Math.max(had.width, w), Math.max(had.height, h)]
      if (wide * tall > w * h * ROOMY) { had.width = w; had.height = h } else if (wide > had.width || tall > had.height) { had.width = wide; had.height = tall }
      between.imageSmoothingEnabled = false
      between.globalCompositeOperation = 'copy'
      between.drawImage(from, 0, 0, vw, vh, 0, 0, w, h)
      front.imageSmoothingEnabled = true
      front.drawImage(between.canvas, 0, 0, w, h, ox, oy, vw * q, vh * q)
      front.imageSmoothingEnabled = false
    }
    front.globalAlpha = 1
  }

  /** Where the leaves are put together, one of their pixels for one of its own. */
  const fine = document.createElement('canvas').getContext('2d')
  function drawLeaves(on: Sheet, alpha: number): void {
    if (!fine) return
    const q = eye.s / LT, p = onPage(on.at, eye.lat, eye.lon), left = p.x * LT - vp.cx / q, top = p.y * LT - vp.cy / q, [cx, cy] = [Math.floor(left), Math.floor(top)]
    const [vw, vh] = [Math.ceil(vp.width / q) + 2, Math.ceil(vp.height / q) + 2], { canvas: paper } = fine
    if (paper.width < vw || paper.height < vh || paper.width * paper.height > vw * vh * ROOMY) { paper.width = vw; paper.height = vh }
    leaves.draw(fine, on.at, cx, cy, vw, vh, still ? null : clock)
    lay(paper, vw, vh, q, (cx - left) * q, (cy - top) * q, alpha)
  }
  /** Whoever and whatever stands on the leaves. They have pixels of their own size, so they are drawn on the screen itself. */
  function drawStanding(on: Sheet): void {
    const p = onPage(on.at, eye.lat, eye.lon), q = placeGrain(vp, eye.s), grain = himGrain(), spotOf = (x: number, y: number) => ({ x: vp.cx + (x - p.x) * eye.s, y: vp.cy + (y - p.y) * eye.s })
    const [left, top, right, bottom] = [p.x - vp.cx / eye.s, p.y - vp.cy / eye.s, p.x + (vp.width - vp.cx) / eye.s, p.y + (vp.height - vp.cy) / eye.s]
    if (!still) on.scene.sparks(clock, left, top, right, bottom, (x, y, up, size, tone) => { const spot = spotOf(x, y); front.setTransform(q * 0.6, 0, 0, q * 0.6, Math.round(spot.x), Math.round(spot.y)); spark(front, 0, -Math.round(up), size, tone) })
    for (const one of presence.seen) {
      const { x, y } = placeTile(on.at, one.s), picture = presence.picture(one.s) * signOf(one.s)
      if (picture > 0.02 && one.as !== 'free') { front.setTransform(1, 0, 0, 1, 0, 0); drawShine({ ...one, ...spotOf(x, y), picture }, 1, 1) }
    }
    const actors = actorsOn(on.at, Math.floor(left * T), Math.floor(top * T), Math.ceil((right - left) * T), Math.ceil((bottom - top) * T)), him = onPage(on.at, hero.lat, hero.lon).y * T
    for (const actor of [...actors, null].sort((a, b) => (a?.y ?? him) - (b?.y ?? him))) {
      if (!actor) { front.setTransform(1, 0, 0, 1, 0, 0); front.globalAlpha = 1; traveller.draw(front, hero, seen, grain, hero); continue }
      const [x, foot] = [actor.x ?? 0, actor.foot ?? 0], spot = spotOf(x / T, foot / T)
      front.setTransform(q, 0, 0, q, Math.round(spot.x), Math.round(spot.y))
      actor.draw(front, x, foot)
    }
    front.setTransform(1, 0, 0, 1, 0, 0)
    front.globalAlpha = 1
  }

  /** `bare`: whatever stands on it is drawn later, over all of it. */
  function drawSheet(on: Sheet, alpha: number, bare = false): void {
    const q = eye.s / T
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
    on.scene.paint(stage, cx, cy, vw, vh, still ? 0 : clock, bare ? [] : [...actorsOn(on.at, cx, cy, vw, vh), heroActor(on.at)], {
      xray: under && !bare ? { x: h.x * T, y: h.y * T - 11, reach: XRAY } : null,
      share: clamp(MOST_BRAMBLES / (vp.width * vp.height / eye.s ** 2 * BRAMBLED), 0.2, 1),
      // Where there are people, there is light, and one can see it through the brambles.
      glows: presence.seen.flatMap(({ s, as }) => { const much = presence.picture(s); return as === 'free' || !lit(s) || much < 0.02 ? [] : [{ ...placeTile(on.at, s), wide: extentOf(s)[0] * 2 + 34, much }] }),
      standing: coming(eye.s / base(), ...THINGS_COME),
    })
    lay(stage.canvas, vw, vh, q, (cx - left) * q, (cy - top) * q, alpha)
  }

  const covers = (on: Sheet): boolean => {
    const p = onPage(on.at, eye.lat, eye.lon)
    return p.x - vp.cx / eye.s > 0 && p.y - vp.cy / eye.s > 0 && p.x + (vp.width - vp.cx) / eye.s < PW && p.y + (vp.height - vp.cy) / eye.s < PH
  }

  function drawHalos(): void {
    const far = clamp(1.4 - eye.s / (base() * 0.3), 0, 1)
    if (!far || bare()) return
    if (haloCache?.version !== haloVersion) {
      haloCache = {
        version: haloVersion,
        rings: world.rings.map(ring => {
          let lat = 0, lon = 0, wide = 0
          const h = ring.heart.place
          for (const m of ring.members) {
            lat += m.place.lat
            lon += turned(m.place.lon - h.lon)
          }
          const at = { lat: lat / ring.members.length, lon: h.lon + lon / ring.members.length }
          for (const m of ring.members) wide = Math.max(wide, kmTo(at, m.place) / KM + m.r)
          return { ring, at, wide }
        }),
      }
    }
    front.globalCompositeOperation = 'lighter'
    for (const { ring, at, wide } of haloCache.rings) {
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
  /** To how many towns the line of the one that joins had got in the last picture. */
  let links: number | null = null
  /** How many of its own pixels the light of a place is across at the moment. From far off there is less room for all of
   * them, and least at the edge of the globe, which one sees from the side: `facing` is 0 there and 1 in the middle. The one
   * that is pointed at is a little larger. */
  const cellsOf = (s: OverlandSpot, facing = 1): number => {
    const close = eye.s / base(), room = (FAR_OFF + (1 - FAR_OFF) * coming(close, 0.02, 0.1)) * clamp(eye.s / vp.fit, 0.5, 1) * (0.5 + 0.5 * coming(facing, 0, 0.6))
    return Math.max(2, Math.round(acrossOf(s.place) * room + AFOOT * coming(close, 0.2, 0.7))) + (s === hovered || s === shown ? 2 : 0)
  }
  /** What stands for a place that is more than a city: the learner's own, a sight, or a station. */
  function signFor({ s, weight }: Shown): HTMLCanvasElement | null {
    const { warm, pale } = marks.gems[eye.s < base() * PICTURES_GROW[0] ? 0 : 1]
    if (weight >= 9) return s.camp !== null ? marks.flag : s.place.village ? marks.free : warm
    if (isStation(s.place)) return marks.station
    return !s.place.icon ? null : lit(s) || s === hovered || s === shown ? warm : pale
  }
  /** How large one of the pixels is that the lights are drawn in: those of the map on the map, and larger ones on the globe. */
  const lightGrid = () => eye.s > base() * PLACES_COME[1] ? placeGrain(vp, eye.s) : lightGrain(vp)
  /** How far the light of a place reaches from its middle, with the line around it. */
  const halfOf = (one: Shown, facing: number): number => Math.max(cellsOf(one.s, facing) + 2, signFor(one)?.width ?? 0) / 2 * lightGrid()
  /** The light of a place, and its sign, around a spot of `on`, where one of their pixels is `k` wide. */
  function drawMark(on: CanvasRenderingContext2D, one: Shown, x: number, y: number, k: number, shows: number, facing = 1): void {
    if (shows < 0.02) return
    const { s, weight } = one, first = s === hovered || s === shown, own = weight >= 9, warm = own || first || lit(s), cells = cellsOf(s, facing), sign = signFor(one)
    const put = (art: HTMLCanvasElement, grain: number) => on.drawImage(art, Math.round(x - art.width * grain / 2), Math.round(y - art.height * grain / 2), Math.round(art.width * grain), Math.round(art.height * grain))
    // A house of their own stands in the light of its city, where that is larger.
    if (!sign || (own && cells > sign.width - 2)) {
      if (warm && cells > 4) {
        const r = cells * k * 1.7
        on.globalAlpha = shows * 0.34
        on.drawImage(marks.halo, x - r, y - r, r * 2, r * 2)
      }
      on.globalAlpha = shows * (warm ? 1 : COOLER)
      put(lightOf(cells, warm), k)
    }
    on.globalAlpha = shows * (own || first || !s.place.icon ? 1 : QUIETER)
    if (sign) put(sign, first ? k * 1.4 : k)
    on.globalAlpha = 1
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
    const here = presence.seen.flatMap((one): Seen[] => {
      const { x, y, front: facing } = standsAt(one.s, near)
      return facing < 0.06 || x < -160 || y < -160 || x > vp.width + 160 || y > vp.height + 160 ? [] : [{ ...one, x, y, facing, light: (one.s === hovered || one.s === shown ? 1 : presence.light(one, close, whole) * Math.min(1, facing * 4)) * signOf(one.s), picture: presence.picture(one.s) * signOf(one.s) }]
    })
    const pictured = here.filter(({ picture }) => picture > 0.02).sort((a, b) => a.y - b.y)
    for (const one of pictured) drawShine(one, much * (1 - coming(ground, 0, 0.8)), near)
    // Small lights lie on top of large ones, so that all of them can be seen, and the learner's own on top of all.
    const [own, others] = [here.filter(({ weight }) => weight >= 9), here.filter(({ weight }) => weight < 9)]
    for (const one of [...others.sort((a, b) => acrossOf(b.s.place) - acrossOf(a.s.place)), ...own]) drawLight(one, whole, much)
    for (const one of pictured) drawPicture(one, much, near)
    front.globalAlpha = 1
    skellyNetPainter.drawOver(front)
    front.globalAlpha = much
    drawHero()
  }
  function drawLight(one: Seen, whole: number, much: number): void {
    const { s, star, x, y, light, picture } = one, dot = lightGrain(vp), first = s === hovered || s === shown, gone = 1 - picture
    drawMark(front, one, x, y, dot, much * light * gone, one.facing)
    if (star) {
      // From far off there is only room for its middle.
      const points = first ? 1 : coming(whole, STARRY * 0.8, STARRY * 1.3), there = much * coming(whole, ...LIGHTS_COME) * gone, fine = Math.max(1, dot * 0.5) * (first ? 1.5 : 1)
      for (const [art, shows] of [[marks.speck, there * (1 - points)], [marks.star, there * points]] as const) {
        if (shows < 0.02) continue
        front.globalAlpha = shows
        front.drawImage(art, Math.round(x - art.width * fine / 2), Math.round(y - art.height * fine / 2), Math.round(art.width * fine), Math.round(art.height * fine))
      }
    }
    if (s === shown && gone > 0) {
      const ring = ringOf(Math.max(11, cellsOf(s, one.facing) + 6)), r = ring.width * dot * (still ? 1 : 1 + 0.08 * Math.sin(clock * 5)) / 2
      front.globalAlpha = much * gone
      front.drawImage(ring, x - r, y - r, r * 2, r * 2)
    }
    front.globalAlpha = much
  }

  /** Halfway down, places are houses, drawn in the same pixels as the land they stand on, with light around them. On the
   * way to the map they grow to the size that they have there. */
  function drawShine({ s, as, x, y, picture }: Pick<Seen, 's' | 'as' | 'x' | 'y' | 'picture'>, much: number, near: number): void {
    const q = placeGrid(near), first = s === hovered || s === shown
    if (as !== 'free' && !lit(s) && !first) return
    const r = (extentOf(s)[0] * 0.7 + 20) * q * (first ? 1.3 : 1)
    front.globalAlpha = much * picture * (first ? 0.9 : 0.5)
    front.drawImage(marks.halo, x - r, y - 6 * q - r * 0.8, r * 2, r * 1.6)
  }
  function drawPicture({ s, as, picture, x, y }: Seen, much: number, near: number): void {
    const q = placeGrid(near), art = looks(s), { star } = marks, [picked, dx, dy] = as === 'free' || bare() ? [art.free[0], 0, 0] : [art.snared, art.dx, art.dy]
    const [left, top] = [Math.round(x - (art.w >> 1) * q), Math.round(y + (8 - art.h + (1 - picture) * 4) * q)]
    front.globalAlpha = much * picture
    front.drawImage(picked, left - Math.round(dx * q), top - Math.round(dy * q), Math.round(picked.width * q), Math.round(picked.height * q))
    if (s.place.capital) front.drawImage(star, Math.round(x - (star.width >> 1) * q), Math.round(top - (star.height + 1) * q), Math.round(star.width * q), Math.round(star.height * q))
  }

  /** How large a pixel of him is on the globe. Beside one that is only a marble he would be a giant. */
  const globeHero = () => Math.max(1, Math.round(Math.max(vp.kmin, Math.round(vp.ratio * 1.5)) * clamp(eye.s / vp.fit, 0.3, 1)))
  function drawHero(): void { if (seen(hero).front > 0.05) traveller.draw(front, hero, seen, eye.s > closest(vp) ? himGrain() : globeHero(), hero) }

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
    // Skip expensive high-res coast rasterization while actively diving, flying, or zooming — fetch once settled.
    if (looking || step > 0.13 || way !== null || flight !== null || wish !== null || pinch !== null || turning) return
    const across = step / Math.max(0.12, Math.cos(eye.lat * RAD)), has = globePainter.coast?.window
    if (has && has.down < step * 1.7 && has.down > step * 0.45) {
      const [middle, up] = [turned(has.west + has.across * has.width / 2 - eye.lon), has.north - has.down * has.height / 2 - eye.lat]
      if (Math.abs(middle) + across * wide * 0.55 < has.across * has.width / 2 && Math.abs(up) + step * tall * 0.55 < has.down * has.height / 2) return
    }
    looking = true
    const coastStart = performance.now()
    const [width, height] = [Math.min(2200, Math.ceil(wide * 1.7)), Math.min(1600, Math.ceil(tall * 1.7), Math.ceil(180 / step))]
    noteRenderEvent('coast_requested', { size: `${width}x${height}` })
    void pageClient.coast({ west: eye.lon - across * width / 2, north: eye.lat + step * height / 2, across, down: step, width, height }).then(coast => {
      looking = false
      noteWorkerTiming('coast', performance.now() - coastStart)
      if (!coast || disposed) return
      globePainter.coast = coast
      noteRenderEvent('coast_ready', { size: `${width}x${height}`, ms: Math.round(performance.now() - coastStart) })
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
      for (const one of sheets.values()) one.scene.rest()
      letGo(between?.canvas, fine?.canvas)
      leaves.keep(0)
      if (!moves && eye.s < base() * 0.1) { sheet = older = null; keepPages(1) }
    } else if (!moves && !halfway) letGo(between?.canvas)
  }
  function drawWorld(): { globe: number; sheet: number; leaves: number; network: number; places: number } {
    let globeMs = 0, sheetMs = 0, leavesMs = 0, networkMs = 0, placesMs = 0
    const alpha = sheet ? coming(eye.s / base(), ...GROUND_COMES) * soft(arrived) : 0
    // A village with its land can be all that there is to see.
    const alone = portraits.hides(vp, eye, plane())
    // While one page of the map takes the place of another, the first one is still under it.
    globeSeen = !alone && !(sheet && alpha === 1 && (fade === 1 ? covers(sheet) : older !== null && covers(older)))
    let gw = 0, gh = 0, P = globeGrid(), clouds = 0
    if (globeSeen) {
      const t0 = performance.now()
      globeGone = 0
      if (globeStale) {
        layGlobe()
        haloVersion += 1
        globeStale = false
      }
      gw = Math.ceil(vp.width / P)
      gh = Math.ceil(vp.height / P)
      lookCloser((ROUND * eye.s) / P, gw, gh)
      // From close by one wants to see the land, and not where a language is spoken.
      globePainter.tint = view.layers.languages ? 1 - coming(eye.s / base(), HOUSES, ABOVE) : 0
      globePainter.moment = new Date(view.moment ?? Date.now())
      // Whoever steps back sees more of the sky.
      globePainter.focal = Math.min(gw, gh) * (1.05 + 0.3 * clamp(eye.s / vp.fit, 0, 1))
      // Clouds are in the way of whoever wants to find a place.
      clouds = clamp(1.7 - eye.s / vp.fit / 1.6, 0, 1) * CLOUDY
      globePainter.paint({ eye, radius: ROUND * eye.s / P, width: gw, height: gh, cx: vp.cx / P, cy: vp.cy / P }, still ? 0 : clock, clouds, still)
      front.imageSmoothingEnabled = false
      front.drawImage(globePainter.canvas, 0, 0, gw, gh, 0, 0, gw * P, gh * P)
      if (alpha < 1) {
        drawHalos()
      }
      globeMs = performance.now() - t0
    }
    // From close by the land is drawn on its leaves. Until they are there one sees the same from farther off, only larger.
    const closer = sheet && alpha === 1 ? coming(eye.s, leavesFrom(vp), leavesTo(vp)) : 0
    if (sheet && alpha > 0 && !alone) {
      const p = onPage(sheet.at, eye.lat, eye.lon), done = closer === 1 && fade === 1 && leaves.covers(sheet.at, p.x - vp.cx / eye.s, p.y - vp.cy / eye.s, p.x + (vp.width - vp.cx) / eye.s, p.y + (vp.height - vp.cy) / eye.s)
      const ts = performance.now()
      if (older && fade < 1) drawSheet(older, alpha, closer > 0)
      if (!done) drawSheet(sheet, older ? alpha * soft(fade) : alpha, closer > 0)
      sheetMs = performance.now() - ts
      if (closer > 0) {
        const tl = performance.now()
        drawLeaves(sheet, closer)
        leavesMs = performance.now() - tl
      }
    }
    const tn = performance.now()
    if (!view.layers.network && !skellyNetPainter.joining) skellyNetPainter.hide()
    else if (!alone) {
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
        placeOf: id => {
          const spot = world.get(id), picture = spot ? presence.picture(spot) : 0
          return spot ? { at: spot.place, houses: picture > 0 ? looks(spot).free[0] : null, picture, sign: signOf(spot), light: (cellsOf(spot, flat() ? 1 : seen(spot.place).front) / 2 + 1) * lightGrid() } : null
        },
        hold: flight !== null || way !== null,
      })
    }
    networkMs = performance.now() - tn
    const tp = performance.now()
    portraits.draw(front, vp, eye, plane())
    if (sheet && closer > 0) drawStanding(sheet)
    // Places never leave the screen on the way from the globe to the map: they go when the same ones are there.
    const over = alone ? 0 : 1 - coming(alpha * coming(eye.s / base(), ...PLACES_COME), 0.8, 1)
    if (over > 0) {
      drawPlaces(over, alpha)
      front.globalAlpha = 1
    }
    skellyNetPainter.drawOver(front)
    if (alone && closer === 0) drawHero()
    drawThread()
    // Down there it may be evening, or night.
    const light = way?.portrait ? portraits.light(way.portrait.place, vp, eye.s) : null
    if (light) {
      front.globalCompositeOperation = 'multiply'
      front.fillStyle = cssFrom(light)
      front.fillRect(0, 0, vp.width, vp.height)
      front.globalCompositeOperation = 'source-over'
    }
    placesMs = performance.now() - tp
    noteRenderScene({
      scene: 'overland',
      viewport: `${vp.width}x${vp.height}`,
      dpr: vp.ratio,
      globeSize: globeSeen ? `${gw}x${gh}` : '0x0',
      globeGrain: P,
      zoomScale: Math.round((eye.s / vp.fit) * 100) / 100,
      diving: way !== null,
      sheetLoaded: sheet !== null,
      clouds: Math.round(clouds * 100) / 100,
      thunder: globePainter.thunder.length,
      tongues: globePainter.tongues.length,
      discs: world.spots.length,
    })
    return { globe: globeMs, sheet: sheetMs, leaves: leavesMs, network: networkMs, places: placesMs }
  }

  // --- Names ---
  // What comes from the keys, or from a finger, has come down on nothing before.
  const placeNames = writePlaceNames(tagsHost, (spot, event) => { if (event.detail === 0 || spot === pressing) pressName(spot, event.detail > 1) })
  const names = writeNames(tagsHost, at => { const { x, y, front } = seen(at); return { x: x / vp.ratio, y: y / vp.ratio, front } }, 34, (code, own) => chart()?.among?.has(code) === false ? null : words().tongue(code, own))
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
    // Whoever is on the way down has read them.
    if (way && (way.up ? eye.s > closest(vp) : performance.now() - way.since > 200)) { lastTagKey = ''; placeNames.hide(); skyNames.hide(); names.hide(); return }
    const taken = panels()
    const dynamicTags = presence.moving || way !== null || skellyNetPainter.joining || globeStale
    const qTag = eyeQuat(eye)
    const tagKey = dynamicTags
      ? ''
      : `${vp.width}|${vp.height}|${vp.cx}|${vp.cy}|${qTag[0].toFixed(5)}|${qTag[1].toFixed(5)}|${qTag[2].toFixed(5)}|${qTag[3].toFixed(5)}|${eye.s.toFixed(3)}|${hero.lat.toFixed(4)}|${hero.lon.toFixed(4)}|${shown?.place.id ?? ''}|${hovered?.place.id ?? ''}|${there?.place.id ?? ''}|${askedAt}|${view.layers.names}|${view.layers.games}|${view.layers.skyNames}|${view.layers.languages}|${view.chart ? 1 : 0}|${skellyNetPainter.naming.size}`
    if (tagKey !== '' && tagKey === lastTagKey) return
    lastTagKey = tagKey
    const closeness = eye.s / base(), far = closeness < HOUSES, { layers } = view
    if (far && layers.skyNames) writeSky(taken)
    else skyNames.hide()
    // On a marble nobody can tell where he is.
    const stands = eye.s / vp.fit < POINTED ? null : there
    const [him, size] = [seen(hero), (eye.s > closest(vp) ? himGrain() : globeHero()) / vp.ratio]
    const around = { x: him.x / vp.ratio, y: him.y / vp.ratio - PERSON.height * size / 2, w: PERSON.width * size, h: PERSON.height * size }
    const written = placeNames.place(presence.seen.flatMap((one): PlaceName[] => {
      const { s, as, weight, size } = one, here = s === stands, pointed = s === hovered || s === shown || skellyNetPainter.naming.has(s.place.id)
      // Signs also stand under the light of a place that there is no room for a picture of.
      const games = layers.games ? s.games : [], bare = !layers.names || (s.camp !== null && !s.place.name), light = far || games.length > 0 ? presence.light(one, closeness, eye.s / vp.fit) : 0
      if (!here && !pointed && ((bare && games.length === 0) || Math.max(presence.picture(s), light) < 0.6)) return []
      const p = stood(s)
      if (p.front < 0.16 || p.x < -60 || p.y < -30 || p.x > vp.width + 60 || p.y > vp.height + 30) return []
      const drop = presence.picture(s) < 0.5 ? halfOf(one, p.front) + vp.ratio : closeness > 0.84 ? 9 * placeGrain(vp, eye.s) : 8 * globeGrid()
      return [{
        spot: s, text: here ? words().enter(s) : words().named(s), x: p.x / vp.ratio, y: (p.y + drop) / vp.ratio, size, far, here, pointed, bare,
        signs: games.map(role => ({ glyph: gameSign(role), word: words().games[role] })),
        kind: as === 'free' ? (s.camp !== null ? 'flag' : 'free') : s.place.icon ? 'sight' : 'tangled',
        order: here ? -3 : pointed ? -2 : weight >= 9 || games.length > 0 ? -1 : s.place.city ?? 2000 - weight * 100,
      }]
    }), taken, him.front > 0.05 ? around : null)
    // Those of languages find room around them.
    if (far && chart()) names.place(written)
    else names.hide()
  }

  // --- Frame loop with 60 fps cap & idle sleep ---
  function hasActiveMotion(): boolean {
    if (skellyNetPainter.joining) return true
    if (flight || way || journey || wish || turning || portraits.moving || leaves.moving || traveller.moving || held.size > 0 || fade < 1 || arrived < 1 || presence.moving || (globeSeen && globePainter.unfinished) || under !== clear) return true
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
    vp = measured(under)
    if (canvas.width !== vp.width || canvas.height !== vp.height) {
      canvas.width = vp.width
      canvas.height = vp.height
    }
    // All of the globe stays all of the globe, whatever room there is for it — including in-flight zoom targets.
    const maxScale = way ? Infinity : closest(vp)
    eye.s = clamp(scaleForRefit(eye.s, before, vp), farthest(vp), maxScale)
    if (wish) wish.s = clamp(scaleForRefit(wish.s, before, vp), farthest(vp), maxScale)
    if (pinch) pinch.s = clamp(scaleForRefit(pinch.s, before, vp), farthest(vp), maxScale)
    if (flight) {
      flight.s0 = clamp(scaleForRefit(flight.s0, before, vp), farthest(vp), maxScale)
      flight.s1 = clamp(scaleForRefit(flight.s1, before, vp), farthest(vp), maxScale)
    }
    if (way && !way.up && (before.width !== vp.width || before.height !== vp.height)) { way.full = groundScale(way.portrait); way.dive = new Dive(vp, eye, way.dive.goal, way.full) }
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
  let hasGrowth = false
  function tick(dt: number): void {
    clock += dt
    makeRoom(dt)
    let moving = false
    // Whatever has changed about the land changes before the eyes of whoever comes back to it.
    if (way?.up) growDelay = Math.max(growDelay, hasGrowth ? 0.3 : 0)
    else if (growDelay > 0) {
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

    if (way) goOn(dt)
    else if (flight) {
      const on = flight, goal = pageNear(on.b.lat, on.b.lon), done = stepFlight(on, dt, vp, eye, sheets.has(goal.key))
      // On the way to Skelly it may be another page by now, because he has gone on.
      if (on.s1 > base() * 0.6 && on.t > on.long / 2) want(goal)
      if (done) {
        flight = null
        on.then?.()
      }
    } else if (wish) {
      const w = wish, next = glide(eye.s, w.s, pace, dt)
      eye.s = next.s
      pace = next.pace
      if (next.done) wish = null
      if (w.at && !follow) pinPoint(vp, eye, sheet?.at ?? null, w.at, w.px, w.py)
    } else pace = 0

    const strolls = !steps && walkByKeys(dt)
    if (steps) stepOn(dt)
    else go(dt)
    traveller.tick(dt, hero, { afloat: hero.afloat, haste: steps ? (steps.k < 1 ? 0.7 : 0) : journey ? Math.min(1.2, journey.pace / paceFrom(nearness(vp, eye.s))) : strolls ? 0.5 : 0, still })
    if (!way && !flight && eye.s > base() * 0.62 && Math.abs(eye.lat) > 84) {
      setEyeQuat(eye, quatFromAt(clamp(eye.lat, -84, 84), eye.lon))
    }
    following = follow && !flight && !way ? Math.min(1, following + dt / FOLLOWS) : 0
    if (following > 0) {
      const k = 1 - Math.exp(-dt * 5 * soft(following))
      const nextLat = eye.lat + (hero.lat - eye.lat) * k
      const nextLon = turned(eye.lon + turned(hero.lon - eye.lon) * k)
      const doneFollow = Math.abs(nextLat - hero.lat) < 0.0005 && Math.abs(turned(nextLon - hero.lon)) < 0.0005
      setEyeQuat(eye, quatFromAt(doneFollow ? hero.lat : nextLat, doneFollow ? hero.lon : nextLon))
    }
    keepInPicture(dt)

    turnPages()
    turnLeaves(dt)
    portraits.tick(dt, still)
    lookAhead(dt)
    const until = performance.now() + DRAWING_MS
    presence.choose({ vp, eye, base: base(), grid: globeGrid(), first: [shown, hovered, there, skellyNetPainter.goal === null ? null : world.get(skellyNetPainter.goal) ?? null], hero: flat() && inSight(hero) ? hero : null, lit })
    presence.tick(dt, still || firstLook, s => {
      if (looksReady(s.place.id)) return true
      if (!firstLook && performance.now() > until) return false
      looks(s)
      return true
    })
    firstLook = false
    const frameStart = performance.now()
    const parts = drawWorld()
    const { linked } = skellyNetPainter
    if (linked !== null && linked !== links) callbacks.onLinked?.(linked)
    links = linked
    const tagsStart = performance.now()
    drawTags()
    const tagsMs = performance.now() - tagsStart
    tidy(dt)
    noteRenderFrame(performance.now() - frameStart, { ...parts, tags: tagsMs })
    needsDraw = false
    wholeState = isWhole(vp, eye.s, wholeState)
    // On the way to a village and back nothing of what that is for is to be seen.
    if (!way) callbacks.onZoomChange({ meter: zoomMeter(vp, eye.s), follow, far: eye.s < base() * 0.3, above: eye.s < base() * ABOVE, whole: wholeState, marble: !wholeState && eye.s < vp.fit })
  }

  function frame(nowMs: number): void {
    rafId = 0
    if (!active || disposed || document.hidden) return
    const movingNow = needsDraw || hasActiveMotion()
    const targetInterval = movingNow ? MIN_FRAME_MS : IDLE_FRAME_MS
    if (lastFrameMs && nowMs - lastFrameMs < targetInterval * 0.92 && !needsDraw) {
      rafId = requestAnimationFrame(frame)
      return
    }
    const dt = lastFrameMs ? Math.min(DOZE_FRAME_MS / 1000, (nowMs - lastFrameMs) / 1000) : 0.016
    lastFrameMs = nowMs
    // Nobody moves further in one picture than in a twentieth of a second.
    tick(movingNow ? Math.min(0.05, dt) : dt)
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
      const { s, star } = one, big = presence.picture(s) > 0.5
      if (!big && !star && presence.light(one, close, whole) < 0.35) continue
      const p = stood(s)
      if (p.front < 0.1) continue
      const [w, h] = extentOf(s)
      const tall = big ? (h / 2 - 3) * grain : 0
      const half = big ? 0 : halfOf(one, p.front)
      const r = Math.max((reach || (big ? 18 : 13)) * vp.ratio, big ? w * 0.56 * grain : half + (reach ? 14 : 6) * vp.ratio)
      const d = Math.hypot(p.x - px, p.y - tall - py)
      // Of two that lie close together the one is meant whose edge is nearer, and so the larger one between them.
      const weighed = d - half * 0.8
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
    if (above || !chart()) return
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

  // --- Down into a village, and up out of it ---
  /** The way that somebody is on, `up` or down. `place` is the one that it leads to or comes from, unless that is open land,
   * and `at` where that lies on the map. `portrait` is what the village looks like as soon as that is known, and `landed`
   * who waits for them to be down there. From as close as `full` on there is nothing but the village to be seen. `before` is
   * what they saw when they set off, and whether that went along with Skelly. */
  let way: { dive: Dive; place: string | null; at: At; up: boolean; full: number; portrait: Portrait | null; since: number; landed: ((down: boolean) => void) | null; before: { eye: Camera; follow: boolean } } | null = null
  /** Where he goes in there by himself, and how much of that he has done. */
  let steps: { from: At; to: () => At; k: number; long: number; face: Facing } | null = null
  /** What panels cover, and where to go on to, for when the way is over. */
  let covered: Covered | null = null
  let next: (() => void) | null = null

  /** What somebody sees of a village first. */
  function sightIn(portrait: Portrait | null): Sight {
    const ratio = devicePixelRatio || 1, screen = { width: Math.max(1, Math.round((canvas.clientWidth || innerWidth) * ratio)), height: Math.max(1, Math.round((canvas.clientHeight || innerHeight) * ratio)) }
    return portrait ? firstSight(screen, ratio, portrait.village, portrait.whole, portrait.look, portrait.high) : firstSight(screen, ratio, VILLAGE, WHOLE, { x: VILLAGE.width / 2, y: VILLAGE.height * 0.6 })
  }
  /** The page that a place is seen on by whoever is close to it. */
  const pageOf = (at: At): PageAt => flat() ? sheet!.at : pageNear(at.lat, at.lon)
  /** Where the way down leads: to the spot of the village that somebody sees first. */
  const goalOf = (at: At, portrait: Portrait | null): At => inVillage(pageOf(at), at, sightIn(portrait), portrait?.village ?? VILLAGE)
  const groundScale = (portrait: Portrait | null) => sightIn(portrait).zoom * vp.ratio * PER_TILE

  /** Down to a place, or to open land, and in, in one movement. What is down there is drawn meanwhile. */
  function descend(at: At, s: OverlandSpot | null): void {
    if (way) return
    if (still) { callbacks.onEnter(at, s); return }
    const portrait = s && portraits.of(s.place.id)
    clearTimeout(introTimer)
    if (grip) clearTimeout(grip.long)
    fingers.clear()
    grip = pinch = flight = null
    const full = groundScale(portrait)
    way = { dive: new Dive(vp, eye, goalOf(at, portrait), full, pace), place: s?.place.id ?? null, at, up: false, full, portrait: null, since: performance.now(), landed: null, before: { eye: { ...eye, s: Math.min(eye.s, closest(vp)) }, follow } }
    follow = attended = turning = false
    wish = null
    pace = 0
    covered = clear
    clear = NOTHING
    pointAt(null)
    noteRenderEvent('dive_start', { place: s?.place.id ?? 'camp', zoom: Math.round((eye.s / vp.fit) * 100) / 100, hasSheet: sheet !== null })
    callbacks.onDive?.(true)
    if (callbacks.onEnter(at, s) === false) turnBack()
    wake()
  }
  /** Back up to where they have come from. */
  function turnBack(): void {
    if (!way || way.up) return
    const { landed, before: { eye: from } } = way
    way = { ...way, up: true, landed: null, dive: new Dive(vp, eye, from, from.s) }
    steps = null
    noteRenderEvent('dive_turn_back', { place: way.place ?? 'camp' })
    landed?.(false)
    wake()
  }
  function endWay(): void {
    if (!way) return
    noteRenderEvent('dive_end', { place: way.place ?? 'camp', up: way.up })
    way = steps = null
    if (covered) { clear = covered; covered = null }
    callbacks.onDive?.(false)
    const go = next
    next = null
    go?.()
    wake()
  }
  /** How fast it may go on: down only as fast as there is something to go down to, and up only over land that is there. */
  function urge({ dive, up, portrait, since }: NonNullable<typeof way>): number {
    if (up) return sheet || eye.s < base() * 0.5 || portraits.hides(vp, eye, plane()) ? 1 : HOVERS.pace
    if (eye.s > base() * 0.5 && !sheet) return HOVERS.pace
    if (portrait) return 1
    const from = closest(vp) * HOVERS.from
    return eye.s > from ? HOVERS.pace : clamp(dive.until(from) / Math.max(0.05, took - (performance.now() - since) / 1000), HOVERS.least, 1)
  }
  function goOn(dt: number): void {
    const on = way!, { dive, at, up, portrait } = on
    want(pageNear(at.lat, at.lon))
    if (!up) dive.head(goalOf(at, portrait), on.full = groundScale(portrait))
    if (!dive.done) dive.step(dt, eye, urge(on))
    if (!dive.done) return
    if (up) { endWay(); follow = on.before.follow; return }
    const { landed } = on
    on.landed = null
    if (!steps || steps.k === 1) landed?.(true)
    else on.landed = landed
  }

  /** He goes to where he stands in the village, or from there to where he stands beside it on the map. */
  function stepOn(dt: number): void {
    const one = steps!
    one.k = Math.min(1, one.k + dt / one.long)
    const before = seen(hero), to = one.to()
    Object.assign(hero, partway(one.from, to, soft(one.k)), { afloat: false })
    const after = seen(hero)
    if (one.k < 1) faceTo(after.x - before.x, after.y - before.y)
    else hero.face = one.face
  }

  function goIn(s: OverlandSpot): void {
    if (way) return
    entering = null
    if (s !== there && !standsAtIt(s, 4)) send(s.place, s, HURRY)
    descend(s.place, s)
  }
  /** The place whose village somebody means who wants to come closer to a spot than the map goes. */
  function meantAt(px: number, py: number): OverlandSpot | null {
    if (still || !flat()) return null
    const at = geoAt(vp, eye, sheet!.at, px, py)
    if (!at) return null
    const on = sheet!.at, p = onPage(on, at.lat, at.lon), far = (s: OverlandSpot) => { const q = placeTile(on, s); return Math.hypot(q.x - p.x, q.y - 0.5 - p.y) }
    return hit(px, py) ?? presence.seen.map(({ s }) => s).filter(s => far(s) < MEANT).sort((a, b) => far(a) - far(b))[0] ?? null
  }

  /** Says which places somebody may go to next, so that what they look like is there by the time they do. */
  let [aheadDue, aheadWas] = [0, '']
  function lookAhead(dt: number): void {
    if (still || way || !callbacks.onNear || (aheadDue -= dt) > 0) return
    aheadDue = LOOKS_AHEAD
    const to = flight ? { at: flight.b, s: flight.s1 } : wish ? { at: wish.at ?? eye, s: wish.s } : { at: pinch?.at ?? eye, s: eye.s }
    const near = Math.max(to.s, eye.s) < base() * 1.2 ? [] : world.near(to.at, 5 * KM).sort((a, b) => kmTo(to.at, a.place) - kmTo(to.at, b.place)), spots = [...new Set([shown, entering, ...near, there].flatMap(s => s ?? []))].slice(0, 4)
    const names = spots.map(s => s.place.id).join(' ')
    if (names === aheadWas) return
    aheadWas = names
    callbacks.onNear(spots)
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
  let grip: { x: number; y: number; lastX: number; lastY: number; at: At | null; far: boolean; long: number; name: OverlandSpot | null; first: Tap | null } | null = null
  let pinch: { d: number; s: number; at: At | null } | null = null
  /** The name that the mouse has come down on, until it turns out that it pulls the map along. */
  let pressing: OverlandSpot | null = null
  /** Where on the map something happened, in CSS pixels. */
  const spotOn = (e: MouseEvent) => { const { left, top } = surface.getBoundingClientRect(); return { x: e.clientX - left, y: e.clientY - top } }
  let turnTimer = 0
  let beyond = 0
  let beyondTimer = 0

  /** Somebody wants to come closer where the map goes no closer. A village goes on from there. Open land becomes a camp, so
   * they are asked once more. */
  function further(px: number, py: number): void {
    const village = meantAt(px, py)
    if (village) { goIn(village); return }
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
  function zoomStep(closer: 1 | -1, px = vp.cx, py = vp.cy): void {
    if (way) return
    const from = wish?.s ?? eye.s
    if (closer > 0 && from >= closest(vp) * 0.99) { further(px, py); return }
    beyond = 0
    zoomTo(nextZoomStop(vp, from, closer), px, py)
  }

  /** Lets the zoom come to rest where only one map is to be seen, and in whole pixels if they are near. */
  const rest = (px = vp.cx, py = vp.cy) => {
    const at = wish?.s ?? eye.s, target = at > closest(vp) ? closest(vp) : restingZoom(vp, at)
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
    // On the way up it can be stopped as soon as there is a map to take hold of.
    if (way && (!way.up || eye.s > closest(vp))) return
    endWay()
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
      lastX: px,
      lastY: py,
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
      const [mx, my] = [((a.x + b.x) / 2) * vp.ratio, ((a.y + b.y) / 2) * vp.ratio], wanted = pinch.s * d, village = wanted > closest(vp) ? meantAt(mx, my) : null, before = eye.s
      eye.s = clamp(wanted, farthest(vp), closest(vp) * (village ? GIVES : 1))
      if (pinch.at) pinPoint(vp, eye, sheet?.at ?? null, pinch.at, mx, my)
      wake()
      // They go on as fast as their fingers have gone.
      if (village && eye.s > closest(vp) * COMMITS) { pace = clamp(Math.log(eye.s / before) * 60, 0, 3); goIn(village) }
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
    if (flat()) {
      if (grip.at) {
        pinPoint(vp, eye, sheet?.at ?? null, grip.at, px, py)
      } else {
        eye.lon = turned(eye.lon - (px - grip.lastX) / (ROUND * eye.s) / RAD)
        eye.lat = clamp(eye.lat + (py - grip.lastY) / (ROUND * eye.s) / RAD, -84, 84)
        eye.q = undefined
      }
    } else {
      grip.at = dragGlobe(vp, eye, grip.at, px, py, grip.lastX, grip.lastY)
    }
    grip.lastX = px
    grip.lastY = py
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
      // A browser takes neither a finger for a press, nor a mouse that the name has moved away from.
      if (finger || placeNames.of(e.target) !== g.name) placeNames.press(g.name)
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
    if (way && (!way.up || eye.s > closest(vp))) return
    endWay()
    const turn = wheelTurn(e.deltaMode === 1 ? e.deltaY * 30 : e.deltaY, e.ctrlKey), from = wish?.s ?? eye.s
    // Whoever comes down with one long turn of the wheel does not want to go in yet.
    const anew = e.timeStamp - lastTurn > 130
    lastTurn = e.timeStamp
    const to = from * Math.exp(turn), village = turn > 0 && to > closest(vp) ? name ?? meantAt(px, py) : null
    if (turn > 0 && from >= closest(vp) * 0.995 && !village) { if (anew) further(px, py); return }
    clearTimeout(turnTimer)
    if (village && to > closest(vp) * COMMITS && eye.s > closest(vp) * 0.6) { goIn(village); return }
    zoomTo(to, px, py, closest(vp) * (village ? GIVES : 1))
    turnTimer = window.setTimeout(() => rest(px, py), 260)
  }

  const onKeyDown = (e: KeyboardEvent) => {
    const tag = (e.target as HTMLElement | null)?.tagName
    if (!active || way || e.defaultPrevented || tag === 'SELECT' || tag === 'INPUT' || tag === 'TEXTAREA') return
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
    countsFor('map stage', () => stage.bytes + skellyNetPainter.bytes + bytesIn(between?.canvas, fine?.canvas)),
    countsFor('map leaves', () => leaves.bytes),
    countsFor('villages on the map', () => portraits.bytes),
    countsFor('map pages', () => [...new Set([...sheets.values(), ...sheet ? [sheet] : [], ...older ? [older] : []])].reduce((sum, { page, scene }) => sum + pageBytes(page) + scene.bytes, 0)),
  ]

  // Initial state & intro flight: preserve pending ring growth when returning from a cleared spot.
  hasGrowth = world.spots.some(s => s.r !== s.goal)
  growDelay = hasGrowth && !still ? 0.35 : 0
  if (rise) {
    const { portrait, sight, hero: stood } = rise, at = world.get(portrait.place)?.place ?? portrait.at, on = pageNear(at.lat, at.lon), beside = { lat: hero.lat, lon: hero.lon }, spotOf = (point: Point) => inVillage(on, at, point, portrait.village)
    portraits.add(portrait, true)
    Object.assign(eye, spotOf(sight), { s: sight.zoom * vp.ratio * PER_TILE })
    Object.assign(hero, spotOf(stood), { afloat: false })
    way = { dive: new Dive(vp, eye, beside, landingScale(vp)), place: portrait.place, at, up: true, full: eye.s, portrait, since: performance.now(), landed: null, before: { eye: { ...eye }, follow: true } }
    steps = { from: { lat: hero.lat, lon: hero.lon }, to: () => beside, k: 0, long: 1.1, face: 'down' }
  }
  syncWorld(!hasGrowth || still)
  want(pageNear(hero.lat, hero.lon))
  let introTimer = 0
  if (!initialEye?.s && !skipIntro && !whole && !rise) {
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
    renew(changed) {
      if (changed === world) return false
      const before = world, now: Renewed = ({ place }) => changed.get(place.id) ?? null, same = (s: OverlandSpot | null) => s && now(s)
      // A ring goes on from where it is, and whatever has flared up goes on shining.
      for (const s of changed.spots) s.r = before.get(s.place.id)?.r ?? s.r
      for (const ring of changed.rings) ring.flare = Math.max(ring.flare, ...ring.members.map(({ place }) => before.get(place.id)?.ring?.flare ?? 0))
      world = changed
      keepFor(knots, now)
      keepFor(placeOrder, now)
      glowing = glowing && new Set([...glowing].flatMap(s => now(s) ?? []))
      presence.renew(changed, now)
      placeNames.renew(now)
      ;[hovered, shown, there, entering, pressing, hero.to] = [same(hovered), same(shown), same(there), same(entering), same(pressing), same(hero.to)]
      if (grip) grip.name = same(grip.name)
      hasGrowth = changed.spots.some(s => s.r !== s.goal)
      lastTagKey = ''
      syncWorld(still)
      return true
    },
    select,
    flyTo,
    flyHome() {
      flyTo(hero, Math.max(eye.s, landingScale(vp)), () => { follow = true })
    },
    flyGlobe() {
      const go = () => flyTo({ lat: clamp(eye.lat, -35, 35), lon: eye.lon }, vp.fit)
      if (way) next = go
      else go()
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
      // By then the world may have changed.
      const go = () => { press(world.get(spot.place.id) ?? spot); flyTo(spot.place, Math.max(eye.s, base() * 0.5)) }
      // Whoever comes up out of a village sees that first.
      if (way) next = go
      else go()
    },
    view(next) {
      const before = view, tongues = next.layers.languages ? next.chart : undefined
      view = next
      globePainter.weather = next.clouds
      globePainter.thunder = next.lightning
      globePainter.shows = next.layers
      globePainter.bare = bare()
      globePainter.babel = tongues?.inks ?? null
      globePainter.shown = tongues?.among ? numbersOf(tongues.among) : null
      if (before.layers.brambles !== next.layers.brambles) {
        leaves.again()
        // Nobody has seen it yet, or somebody wants no motion.
        if (sheet) layOn(sheet, still || clock === 0)
      }
      wake()
    },
    network(next) {
      skellyNet = next
      wake()
    },
    join(villageId) {
      const sight = joinSight(skellyNet, villageId, vp)
      if (!sight) return
      skellyNetPainter.join(villageId)
      const go = () => {
        clearTimeout(introTimer)
        attended = false
        flyTo(sight.at, Math.min(base() * 0.6, sight.s))
      }
      // Whoever comes up out of a village sees that first.
      if (way) next = go
      else go()
    },
    turnTo(code) {
      const home = homeOf(code)
      if (home) flyTo({ lat: clamp(home.lat, -40, 40), lon: home.lon }, vp.fit * 1.08)
    },
    goIn,
    diving: () => way !== null && !way.up,
    land(portrait) {
      if (!way || way.up) return Promise.resolve(false)
      const { at } = way
      took += ((performance.now() - way.since) / 1000 - took) * 0.5
      portraits.add(portrait)
      way.portrait = portrait
      journey = null
      hero.to = null
      steps = { from: { lat: hero.lat, lon: hero.lon }, to: () => inVillage(pageOf(at), at, portrait.start, portrait.village), k: 0, long: 0.6, face: 'up' }
      return new Promise(done => { way!.landed = done; wake() })
    },
    turnBack,
    portray(portrait) { portraits.add(portrait); wake() },
    portrays: place => portraits.of(place) !== null,
    forget() { portraits.drop(); wake() },
    picture: canvas,
    keepClear(next) {
      // On the way down all of the screen is the village.
      if (way) { covered = next; return }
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
      way?.landed?.(false)
      way = null
      clearTimeout(dozeTimer)
      clearTimeout(introTimer)
      clearTimeout(restTimer)
      clearTimeout(turnTimer)
      clearTimeout(beyondTimer)
      if (grip) clearTimeout(grip.long)
      if (rafId) cancelAnimationFrame(rafId)
      rafId = 0
      // Whoever comes back up finds the land as it was.
      const { lat, lon } = there?.place ?? hero, around = [sheet, ...sheets.values()].find(one => { const spot = one && onPage(one.at, lat, lon); return spot && spot.x > 0 && spot.y > 0 && spot.x < PW && spot.y < PH }) ?? null
      keepLand({ globe, places, client: pageClient, sheet: around, leaves: leaves.give(LEAVES_KEPT), reaches })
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
      skellyNetPainter.rest()
      portraits.drop()
      letGo(canvas, between?.canvas, fine?.canvas)
      placeNames.clear()
      skyNames.clear()
      names.clear()
    },
  }
}
