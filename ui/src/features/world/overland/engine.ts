import { cellAt, type Globe } from '../../../domain/world/globe-grid'
import { DEG, KM, RAD, kmTo, turned, type At } from '../../../domain/world/land'
import { findRoute } from '../../../domain/world/route'
import { heardAt, reachOf } from '../../../domain/world/tongues'
import { css, cssFrom } from '../art/canvas'
import { color } from '../art/palette'
import type { Facing } from '../art/people'
import {
  ROUND,
  baseScale,
  clamp,
  geoAt,
  isFlat,
  landingScale,
  measureViewport,
  nextZoomStop,
  pinPoint,
  projectPoint,
  snapZoom,
  soft,
  zoomMeter,
  type Camera,
  type Viewport,
} from './camera'
import { planFlight, stepFlight, type Flight } from './flight'
import { GlobePainter } from './globe-painter'
import { getMarks, looksOf } from './marks'
import { GROUND, PH, PW, T, offPage, onPage, pageNear, type Page, type PageAt } from './page'
import { createPageClient, type PageClient } from './page-worker'
import { RingScene, Stage, sceneOfPage, shadeOf, type Actor, type Light } from './ring-painter'
import { OverlandWorld, namelessLabel, type OverlandSpot, type SpotVisibility } from './state'

/** Runs the continuous globe-to-overland canvas: one camera, background page painting,
 * ring halos, walking/rowing Skelly, place tags, tooltips, and automatic idle sleep.
 *
 * Caps draws at 60 fps and stops scheduling animation frames once the map has settled
 * and been untouched, so an idle view costs next to nothing. */

export interface HeroState extends At {
  face: Facing
  left: boolean
  step: number
  way: { x: number; y: number }[]
  to: OverlandSpot | null
}

export interface OverlandCallbacks {
  onSelect: (spot: OverlandSpot | null) => void
  onEnter: (at: At, spot: OverlandSpot | null) => void
  onZoomChange: (meter: number, follow: boolean) => void
  onNews: (text: string) => void
  onTooltip: (tip: { text: string; x: number; y: number } | null) => void
}

export interface OverlandEngine {
  readonly eye: Camera
  readonly hero: HeroState
  resize: () => void
  setActive: (active: boolean) => void
  setStill: (still: boolean) => void
  syncWorld: (quick?: boolean) => void
  select: (spot: OverlandSpot | null) => void
  flyTo: (to: At, scale: number, carry?: boolean, then?: () => void) => void
  flyHome: () => void
  flyGlobe: () => void
  zoomStep: (way: 1 | -1, px?: number, py?: number) => void
  zoomTo: (s: number, px?: number, py?: number) => void
  walkOrFlyTo: (spot: OverlandSpot) => void
  isReachable: (spot: OverlandSpot) => boolean
  lightTongue: (code: string | null) => string | null
  makeRoomForCard: (spot: OverlandSpot, cardRect: DOMRect) => void
  wake: () => void
  isSleeping: () => boolean
  dispose: () => void
}

interface Sheet {
  at: PageAt
  page: Page
  scene: RingScene
  used: number
}

const MIN_FRAME_MS = 1000 / 60
/** How long ambient motion (sparkles, waves, clouds) runs after the last input before sleeping. */
const IDLE_SLEEP_MS = 4500

const HIGHLIGHT_FILL = cssFrom([255, 240, 170, Math.round(0.28 * 255)])
const THREAD_OUTLINE = css(color('3a2410'))
const THREAD_CORE = css(color('ffe38a'))
const HALO_RGB = [255, 214, 120] as const
const HALO_MID_RGB = [255, 190, 80] as const
const HALO_OUT_RGB = [255, 170, 60] as const

export function createOverlandEngine({
  canvas,
  tagsHost,
  globe,
  packedGlobe,
  world,
  callbacks,
  coveredRects,
  initialHero,
  initialEye,
  skipIntro = false,
}: {
  canvas: HTMLCanvasElement
  tagsHost: HTMLElement
  globe: Globe
  packedGlobe: Uint8Array
  world: OverlandWorld
  callbacks: OverlandCallbacks
  coveredRects: () => DOMRect[]
  initialHero: At
  initialEye?: Partial<Camera>
  skipIntro?: boolean
}): OverlandEngine {
  const ctx = canvas.getContext('2d', { alpha: false })
  if (!ctx) {
    // Headless / jsdom test fallback: expose selection and camera controls without 2D drawing.
    const hero: HeroState = {
      lat: initialHero.lat,
      lon: initialHero.lon,
      face: 'down',
      left: false,
      step: 0,
      way: [],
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
      flyTo(to, scale, carry, then) {
        eye.lat = to.lat
        eye.lon = to.lon
        eye.s = scale
        if (carry) {
          hero.lat = to.lat
          hero.lon = to.lon
        }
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
      walkOrFlyTo(spot) {
        hero.lat = spot.place.lat
        hero.lon = spot.place.lon
        shown = spot
        callbacks.onSelect(spot)
      },
      isReachable: () => true,
      lightTongue: code => code,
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
  const stage = new Stage()
  const marks = getMarks()
  const pageClient: PageClient = createPageClient(
    globe,
    packedGlobe,
    world.spots.map(s => ({ lat: s.place.lat, lon: s.place.lon })),
  )

  let vp: Viewport = measureViewport(canvas.clientWidth || innerWidth, canvas.clientHeight || innerHeight, devicePixelRatio)
  canvas.width = vp.width
  canvas.height = vp.height

  const hero: HeroState = {
    lat: initialHero.lat,
    lon: initialHero.lon,
    face: 'down',
    left: false,
    step: 0,
    way: [],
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
  let sheet: Sheet | null = null
  let older: Sheet | null = null
  let fade = 1
  const sheets = new Map<string, Sheet>()
  const asked = new Set<string>()
  let visible: { s: OverlandSpot; as: SpotVisibility }[] = []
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
  let hovered: OverlandSpot | null = null
  let shown: OverlandSpot | null = null
  let litTongue = ''
  let globeStale = true
  let skipCounter = 0

  let rafId = 0
  let lastFrameMs = 0
  let lastActivityMs = performance.now()
  let needsDraw = true
  let disposed = false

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
    return { x: vp.width / 2 + (q.x - c.x) * eye.s, y: vp.height / 2 + (q.y - c.y) * eye.s, front: 1 }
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
    for (const { s, as } of visible) {
      if (as === 'free' && s.camp !== null) {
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
      const localPlaces = world
        .near(at, 1700)
        .map(s => onPage(at, s.place.lat, s.place.lon))
        .map(p => ({ x: Math.floor(p.x) + 0.5, y: Math.floor(p.y) + 1 }))
      const scene = sceneOfPage(page, localPlaces)
      const built: Sheet = { at, page, scene, used: performance.now() }
      sheets.set(at.key, built)
      if (sheets.size > 3) {
        const oldest = [...sheets.values()]
          .filter(s => s !== sheet && s !== older && s.at.key !== at.key)
          .sort((a, b) => a.used - b.used)[0]
        if (oldest) sheets.delete(oldest.at.key)
      }
      layOn(built, true)
      wake()
    })
  }

  function turnPages(): void {
    if (eye.s < base() * 0.3 && !flight) return
    const at = pageNear(eye.lat, eye.lon)
    const on = sheet && onPage(sheet.at, eye.lat, eye.lon)
    const inside = on && Math.abs(on.x - PW / 2) < 24 && Math.abs(on.y - PH / 2) < 33
    if (sheet && (sheet.at.key === at.key || inside)) {
      sheet.used = performance.now()
      return
    }
    if (eye.s > base() * 0.3) want(at)
    const next = sheets.get(at.key)
    if (next) {
      older = sheet && on && on.x > 0 && on.y > 0 && on.x < PW && on.y < PH && eye.s > base() * 0.7 ? sheet : null
      fade = older ? 0 : 1
      sheet = next
      next.used = performance.now()
      layOn(next, true)
    } else if (on && (on.x < 0 || on.y < 0 || on.x > PW || on.y > PH)) {
      sheet = null
    }
  }

  function syncWorld(quick = false): void {
    if (quick) {
      for (const s of world.spots) s.r = s.goal
      knots.clear()
    }
    visible = world.visibleSpots()
    if (sheet) layOn(sheet, quick)
    layGlobe()
    globeStale = false
    wake()
  }

  // --- Walking ---
  const held = new Set<string>()
  const keyDir = () => ({
    x: (held.has('ArrowRight') || held.has('d') ? 1 : 0) - (held.has('ArrowLeft') || held.has('a') ? 1 : 0),
    y: (held.has('ArrowDown') || held.has('s') ? 1 : 0) - (held.has('ArrowUp') || held.has('w') ? 1 : 0),
  })
  const openTile = (x: number, y: number): boolean => {
    if (!sheet || x < 0 || y < 0 || x >= PW || y >= PH) return false
    return sheet.scene.at(x + 0.5, y + 0.5) > (sheet.page.ground[y * PW + x] === GROUND.sea ? -7 : -0.15)
  }
  const heroPx = () => {
    const p = onPage(sheet!.at, hero.lat, hero.lon)
    return { x: p.x * T, y: p.y * T }
  }

  function walkTo(at: At, to: OverlandSpot | null): boolean {
    if (!sheet) return false
    const h = heroPx()
    const from = { x: Math.floor(h.x / T), y: Math.floor((h.y - 1) / T) }
    const p = onPage(sheet.at, at.lat, at.lon)
    const goal = { x: Math.floor(p.x), y: Math.floor(p.y) }
    if (
      from.x < 0 || from.y < 0 || from.x >= PW || from.y >= PH
      || goal.x < 0 || goal.y < 0 || goal.x >= PW || goal.y >= PH
      || !openTile(goal.x, goal.y)
    ) {
      return false
    }
    const { ground } = sheet.page
    const way = findRoute(PW, PH, from, goal, (a, b) =>
      (a === from.x && b === from.y) || openTile(a, b)
        ? ground[b * PW + a] === GROUND.trail ? 0.7 : ground[b * PW + a] === GROUND.sea ? 1.5 : 1
        : Infinity,
    )
    if (!way) return false
    hero.way = way.slice(1).map(s => ({ x: (s.x + 0.5) * T, y: (s.y + 0.8) * T }))
    hero.to = to
    follow = true
    flight = null
    wake()
    return true
  }

  function walkStep(dt: number): boolean {
    if (!sheet || flight || eye.s < base() * 0.7) return false
    const k = keyDir()
    if ((k.x || k.y) && !follow) follow = true
    if (!k.x && !k.y && !hero.way.length) {
      hero.step = 0
      return false
    }
    const p = heroPx()
    let dx = k.x
    let dy = k.y
    let arrived = false
    if (dx || dy) {
      hero.way = []
      hero.to = null
    } else if (hero.way.length) {
      const target = hero.way[0]
      const vx = target.x - p.x
      const vy = target.y - p.y
      const dist = Math.hypot(vx, vy)
      if (dist <= 132 * dt) {
        p.x = target.x
        p.y = target.y
        hero.way.shift()
        if (!hero.way.length) arrived = true
      } else {
        dx = vx / dist
        dy = vy / dist
      }
    }
    if (dx || dy) {
      const len = Math.hypot(dx, dy) || 1
      const step = 132 * dt
      const nx = p.x + (dx / len) * step
      const ny = p.y + (dy / len) * step
      if (openTile(Math.floor(nx / T), Math.floor((ny - 1) / T))) {
        p.x = nx
        p.y = ny
      } else if (openTile(Math.floor(nx / T), Math.floor((p.y - 1) / T))) {
        p.x = nx
      } else if (openTile(Math.floor(p.x / T), Math.floor((ny - 1) / T))) {
        p.y = ny
      } else if (hero.way.length) {
        hero.way = []
      }
      if (Math.abs(dx) > Math.abs(dy)) {
        hero.face = 'side'
        hero.left = dx < 0
      } else {
        hero.face = dy < 0 ? 'up' : 'down'
      }
      hero.step += dt * 7.5
    }
    const at = offPage(sheet.at, p.x / T, p.y / T)
    hero.lat = at.lat
    hero.lon = at.lon
    if (arrived && hero.to) {
      const dest = hero.to
      hero.to = null
      select(dest)
    }
    return true
  }

  function isReachable(s: OverlandSpot): boolean {
    if (!sheet || !flat()) return false
    const p = onPage(sheet.at, s.place.lat, s.place.lon)
    const h = onPage(sheet.at, hero.lat, hero.lon)
    return Math.hypot(p.x - h.x, p.y - h.y) < 60
      && world.inside(s.place).much > 0.3
      && world.inside(hero).by?.ring === world.inside(s.place).by?.ring
  }

  const beside = (s: OverlandSpot): boolean => {
    if (!sheet) return false
    const p = onPage(sheet.at, s.place.lat, s.place.lon)
    return [1.8, -1.8, 0].some(dx => walkTo(offPage(sheet!.at, p.x + dx, p.y + 0.6), s))
  }

  function flyTo(to: At, s1: number, carry = false, then?: () => void): void {
    wish = null
    follow = false
    if (still) {
      eye.lat = clamp(to.lat, -84, 84)
      eye.lon = turned(to.lon)
      eye.s = clamp(s1, vp.fit, T * vp.kmax)
      if (carry) {
        hero.lat = eye.lat
        hero.lon = eye.lon
        hero.way = []
        hero.to = null
      }
      if (s1 > base() * 0.6) want(pageNear(to.lat, to.lon))
      flight = null
      then?.()
      wake()
      return
    }
    flight = planFlight(vp, eye, to, clamp(s1, vp.fit, T * vp.kmax), carry, then)
    if (s1 > base() * 0.6) want(pageNear(to.lat, to.lon))
    if (carry) {
      hero.way = []
      hero.to = null
    }
    wake()
  }

  function zoomTo(s: number, px = vp.width / 2, py = vp.height / 2): void {
    flight = null
    const to = clamp(s, vp.fit, T * vp.kmax)
    const centered = Math.hypot(px - vp.width / 2, py - vp.height / 2) < 4
    if (!centered) follow = false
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
  const globeGrid = () => Math.max(Math.ceil(vp.ratio * 1.5), Math.ceil(Math.sqrt((vp.width * vp.height) / 130000)))

  function drawBody(paper: CanvasRenderingContext2D, art: HTMLCanvasElement, x: number, y: number, flip: boolean): void {
    const drawX = Math.round(x - art.width / 2)
    const drawY = Math.round(y - art.height + 2)
    if (!flip) {
      paper.drawImage(art, drawX, drawY)
      return
    }
    paper.save()
    paper.translate(Math.round(x), 0)
    paper.scale(-1, 1)
    paper.drawImage(art, -Math.round(art.width / 2), drawY)
    paper.restore()
  }

  function actorsOn(at: PageAt, cx: number, cy: number, vw: number, vh: number): Actor[] {
    const list: Actor[] = []
    for (const { s, as } of visible) {
      const p = placeTile(at, s)
      const x = p.x * T
      const y = p.y * T
      if (x < cx - 90 || x > cx + vw + 90 || y < cy - 60 || y > cy + vh + 90) continue
      const looks = looksOf(
        { id: s.place.id, lat: s.place.lat, lon: s.place.lon, icon: s.place.icon, isFlag: s.camp !== null },
        orderOf(s),
      )
      if (as === 'told') {
        list.push({
          y: 1e6,
          draw: (paper, ox, oy) => {
            const bob = still ? 0 : Math.round(Math.sin(clock * 3 + p.x) * 2)
            paper.drawImage(marks.asking, Math.round(x - ox) - 8, Math.round(y - oy) - 30 + bob)
          },
        })
        continue
      }
      const knot = knots.get(s) ?? 0
      list.push({
        y,
        draw: (paper, ox, oy) => {
          const X = Math.round(x - ox)
          const Y = Math.round(y - oy)
          const sh = shadeOf(Math.min(52, looks.w - 4))
          paper.drawImage(sh, X - (sh.width >> 1) + 2, Y - (sh.height >> 1))
          const left = X - (looks.w >> 1)
          const top = Y + 6 - looks.h + 2
          if (s === hovered || s === shown) {
            paper.fillStyle = HIGHLIGHT_FILL
            paper.beginPath()
            paper.ellipse(X, Y + 1, looks.w * 0.72, looks.w * 0.34, 0, 0, Math.PI * 2)
            paper.fill()
          }
          if (as !== 'free') {
            paper.drawImage(looks.snared, left - looks.dx, top - looks.dy)
          } else {
            const frames = looks.free
            paper.drawImage(frames[still ? 0 : Math.floor(clock * 5) % frames.length], left, top)
            if (knot > 0 && s.camp === null) {
              const g = looks.going()
              paper.drawImage(g[clamp(Math.floor((1 - knot) * g.length), 0, g.length - 1)], left - looks.dx, top - looks.dy)
            }
          }
        },
      })
    }

    if (!flight || !flight.carry) {
      const h = onPage(at, hero.lat, hero.lon)
      const x = h.x * T
      const y = h.y * T
      list.push({
        y,
        draw: (paper, ox, oy) => {
          const X = Math.round(x - ox)
          const Y = Math.round(y - oy)
          const tile = Math.floor((y - 1) / T) * PW + Math.floor(x / T)
          const afloat = sheet!.page.ground[tile] === GROUND.sea && x > 0 && y > 0 && x < PW * T && y < PH * T
          if (!afloat) paper.drawImage(shadeOf(12), X - 5, Y - 3)
          const frame = marks.skelly[hero.face][hero.step ? Math.floor(hero.step) % 4 : 0]
          drawBody(paper, frame, X, Y + (afloat ? 4 : 0), hero.left && hero.face === 'side')
          if (afloat) paper.drawImage(marks.boat, X - (marks.boat.width >> 1), Y + 8 - marks.boat.height)
        },
      })
    }
    return list
  }

  function drawSheet(on: Sheet, alpha: number): void {
    const q = eye.s / T
    const whole = Math.abs(q - Math.round(q)) < 0.001
    const p = onPage(on.at, eye.lat, eye.lon)
    const left = p.x * T - vp.width / 2 / q
    const top = p.y * T - vp.height / 2 / q
    const cx = Math.floor(left)
    const cy = Math.floor(top)
    const vw = Math.ceil(vp.width / q) + 2
    const vh = Math.ceil(vp.height / q) + 2
    stage.fit(vw, vh)
    on.scene.paint(stage, cx, cy, vw, vh, still ? 0 : clock, actorsOn(on.at, cx, cy, vw, vh))
    const ox = (cx - left) * q
    const oy = (cy - top) * q
    front.globalAlpha = alpha
    front.imageSmoothingEnabled = false
    front.drawImage(
      stage.canvas,
      0,
      0,
      vw,
      vh,
      whole ? Math.round(ox) : ox,
      whole ? Math.round(oy) : oy,
      vw * q,
      vh * q,
    )
    front.globalAlpha = 1
  }

  const covers = (on: Sheet): boolean => {
    const p = onPage(on.at, eye.lat, eye.lon)
    const w = vp.width / 2 / eye.s
    const h = vp.height / 2 / eye.s
    return p.x - w > 0 && p.y - h > 0 && p.x + w < PW && p.y + h < PH
  }

  function drawHalos(): void {
    const far = clamp(1.4 - eye.s / (base() * 0.3), 0, 1)
    if (!far) return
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
      const r = Math.max(wide * eye.s * 1.5, 26 * vp.ratio) * pulse
      const g = front.createRadialGradient(p.x, p.y, r * 0.2, p.x, p.y, r)
      g.addColorStop(0, cssFrom([...HALO_RGB, Math.round(0.5 * power * far * 255)]))
      g.addColorStop(0.45, cssFrom([...HALO_MID_RGB, Math.round(0.26 * power * far * 255)]))
      g.addColorStop(1, cssFrom([...HALO_OUT_RGB, 0]))
      front.fillStyle = g
      front.fillRect(p.x - r, p.y - r, r * 2, r * 2)
    }
    front.globalCompositeOperation = 'source-over'
  }

  function drawMarks(): void {
    const big = eye.s > base() * 0.3
    const q = Math.max(1, Math.round(vp.ratio * (big ? 1 : 1.6)))
    const rank: Record<SpotVisibility, number> = { landing: 0, told: 1, caught: 2, free: 3 }
    for (const { s, as } of [...visible].sort((a, b) => rank[a.as] - rank[b.as])) {
      const p = seen(s.place)
      if (p.front < 0.1 || p.x < -40 || p.y < -40 || p.x > vp.width + 40 || p.y > vp.height + 40) continue
      const looks = looksOf(
        { id: s.place.id, lat: s.place.lat, lon: s.place.lon, icon: s.place.icon, isFlag: s.camp !== null },
        orderOf(s),
      )
      const art = as === 'told'
        ? big ? marks.asking : marks.told
        : big
          ? as === 'free' ? looks.small : looks.smallSnared
          : as === 'free'
            ? s.camp !== null ? marks.flag : s.place.village ? marks.free : marks.sight
            : marks.caught
      const k = (s === hovered || s === shown ? 1.5 : 1)
        * q
        * (big ? Math.max(1, Math.round(eye.s / 9 / vp.ratio)) : eye.s < vp.fit * 1.6 && as !== 'free' && as !== 'told' ? 0.75 : 1)
      front.drawImage(art, Math.round(p.x - art.width * k / 2), Math.round(p.y - art.height * k * 0.8), art.width * k, art.height * k)
    }

    const h = flight?.carry ? { x: vp.width / 2, y: vp.height / 2, front: 1 } : seen(hero)
    if (h.front > 0.05) {
      const k = eye.s < vp.fit * 1.7 ? vp.ratio : Math.max(vp.kmin * 0.9, vp.ratio * 1.15)
      const art = marks.skelly[hero.face][flight?.carry && !still ? Math.floor(clock * 8) % 4 : 0]
      const up = flight?.carry ? 6 * vp.ratio + (still ? 0 : Math.sin(clock * 9) * 2 * vp.ratio) : 0
      front.drawImage(art, Math.round(h.x - 10 * k), Math.round(h.y - 28 * k - up), art.width * k, art.height * k)
    }
  }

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

  function drawWorld(): void {
    const closeness = clamp((eye.s / base() - 0.64) / 0.3, 0, 1)
    const alpha = sheet ? soft(closeness) : 0
    if (alpha < 1 || !sheet || !covers(sheet) || fade < 1) {
      const P = globeGrid()
      if (globeStale) {
        layGlobe()
        globeStale = false
      }
      const gw = Math.ceil(vp.width / P)
      const gh = Math.ceil(vp.height / P)
      globePainter.paint(
        eye,
        (ROUND * eye.s) / P,
        gw,
        gh,
        vp.width / 2 / P,
        vp.height / 2 / P,
        still ? 0 : clock,
        clamp(1.7 - eye.s / vp.fit / 1.6, 0, 1),
      )
      front.imageSmoothingEnabled = false
      front.drawImage(globePainter.stage.canvas, 0, 0, gw, gh, 0, 0, gw * P, gh * P)
      if (alpha < 1) {
        front.globalAlpha = 1 - alpha
        drawHalos()
        drawMarks()
        front.globalAlpha = 1
      }
    }
    if (sheet && alpha > 0) {
      if (older && fade < 1) drawSheet(older, alpha)
      drawSheet(sheet, older ? alpha * soft(fade) : alpha)
    }
    drawThread()
  }

  // --- Place pill tags ---
  const tags = new Map<OverlandSpot, HTMLElement>()
  const ruler = document.createElement('canvas').getContext('2d')!
  const widths = new Map<string, number>()
  const measureWidth = (text: string): number => {
    const known = widths.get(text)
    if (known !== undefined) return known
    ruler.font = '600 13px "Segoe UI", system-ui, sans-serif'
    const w = ruler.measureText(text).width + 18
    widths.set(text, w)
    return w
  }

  function drawTags(): void {
    const closeness = eye.s / base()
    const taken: { x: number; y: number; w: number }[] = []
    const boxes = coveredRects()
    const list: { s: OverlandSpot; x: number; y: number; cls: string; rank: number }[] = []

    for (const { s, as } of visible) {
      const first = s === hovered || s === shown
      if (as === 'told') continue
      const heart = s.ring?.heart === s
      if (
        !first
        && closeness < 0.62
        && !(closeness > 0.25 && as !== 'landing')
        && !heart
        && !(as === 'landing' && closeness > 0.12)
      ) {
        continue
      }
      const p = stood(s)
      if (p.front < 0.12 || p.x < -60 || p.y < -30 || p.x > vp.width + 60 || p.y > vp.height + 30) continue
      const drop = closeness > 0.84 ? (9 * eye.s) / T : 7 * vp.ratio
      list.push({
        s,
        x: p.x / vp.ratio,
        y: (p.y + drop) / vp.ratio,
        cls: as === 'free' ? (s.camp !== null ? 'is-flag' : 'is-free') : 'is-tangled',
        rank: first ? 0 : heart ? 1 : as === 'caught' ? 2 : as === 'free' ? 3 : 4,
      })
    }

    const now = new Set<OverlandSpot>()
    for (const t of list.sort((a, b) => a.rank - b.rank || a.y - b.y)) {
      const text = namelessLabel(t.s)
      const w = measureWidth(text)
      if (
        !text
        || (t.rank
          && (taken.some(o => Math.abs(o.x - t.x) < (o.w + w) / 2 && Math.abs(o.y - t.y) < 21)
            || boxes.some(b => t.x + w / 2 > b.left && t.x - w / 2 < b.right && t.y + 20 > b.top && t.y < b.bottom)))
      ) {
        continue
      }
      taken.push({ x: t.x, y: t.y, w })
      now.add(t.s)
      let el = tags.get(t.s)
      if (!el) {
        el = document.createElement('b')
        tagsHost.append(el)
        tags.set(t.s, el)
      }
      if (el.textContent !== text) el.textContent = text
      el.className = t.cls
      el.hidden = false
      el.style.transform = `translate(${Math.round(t.x)}px,${Math.round(t.y)}px) translateX(-50%)`
    }

    for (const [s, el] of tags) {
      if (!now.has(s)) {
        if (tags.size > 260) {
          el.remove()
          tags.delete(s)
        } else {
          el.hidden = true
        }
      }
    }
  }

  // --- Frame loop with 60 fps cap & idle sleep ---
  function hasActiveMotion(): boolean {
    if (flight || wish || hero.way.length > 0 || held.size > 0 || fade < 1) return true
    if (sheet?.scene.isStirring) return true
    for (const s of world.spots) if (s.r !== s.goal) return true
    for (const r of world.rings) if (r.flare > 0) return true
    for (const { s, as } of visible) {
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

  function wake(): void {
    lastActivityMs = performance.now()
    needsDraw = true
    if (!rafId && active && !disposed && !document.hidden) {
      lastFrameMs = 0
      rafId = requestAnimationFrame(frame)
    }
  }

  let growDelay = 0
  function tick(dt: number): void {
    clock += dt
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
    for (const { s, as } of visible) {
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

    if (flight) {
      const targetReady = sheets.has(pageNear(flight.b.lat, flight.b.lon).key)
      const res = stepFlight(flight, dt, vp, eye, targetReady)
      if (flight.carry) {
        hero.lat = res.at.lat
        hero.lon = res.at.lon
      }
      if (res.done) {
        const cb = flight.then
        flight = null
        cb?.()
      }
    } else if (wish) {
      const w = wish
      const k = 1 - Math.exp(-dt * 11)
      eye.s = Math.exp(Math.log(eye.s) + (Math.log(w.s) - Math.log(eye.s)) * k)
      if (Math.abs(eye.s / w.s - 1) < 0.004) {
        eye.s = w.s
        wish = null
      }
      if (w.at && !follow) pinPoint(vp, eye, sheet?.at ?? null, w.at, w.px, w.py)
    }

    walkStep(dt)
    if (follow && !flight) {
      const k = 1 - Math.exp(-dt * 5)
      eye.lat += (hero.lat - eye.lat) * k
      eye.lon = turned(eye.lon + turned(hero.lon - eye.lon) * k)
      if (Math.abs(eye.lat - hero.lat) < 0.0005 && Math.abs(turned(eye.lon - hero.lon)) < 0.0005) {
        eye.lat = hero.lat
        eye.lon = hero.lon
      }
    }

    turnPages()
    drawWorld()
    drawTags()
    needsDraw = false
    callbacks.onZoomChange(zoomMeter(vp, eye.s), follow)
  }

  function frame(nowMs: number): void {
    rafId = 0
    if (!active || disposed || document.hidden) return
    if (lastFrameMs && nowMs - lastFrameMs < MIN_FRAME_MS * 0.92 && !needsDraw) {
      rafId = requestAnimationFrame(frame)
      return
    }
    const dt = lastFrameMs ? Math.min(0.05, (nowMs - lastFrameMs) / 1000) : 0.016
    lastFrameMs = nowMs
    tick(dt)
    if (shouldStayAwake(nowMs)) {
      rafId = requestAnimationFrame(frame)
    }
  }

  // --- Pointer, wheel, and keyboard input ---
  function hit(px: number, py: number): OverlandSpot | null {
    let best: OverlandSpot | null = null
    let least = Infinity
    const mapMode = eye.s > base() * 0.8
    const big = eye.s > base() * 0.3
    for (const { s, as } of visible) {
      const p = stood(s)
      if (p.front < 0.1) continue
      const looks = looksOf(
        { id: s.place.id, lat: s.place.lat, lon: s.place.lon, icon: s.place.icon, isFlag: s.camp !== null },
        orderOf(s),
      )
      const tall = mapMode ? (as === 'told' ? (20 * eye.s) / T : (looks.h * 0.5 * eye.s) / T) : 4 * vp.ratio
      const r = mapMode ? Math.max(18 * vp.ratio, (looks.w * 0.6 * eye.s) / T) : big ? 18 * vp.ratio : 11 * vp.ratio
      const d = Math.hypot(p.x - px, p.y - tall - py)
      if (d < r && d < least) {
        least = d
        best = s
      }
    }
    return best
  }

  let restTimer = 0
  function hoverAt(x: number, y: number): void {
    const px = x * vp.ratio
    const py = y * vp.ratio
    clearTimeout(restTimer)
    const prev = hovered
    hovered = hit(px, py)
    if (hovered !== prev) wake()
    canvas.style.cursor = hovered ? 'pointer' : 'grab'
    const entry = hovered && visible.find(v => v.s === hovered)
    if (hovered && entry?.as === 'told') {
      const text = hovered.told
        ? `${hovered.told.by}${hovered.told.by.includes(',') ? ',' : ''} told you about this${hovered.told.where ? ` at ${hovered.told.where}` : ''}.`
        : 'You were here before the brambles took it back.'
      callbacks.onTooltip({ text, x, y })
    } else if (hovered && entry) {
      const text = entry.as === 'free'
        ? hovered.camp !== null
          ? `Your flag. ${hovered.place.known}`
          : `${namelessLabel(hovered)}${hovered.place.known ? `: ${hovered.place.known}` : ''}`
        : `${namelessLabel(hovered)}, caught in the brambles`
      callbacks.onTooltip({ text, x, y })
    } else {
      callbacks.onTooltip(null)
      if (!flat()) {
        restTimer = window.setTimeout(() => {
          const at = geoAt(vp, eye, sheet?.at ?? null, px, py)
          if (at && landOnGlobe(at) && !flight) {
            callbacks.onTooltip({
              text: `Spoken here: ${heardAt(at.lat, at.lon).map(t => t.own).join(', ')}`,
              x,
              y,
            })
          }
        }, 260)
      }
    }
  }

  function select(spot: OverlandSpot | null): void {
    shown = spot
    callbacks.onSelect(spot)
    wake()
  }

  function enterAt(px: number, py: number): void {
    const s = hit(px, py)
    if (s && visible.find(v => v.s === s)?.as !== 'told') {
      callbacks.onEnter(s.place, s)
      return
    }
    const at = geoAt(vp, eye, sheet?.at ?? null, px, py)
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
      callbacks.onNews('That is water. Nobody to talk to but fish.')
      return
    }
    if (eye.s < base() * 0.6) {
      const to = best
      flyTo(to, base() * 2, true, () => callbacks.onEnter(to, null))
    } else {
      callbacks.onEnter(best, null)
    }
  }

  function tap(px: number, py: number): void {
    const s = hit(px, py)
    if (s) {
      select(s)
      if (isReachable(s) && s.camp === null && visible.find(v => v.s === s)?.as !== 'told') beside(s)
      return
    }
    select(null)
    const at = geoAt(vp, eye, sheet?.at ?? null, px, py)
    if (at && flat()) walkTo(at, null)
  }

  const fingers = new Map<number, { x: number; y: number }>()
  let grip: { x: number; y: number; at: At | null; far: boolean; long: number } | null = null
  let pinch: { d: number; s: number; at: At | null } | null = null
  let lastTap = { t: 0, x: 0, y: 0 }
  let turnTimer = 0
  let beyond = 0
  let beyondTimer = 0

  function zoomStep(way: 1 | -1, px = vp.width / 2, py = vp.height / 2): void {
    if (way > 0 && (wish?.s ?? eye.s) >= T * vp.kmax * 0.99) {
      beyond += 1
      clearTimeout(beyondTimer)
      beyondTimer = window.setTimeout(() => { beyond = 0 }, 900)
      if (beyond >= 2) {
        beyond = 0
        enterAt(px, py)
      } else {
        callbacks.onNews('Zoom in once more to go in there.')
      }
      return
    }
    beyond = 0
    zoomTo(nextZoomStop(vp, wish?.s ?? eye.s, way), px, py)
  }

  const snap = () => {
    const target = snapZoom(vp, eye.s)
    if (target !== null) zoomTo(target)
  }

  const onPointerDown = (e: PointerEvent) => {
    canvas.setPointerCapture(e.pointerId)
    fingers.set(e.pointerId, { x: e.offsetX, y: e.offsetY })
    callbacks.onTooltip(null)
    wake()
    const px = e.offsetX * vp.ratio
    const py = e.offsetY * vp.ratio
    if (fingers.size === 2) {
      const [a, b] = [...fingers.values()]
      const mx = ((a.x + b.x) / 2) * vp.ratio
      const my = ((a.y + b.y) / 2) * vp.ratio
      if (grip) clearTimeout(grip.long)
      grip = null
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
      long: e.pointerType === 'mouse'
        ? 0
        : window.setTimeout(() => {
          if (grip && !grip.far) {
            grip = null
            enterAt(px, py)
          }
        }, 520),
    }
  }

  const onPointerMove = (e: PointerEvent) => {
    const px = e.offsetX * vp.ratio
    const py = e.offsetY * vp.ratio
    if (fingers.has(e.pointerId)) fingers.set(e.pointerId, { x: e.offsetX, y: e.offsetY })
    if (pinch && fingers.size === 2) {
      const [a, b] = [...fingers.values()]
      const d = Math.hypot(a.x - b.x, a.y - b.y) / Math.max(1, pinch.d)
      eye.s = clamp(pinch.s * d, vp.fit, T * vp.kmax)
      if (pinch.at) pinPoint(vp, eye, sheet?.at ?? null, pinch.at, ((a.x + b.x) / 2) * vp.ratio, ((a.y + b.y) / 2) * vp.ratio)
      wake()
      return
    }
    if (!grip) {
      if (e.pointerType === 'mouse') hoverAt(e.offsetX, e.offsetY)
      return
    }
    if (!grip.far && Math.hypot(px - grip.x, py - grip.y) > 6 * vp.ratio) {
      grip.far = true
      clearTimeout(grip.long)
      follow = false
      flight = null
      wish = null
      canvas.style.cursor = 'grabbing'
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
        pinch = null
        snap()
      }
      return
    }
    const g = grip
    grip = null
    if (!g) return
    clearTimeout(g.long)
    if (g.far) {
      canvas.style.cursor = 'grab'
      return
    }
    const px = e.offsetX * vp.ratio
    const py = e.offsetY * vp.ratio
    const again = e.timeStamp - lastTap.t < 340 && Math.hypot(px - lastTap.x, py - lastTap.y) < 26 * vp.ratio
    lastTap = again ? { t: 0, x: 0, y: 0 } : { t: e.timeStamp, x: px, y: py }
    if (again) enterAt(px, py)
    else tap(px, py)
  }

  const onPointerCancel = (e: PointerEvent) => {
    fingers.delete(e.pointerId)
    if (grip) clearTimeout(grip.long)
    grip = null
    pinch = null
  }

  const onPointerLeave = () => {
    hovered = null
    clearTimeout(restTimer)
    callbacks.onTooltip(null)
  }

  const onContextMenu = (e: MouseEvent) => {
    e.preventDefault()
    if ((e as PointerEvent).pointerType !== 'touch') {
      fingers.clear()
      grip = null
      enterAt(e.offsetX * vp.ratio, e.offsetY * vp.ratio)
    }
  }

  const onWheel = (e: WheelEvent) => {
    e.preventDefault()
    const px = e.offsetX * vp.ratio
    const py = e.offsetY * vp.ratio
    const d = e.deltaMode === 1 ? e.deltaY * 30 : e.deltaY
    if (Math.abs(d) >= 60) {
      zoomStep(d < 0 ? 1 : -1, px, py)
      return
    }
    zoomTo((wish?.s ?? eye.s) * Math.exp(-d * 0.0065), px, py)
    clearTimeout(turnTimer)
    turnTimer = window.setTimeout(snap, 260)
  }

  const onKeyDown = (e: KeyboardEvent) => {
    const tag = (e.target as HTMLElement | null)?.tagName
    if (tag === 'SELECT' || tag === 'INPUT' || tag === 'TEXTAREA') return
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
    } else if (e.key === 'Enter' && e.target === document.body && shown) {
      callbacks.onEnter(shown.place, shown)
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
    const prevBase = base()
    const close = eye.s / prevBase
    vp = measureViewport(canvas.clientWidth || innerWidth, canvas.clientHeight || innerHeight, devicePixelRatio)
    canvas.width = vp.width
    canvas.height = vp.height
    eye.s = clamp(close * base(), vp.fit, T * vp.kmax)
    snap()
    wake()
  }

  canvas.addEventListener('pointerdown', onPointerDown)
  canvas.addEventListener('pointermove', onPointerMove)
  canvas.addEventListener('pointerup', onPointerUp)
  canvas.addEventListener('pointercancel', onPointerCancel)
  canvas.addEventListener('pointerleave', onPointerLeave)
  canvas.addEventListener('contextmenu', onContextMenu)
  canvas.addEventListener('wheel', onWheel, { passive: false })
  window.addEventListener('keydown', onKeyDown)
  window.addEventListener('keyup', onKeyUp)
  window.addEventListener('blur', onBlur)
  window.addEventListener('resize', resize)
  document.addEventListener('visibilitychange', onVisibilityChange)

  // Initial state & intro flight: preserve pending ring growth when returning from a cleared spot.
  const hasGrowth = world.spots.some(s => s.r !== s.goal)
  growDelay = hasGrowth && !still ? 0.35 : 0
  syncWorld(!hasGrowth || still)
  want(pageNear(hero.lat, hero.lon))
  let introTimer = 0
  if (!initialEye?.s && !skipIntro) {
    const landS = landingScale(vp)
    introTimer = window.setTimeout(() => {
      if (!disposed && !flight && !wish) {
        flyTo(hero, landS, false, () => { follow = true })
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
      flyTo(hero, Math.max(eye.s, base() * 2), false, () => { follow = true })
    },
    flyGlobe() {
      flyTo({ lat: clamp(eye.lat, -35, 35), lon: eye.lon }, vp.fit, false)
    },
    zoomStep,
    zoomTo,
    walkOrFlyTo(spot) {
      if (!isReachable(spot) || !beside(spot)) {
        flyTo(
          { lat: spot.place.lat - 0.06, lon: spot.place.lon + 0.26 / Math.cos(spot.place.lat * RAD) },
          Math.max(base(), eye.s),
          true,
          () => {
            follow = true
            select(spot)
          },
        )
      }
    },
    isReachable,
    lightTongue(code) {
      litTongue = !code || litTongue === code ? '' : code
      globePainter.tongue = litTongue ? reachOf(litTongue, globe.ground) : null
      if (litTongue) flyTo({ lat: eye.lat, lon: eye.lon }, vp.fit, false)
      else wake()
      return litTongue || null
    },
    makeRoomForCard(spot, rect) {
      if (shown !== spot || flight || hero.way.length || !rect.width) return
      const p = stood(spot)
      if (p.front < 0.1) return
      const x = p.x / vp.ratio
      const y = p.y / vp.ratio
      const under = x > rect.left - 44 && y > rect.top - 20 && y < rect.bottom + 60
      const off = x < 24 || y < 70 || x > innerWidth - 24 || y > innerHeight - 24
      if (!under && !off) return
      const broad = rect.width > innerWidth * 0.7
      const to = geoAt(
        vp,
        eye,
        sheet?.at ?? null,
        vp.width / 2 + p.x - (broad ? innerWidth / 2 : rect.left / 2) * vp.ratio,
        vp.height / 2 + p.y - (broad ? rect.top / 2 + 30 : innerHeight / 2) * vp.ratio,
      )
      if (to) flyTo(to, eye.s, false)
    },
    wake,
    isSleeping: () => rafId === 0,
    dispose() {
      disposed = true
      clearTimeout(introTimer)
      clearTimeout(restTimer)
      clearTimeout(turnTimer)
      clearTimeout(beyondTimer)
      if (grip) clearTimeout(grip.long)
      if (rafId) cancelAnimationFrame(rafId)
      rafId = 0
      pageClient.dispose()
      canvas.removeEventListener('pointerdown', onPointerDown)
      canvas.removeEventListener('pointermove', onPointerMove)
      canvas.removeEventListener('pointerup', onPointerUp)
      canvas.removeEventListener('pointercancel', onPointerCancel)
      canvas.removeEventListener('pointerleave', onPointerLeave)
      canvas.removeEventListener('contextmenu', onContextMenu)
      canvas.removeEventListener('wheel', onWheel)
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', onBlur)
      window.removeEventListener('resize', resize)
      document.removeEventListener('visibilitychange', onVisibilityChange)
      for (const el of tags.values()) el.remove()
      tags.clear()
    },
  }
}
