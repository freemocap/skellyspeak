import { GH, GW, cellAt, type Globe } from '../../../domain/world/globe-grid'
import { kmTo, turned, type At } from '../../../domain/world/land'
import { hash2, sequence } from '../../../domain/world/noise'
import { sunOverhead } from '../../../domain/world/sun'
import { reachOf } from '../../../domain/world/tongues'
import { countsFor } from '../../../platform/diagnostics/resources'
import type { EarthView } from '../../../state/world/sky'
import { blank, bytesIn, css, letGo, toCanvas } from '../art/canvas'
import { ACCENTS, RAMPS, color, mix, type Color } from '../art/palette'
import { skelly } from '../art/people'
import { outline, sprite, stamp } from '../art/pixels'
import { SHINING, STUFFS, drawBody, seen, type View } from '../art/skeleton'
import { Heavens } from '../art/sky'
import { Relief } from '../art/solid'
import { litter } from '../art/thorns'
import type { Glowing } from '../overland/engine'
import { GlobePainter, seenAt, type Outbreak } from '../overland/globe-painter'
import { createActor, palmOf, type Gesture } from './acting'

/** Where the learner's journey begins: the sky, the world in it, and the great Skelly, who is larger than
 * the world, shows it to the tiny piece of him that he has on his hand, and sends it down to talk with people. */

export type NetworkStage = 'off' | 'roads' | 'bridges'

export interface Cosmos {
  resize: () => void
  setStill: (still: boolean) => void
  /** How much of the picture lies under a panel, from below, in CSS pixels. */
  keepClear: (below: number) => void
  /** The great one comes up. */
  rise: () => void
  act: (gesture: Gesture) => void
  /** Whether he is talking. */
  speak: (speaking: boolean) => void
  /** The little one, who has been walking on the world, jumps onto his hand. */
  hop: () => void
  /** Brambles break out all over the world, in so many seconds. */
  overgrow: (seconds: number) => void
  /** Shows golden SkellyNet hubs and postal arcs (and cross-language bridges) lighting up on the globe. */
  network: (stage: NetworkStage) => void
  /** Languages glow wherever they are spoken. */
  light: (tongues: readonly Glowing[]) => void
  turnTo: (at: At) => void
  /** The moment that is looked at, the weather there was, and what is to be seen of the sky. */
  dress: (view: EarthView) => void
  /** Whether the brambles can be seen, or only the Earth. */
  tell: (telling: boolean) => void
  /** Takes hold of the world, turns it along by so many CSS pixels, and lets go of it again. */
  grab: () => void
  drag: (dx: number, dy: number) => void
  release: () => void
  /** The little one flies down to the world. */
  send: (to: At, landed: () => void) => void
  dispose: () => void
}

/** About as many pixels as the whole picture has for him and the little one. They are drawn as large as that makes them. */
const PIXELS = 150_000
/** Target 30 fps for the pixel-art cosmos scene, backing off further on slow CPUs so input stays responsive. */
const MIN_FRAME_MS = 1000 / 30
const LIGHT_DAY_CSS = css(color('d9d2c4'))
const LIGHT_HALO_CSS = css(color('ffb545'))
const LIGHT_CORE_CSS = css(color('fff1c0'))
/** Where the world hangs before anybody holds it: the part of the picture below the name. */
const ALONE = { down: 0.61, size: 0.25 }
const RISE_S = 1.9
const HOP_S = 1.05
const FLIGHT_S = 1.9
const SPIN = 5
const SPROUTS = 340
/** How far each of them grows, in kilometers, until all of the land is theirs. */
const SPREADS_KM = 1500
const ROAD_IGNITE_S = 1.35
const BRIDGE_IGNITE_S = 1.25

/** Real-world SkellyNet showcase hubs distributed across hemispheres so whichever side faces the learner
 * displays glowing postal roads, population-scaled antenna rings, and cross-language sea bridges. */
interface ShowcaseHub extends At { readonly id: string; readonly weight: number }
const SHOWCASE_HUBS: readonly ShowcaseHub[] = [
  { id: 'oaxaca', lat: 17.06, lon: -96.72, weight: 0.72 },
  { id: 'puebla', lat: 19.04, lon: -98.2, weight: 1.0 },
  { id: 'cdmx', lat: 19.43, lon: -99.13, weight: 1.45 },
  { id: 'veracruz', lat: 19.17, lon: -96.13, weight: 0.82 },
  { id: 'belize', lat: 17.5, lon: -88.19, weight: 0.65 },
  { id: 'new-orleans', lat: 29.95, lon: -90.07, weight: 0.92 },
  { id: 'tampa', lat: 27.95, lon: -82.46, weight: 0.95 },
  { id: 'bogota', lat: 4.71, lon: -74.07, weight: 1.2 },
  { id: 'lima', lat: -12.05, lon: -77.04, weight: 1.25 },
  { id: 'madrid', lat: 40.42, lon: -3.7, weight: 1.15 },
  { id: 'paris', lat: 48.86, lon: 2.35, weight: 1.3 },
  { id: 'london', lat: 51.51, lon: -0.13, weight: 1.3 },
  { id: 'casablanca', lat: 33.57, lon: -7.59, weight: 1.0 },
  { id: 'cairo', lat: 30.04, lon: 31.24, weight: 1.4 },
  { id: 'beirut', lat: 33.89, lon: 35.5, weight: 0.85 },
  { id: 'istanbul', lat: 41.01, lon: 28.98, weight: 1.3 },
  { id: 'tokyo', lat: 35.68, lon: 139.65, weight: 1.45 },
  { id: 'seoul', lat: 37.57, lon: 126.98, weight: 1.3 },
  { id: 'taipei', lat: 25.03, lon: 121.57, weight: 1.05 },
]
const HUB_BY_ID = new Map(SHOWCASE_HUBS.map(hub => [hub.id, hub]))
const SHOWCASE_ROADS: readonly (readonly [string, string])[] = [
  ['oaxaca', 'puebla'], ['puebla', 'cdmx'], ['puebla', 'veracruz'], ['oaxaca', 'veracruz'],
  ['tampa', 'new-orleans'], ['bogota', 'lima'],
  ['paris', 'london'], ['paris', 'madrid'],
  ['cairo', 'beirut'], ['cairo', 'casablanca'],
  ['tokyo', 'seoul'], ['seoul', 'taipei'],
]
const SHOWCASE_BRIDGES: readonly (readonly [string, string])[] = [
  ['veracruz', 'tampa'], ['veracruz', 'belize'], ['belize', 'new-orleans'],
  ['madrid', 'casablanca'], ['paris', 'cairo'], ['istanbul', 'beirut'],
  ['london', 'new-orleans'], ['bogota', 'oaxaca'],
]

const soft = (t: number) => { const s = Math.max(0, Math.min(1, t)); return s * s * (3 - 2 * s) }
const mixed = (a: number, b: number, t: number) => a + (b - a) * t

interface Plan {
  w: number
  h: number
  /** The middle of his ribs, and how many pixels a meter of him has. */
  him: View
  /** The world as he shows it, and as it hangs there at first. */
  held: { x: number; y: number; r: number }
  first: { x: number; y: number; r: number }
}
/** From the middle of his ribs to the top of his head, with some room to move, and to the elbow below, in meters. */
const [ABOVE, UNDER] = [0.475, 0.2]

/** Puts everybody where there is room: side by side, or on a phone the world below his hand. */
export function arrange(w: number, h: number, below: number): Plan {
  const tall = Math.max(60, h - below)
  const first = { x: w / 2, y: h * ALONE.down, r: Math.min(h * ALONE.size, w * 0.36) }
  if (w > tall * 1.2) {
    const scale = Math.min(tall / (ABOVE + UNDER), w / 1.36)
    const x = w / 2 - scale * 0.4
    return { w, h, him: { x, y: tall / 2 + scale * (ABOVE - UNDER) / 2, scale }, first, held: { x: x + scale * 0.75, y: tall / 2 - scale * 0.05, r: scale * 0.205 } }
  }
  const scale = Math.min(tall / 1.3, w / 0.84)
  const [x, y] = [w / 2 - scale * 0.14, Math.max(scale * ABOVE, tall * 0.36)]
  return { w, h, him: { x, y, scale }, first, held: { x: x + scale * 0.3, y: Math.min(tall - scale * 0.24, y + scale * 0.52), r: scale * 0.205 } }
}

/** When brambles get to each part of the world, if they break out everywhere at once. */
export function outbreakOver(globe: Globe, seed: number): Outbreak & { sprouts: (At & { at: number })[] } {
  const [width, height] = [480, 240]
  const when = new Float32Array(width * height).fill(1)
  const random = sequence(seed)
  const sprouts: (At & { at: number })[] = []
  for (let tries = 0; tries < SPROUTS * 12 && sprouts.length < SPROUTS; tries += 1) {
    const at = { lat: Math.asin(random() * 2 - 1) * (180 / Math.PI), lon: random() * 360 - 180 }
    if (globe.ground[cellAt(at.lat, at.lon)]) sprouts.push({ ...at, at: 0.02 + random() * 0.5 })
  }
  for (const sprout of sprouts) {
    const up = SPREADS_KM / 111.2
    const [from, to] = [Math.max(0, Math.floor((90 - sprout.lat - up) / 180 * height)), Math.min(height - 1, Math.ceil((90 - sprout.lat + up) / 180 * height))]
    for (let row = from; row <= to; row += 1) {
      const lat = 90 - (row + 0.5) / height * 180
      const half = Math.min(width / 2, Math.ceil(up / Math.max(0.06, Math.cos(lat * Math.PI / 180)) / 360 * width))
      const middle = Math.floor((sprout.lon + 180) / 360 * width)
      for (let off = -half; off < half; off += 1) {
        const column = ((middle + off) % width + width) % width
        const share = kmTo(sprout, { lat, lon: (column + 0.5) / width * 360 - 180 }) / SPREADS_KM
        if (share >= 1) continue
        const n = row * width + column
        when[n] = Math.min(when[n], sprout.at + share * 0.48 + (hash2(column, row, seed) - 0.5) * 0.05)
      }
    }
  }
  return { width, height, when, now: 0, sprouts }
}

interface Scrap { x: number; y: number; dx: number; dy: number; age: number; long: number; art: HTMLCanvasElement }

export function createCosmos({ canvas, globe, lights }: { canvas: HTMLCanvasElement; globe: Globe; /** Where many people live, the largest first. */ lights: readonly At[] }): Cosmos {
  const front = canvas.getContext('2d', { alpha: false })
  if (!front) return { resize() {}, setStill() {}, keepClear() {}, rise() {}, act() {}, speak() {}, hop() {}, overgrow() {}, network() {}, light() {}, turnTo() {}, dress() {}, tell() {}, grab() {}, drag() {}, release() {}, send(_, landed) { landed() }, dispose() {} }
  const paper = front
  const painter = new GlobePainter(globe)
  painter.alone = true
  const outbreak = outbreakOver(globe, 7)
  painter.outbreak = outbreak
  const preparedLights = lights.map((pt, nth) => {
    const cell = cellAt(pt.lat, pt.lon)
    const unitVec = seenAt({ lat: 0, lon: 0 }, pt)
    const outbreakIdx = Math.floor(Math.floor(cell / GW) / GH * outbreak.height) * outbreak.width + Math.floor((cell % GW) / GW * outbreak.width)
    return { lat: pt.lat, lon: pt.lon, cell, ux: unitVec.x, uy: unitVec.y, uz: unitVec.front, outbreakIdx, nth }
  })
  const small = { down: toCanvas(skelly('down', 0)), side: [0, 1, 2, 3].map(frame => toCanvas(skelly('side', frame))) }
  const actor = createActor()
  const reaches = new Map<string, Uint8Array>()

  let below = 0
  /** How large his pixels are on the screen, and those of the world and the sky, which are finer. */
  let scale = 1
  let grid = 1
  /** How many of the screen's pixels make one of the canvas: as many as its finest pixels are large. */
  let step = 1
  /** Where everybody is on the way to, and where they are. */
  let goal = arrange(300, 200, 0)
  let plan = goal
  const heavens = new Heavens()
  let sky: { canvas: HTMLCanvasElement; image: ImageData; data: Uint32Array } | null = null
  let moment: number | null = null
  /** He is drawn anew for each picture, in a place of his own. */
  let cast: { relief: Relief; canvas: HTMLCanvasElement; image: ImageData; data: Uint32Array } | null = null

  let still = false
  let clock = 0
  let up = 0
  let rising = false
  /** Since the little one has left the world for the open hand, in units of that jump. */
  let hopped: number | null = null
  let growing = 0
  let netStage: NetworkStage = 'off'
  let roadProgress = 0
  let bridgeProgress = 0
  let flight: { to: At; t: number; landed: () => void } | null = null
  let gone: { at: At; t: number } | null = null
  let eye = { lat: 14, lon: 10 }
  let aim: At | null = null
  /** How fast the world turns, in degrees a second, and whether somebody has a hold of it. */
  let spin = { lat: 0, lon: SPIN }
  let held = false
  let turnedAt = 0
  let steps = 0
  let starry: Uint32Array | null = null
  let flips = false
  let scraps: Scrap[] = []
  let sprouted = 0

  let frame = 0
  let last = 0
  let lastDrawMs = 0
  let disposed = false

  function fit(): void {
    const ratio = devicePixelRatio || 1
    const [width, height] = [Math.max(1, Math.round((canvas.clientWidth || innerWidth) * ratio)), Math.max(1, Math.round((canvas.clientHeight || innerHeight) * ratio))]
    scale = Math.max(1, Math.round(Math.sqrt(width * height / PIXELS)))
    grid = Math.max(1, Math.round(scale / 2))
    step = scale % grid === 0 ? grid : 1
    const [own, high] = [Math.ceil(width / step), Math.ceil(height / step)]
    if (canvas.width !== own || canvas.height !== high) { canvas.width = own; canvas.height = high }
    const [across, down] = [Math.ceil(width / grid), Math.ceil(height / grid)]
    const [w, h] = [Math.ceil(width / scale), Math.ceil(height / scale)]
    const before = goal
    goal = arrange(w, h, below * ratio / scale)
    // Everybody moves over when a panel takes more room, and is simply there in a window of another size.
    if (still || before.w !== w || before.h !== h) plan = goal
    if (!sky || sky.canvas.width !== across || sky.canvas.height !== down) sky = sheetOf(across, down)
    if (!cast || cast.canvas.width !== w || cast.canvas.height !== h) cast = { relief: new Relief(w, h), ...sheetOf(w, h) }
    look()
  }

  /** Something to paint pixel by pixel. */
  function sheetOf(w: number, h: number) {
    const { art: stage } = blank(w, h)
    const image = new ImageData(w, h)
    return { canvas: stage, image, data: new Uint32Array(image.data.buffer) }
  }

  /** Tells him where the world is, seen from where he stands. */
  function look(): void {
    const { him, held } = goal
    actor.see([(held.x - him.x) / him.scale, (him.y - held.y) / him.scale, 0], held.r / him.scale)
    if (still) actor.freeze()
  }

  const put = (art: HTMLCanvasElement, x: number, y: number) => paper.drawImage(art, Math.round(x), Math.round(y))
  const dot = (x: number, y: number, tone: Color, wide = 1) => { paper.fillStyle = css(tone); paper.fillRect(Math.round(x), Math.round(y), wide, wide) }
  const glitter = (x: number, y: number, size: number, tone: Color) => {
    dot(x, y, tone)
    if (size > 0) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) dot(x + dx, y + dy, tone)
    if (size > 1) { dot(x, y, ACCENTS.white); for (const [dx, dy] of [[2, 0], [-2, 0], [0, 2], [0, -2]]) dot(x + dx, y + dy, tone) }
  }

  const bobbing = (slow: number, turn: number, far: number) => still ? 0 : Math.round(Math.sin(clock * slow + turn) * far)
  /** Where he is on his way up. */
  const him = (): View => ({ ...plan.him, y: plan.him.y + (1 - soft(up)) * plan.h * 1.1 })
  const world = () => { const t = soft(up); return { x: mixed(plan.first.x, plan.held.x, t), y: mixed(plan.first.y, plan.held.y, t) + (t > 0 ? bobbing(0.9, 2, 2) * t : 0), r: mixed(plan.first.r, plan.held.r, t) } }
  /** The same in the finer pixels of the world. */
  const finer = ({ x, y, r }: { x: number; y: number; r: number }) => { const k = scale / grid; return { x: x * k, y: y * k, r: r * k } }
  /** Where the little one stands on the open hand. */
  const stand = () => { const [x, y] = seen(him(), palmOf(actor.body)); return { x, y } }

  function drawHim(): void {
    if (up <= 0 || !cast) return
    const { relief, canvas: stage, image, data } = cast
    relief.clear()
    const trunk = drawBody(relief, actor.body, him(), actor.face)
    // The world shines on him, and less friendly the more of it is under brambles.
    relief.ink(data, STUFFS, mix(SHINING, RAMPS.bramble[5], soft(outbreak.now)), { bold: 3, trunk, fade: him().y + plan.him.scale * 0.2, fades: plan.him.scale * 0.1 })
    stage.getContext('2d')?.putImageData(image, 0, 0)
    paper.drawImage(stage, 0, 0)
  }

  function drawWorld(): void {
    const { x, y, r } = finer(world())
    const wide = (Math.round(r) + Math.ceil(r * 0.07) + 8) * 2
    painter.paint({ eye, radius: r, width: wide, height: wide, cx: wide / 2, cy: wide / 2 }, still ? 0 : clock * 3, painter.bare ? 0.92 : 0.55, still)
    paper.setTransform(grid / step, 0, 0, grid / step, 0, 0)
    paper.drawImage(painter.canvas, 0, 0, wide, wide, Math.round(x) - wide / 2, Math.round(y) - wide / 2, wide, wide)
    const lit = painter.tongues
    const sun = seenAt({ lat: 0, lon: 0 }, sunOverhead(painter.moment))
    const tick2 = Math.floor(clock * 2)
    const dayPoints: number[] = []
    const haloPoints: number[] = []
    const corePoints: number[] = []
    for (let i = 0; i < preparedLights.length; i += 1) {
      const pt = preparedLights[i]
      const seen = seenAt(eye, pt)
      if (seen.front < 0.12) continue
      const free = painter.bare || outbreak.when[pt.outbreakIdx] > outbreak.now
      let glows = false
      for (let t = 0; t < lit.length; t += 1) { if (lit[t].reach[pt.cell] > 60) { glows = true; break } }
      if (!free && !glows) continue
      if (!still && !glows && hash2(pt.nth, tick2, 6) > 0.94) continue
      const day = pt.ux * sun.x + pt.uy * sun.y + pt.uz * sun.front > 0.02
      const a = Math.round(x + seen.x * r), b = Math.round(y + seen.y * r)
      if (day && !glows) { if (pt.nth < 60) dayPoints.push(a, b); continue }
      if (pt.nth < 60 || glows) haloPoints.push(a, b)
      corePoints.push(a, b)
    }
    if (dayPoints.length > 0) {
      paper.fillStyle = LIGHT_DAY_CSS
      for (let i = 0; i < dayPoints.length; i += 2) paper.fillRect(dayPoints[i], dayPoints[i + 1], 1, 1)
    }
    if (haloPoints.length > 0) {
      paper.fillStyle = LIGHT_HALO_CSS
      for (let i = 0; i < haloPoints.length; i += 2) {
        const a = haloPoints[i], b = haloPoints[i + 1]
        paper.fillRect(a - 1, b, 1, 1); paper.fillRect(a + 1, b, 1, 1); paper.fillRect(a, b - 1, 1, 1); paper.fillRect(a, b + 1, 1, 1)
      }
    }
    if (corePoints.length > 0) {
      paper.fillStyle = LIGHT_CORE_CSS
      for (let i = 0; i < corePoints.length; i += 2) paper.fillRect(corePoints[i], corePoints[i + 1], 1, 1)
    }
    if (roadProgress > 0.01) drawShowcaseNetwork(x, y, r)
    paper.setTransform(scale / step, 0, 0, scale / step, 0, 0)
    for (const scrap of scraps) {
      const fades = 1 - scrap.age / scrap.long
      paper.globalAlpha = Math.min(1, fades * 1.8)
      put(scrap.art, scrap.x - scrap.art.width / 2, scrap.y - scrap.art.height / 2)
    }
    paper.globalAlpha = 1
  }

  /** Draws lifted 3D pixel-art SkellyNet arcs, population-scaled antenna halos, and cross-language sea bridges over the globe. */
  function drawShowcaseNetwork(x: number, y: number, r: number): void {
    const drawArc = (from: ShowcaseHub, to: ShowcaseHub, progress: number, arch: number, lineTone: Color, pulseTone: Color, phase: number) => {
      if (progress <= 0.02) return
      const a = seenAt(eye, from)
      const b = seenAt(eye, to)
      if (a.front < -0.25 && b.front < -0.25) return
      const steps = 22
      const limit = Math.max(1, Math.round(steps * soft(progress)))
      for (let i = 0; i <= limit; i += 1) {
        const s = i / steps
        const vx = mixed(a.x, b.x, s)
        const vy = mixed(a.y, b.y, s)
        const vz = mixed(a.front, b.front, s)
        const len = Math.hypot(vx, vy, vz) || 1
        const [nx, ny, nz] = [vx / len, vy / len, vz / len]
        const lift = 1 + arch * Math.sin(s * Math.PI)
        // Visible if on the facing hemisphere, or lifted clear above the globe limb.
        if (nz < 0.02 && (nx * nx + ny * ny) * lift * lift <= 1.02) continue
        dot(x + nx * r * lift, y + ny * r * lift, lineTone)
      }
      if (!still && progress >= 0.85) {
        const s = (clock * 0.42 + phase) % 1
        const vx = mixed(a.x, b.x, s)
        const vy = mixed(a.y, b.y, s)
        const vz = mixed(a.front, b.front, s)
        const len = Math.hypot(vx, vy, vz) || 1
        const [nx, ny, nz] = [vx / len, vy / len, vz / len]
        const lift = 1 + arch * Math.sin(s * Math.PI)
        if (nz >= 0.04 || (nx * nx + ny * ny) * lift * lift > 1.02) {
          glitter(x + nx * r * lift, y + ny * r * lift, 1, pulseTone)
        }
      }
    }

    SHOWCASE_ROADS.forEach(([aId, bId], nth) => {
      const a = HUB_BY_ID.get(aId)
      const b = HUB_BY_ID.get(bId)
      if (a && b) drawArc(a, b, roadProgress, 0.055, RAMPS.gold[4], ACCENTS.white, nth * 0.17)
    })

    if (bridgeProgress > 0.01) {
      SHOWCASE_BRIDGES.forEach(([aId, bId], nth) => {
        const a = HUB_BY_ID.get(aId)
        const b = HUB_BY_ID.get(bId)
        if (a && b) drawArc(a, b, bridgeProgress, 0.125, RAMPS.dew[4], RAMPS.dew[5], nth * 0.23 + 0.1)
      })
    }

    const haloGain = soft(roadProgress)
    SHOWCASE_HUBS.forEach((hub, nth) => {
      const pos = seenAt(eye, hub)
      if (pos.front < 0.1) return
      const [hx, hy] = [x + pos.x * r, y + pos.y * r]
      const pulse = still ? 0 : Math.sin(clock * 2.8 + nth) * 0.6
      const ring = Math.max(3, Math.round((2.6 + hub.weight * Math.max(2.2, r * 0.048) + pulse) * haloGain))
      const ringPoints = Math.max(10, Math.round(ring * 4.5))
      for (let i = 0; i < ringPoints; i += 1) {
        const theta = (i / ringPoints) * Math.PI * 2
        dot(hx + Math.cos(theta) * ring, hy + Math.sin(theta) * ring * Math.max(0.55, pos.front), RAMPS.gold[3])
      }
      glitter(hx, hy, hub.weight >= 1.2 ? 1 : 0, RAMPS.gold[5])
      dot(hx, hy, ACCENTS.white)
    })
  }

  /** On top of the world, where the little one walks for as long as it turns. */
  const summit = () => { const { x, y, r } = world(); return { x, y: y - r + 1 } }
  const walks = () => flips ? -1 : 1
  function drawFigure(art: HTMLCanvasElement, x: number, y: number, flip: boolean): void {
    if (!flip) { put(art, x - art.width / 2, y - art.height + 2); return }
    paper.save()
    paper.translate(Math.round(x), 0)
    paper.scale(-1, 1)
    paper.drawImage(art, -Math.round(art.width / 2), Math.round(y - art.height + 2))
    paper.restore()
  }
  function drawLittle(): void {
    const at = stand()
    const arc = plan.him.scale * 0.17
    if (gone) { drawLanding(gone); return }
    if (hopped === null) {
      // The faster the world turns, the faster the little one has to walk to stay on top of it.
      if (flight) { drawFlight(flight, summit()); return }
      const { x, y } = summit()
      drawFigure(still || Math.abs(spin.lon) < 0.6 ? small.down : small.side[Math.floor(steps) % 4], x, y, walks() < 0 && Math.abs(spin.lon) >= 0.6)
      return
    }
    if (hopped < 1) {
      const from = summit()
      const t = soft(hopped)
      const on = (t: number) => ({ x: mixed(from.x, at.x, t), y: mixed(from.y, at.y, t) - Math.sin(t * Math.PI) * arc * 1.5 })
      for (let nth = 5; nth >= 1; nth -= 1) { const { x, y } = on(Math.max(0, t - nth * 0.06)); glitter(x, y - 12, nth < 3 ? 1 : 0, nth % 2 ? ACCENTS.starLight : ACCENTS.star) }
      const { x, y } = on(t)
      drawFigure(small.side[Math.floor(clock * 9) % 4], x, y, at.x < from.x)
      return
    }
    if (!flight) {
      const shine = hopped - 1
      if (!still && shine < 0.5) for (let nth = 0; nth < 8; nth += 1) { const turn = nth / 8 * Math.PI * 2; glitter(at.x + Math.cos(turn) * (6 + shine * 50), at.y - 13 + Math.sin(turn) * (6 + shine * 50), shine < 0.25 ? 1 : 0, ACCENTS.starLight) }
      put(small.down, at.x - small.down.width / 2, at.y - small.down.height + 2 + (still ? 0 : -Math.round(Math.abs(Math.sin(clock * 3.1)) * 1.2)))
      return
    }
    drawFlight(flight, at)
  }
  /** Down to the world in a wide arc. */
  function drawFlight(flight: { to: At; t: number }, at: { x: number; y: number }): void {
    const arc = plan.him.scale * 0.17
    const { x: wx, y: wy, r } = world()
    const seen = seenAt(eye, flight.to)
    const goal = { x: wx + seen.x * r, y: wy + seen.y * r }
    const path = (t: number) => {
      const top = { x: mixed(at.x, goal.x, 0.45), y: Math.min(at.y, goal.y) - arc * 2.2 }
      const s = soft(t) * 0.4 + t * 0.6
      return { x: (1 - s) ** 2 * at.x + 2 * s * (1 - s) * top.x + s * s * goal.x, y: (1 - s) ** 2 * (at.y - 12) + 2 * s * (1 - s) * top.y + s * s * goal.y }
    }
    for (let nth = 1; nth < 14; nth += 1) { const back = flight.t - nth * 0.022; if (back > 0) { const { x, y } = path(back); glitter(x + (hash2(nth, 1, 3) - 0.5) * 5, y + (hash2(nth, 2, 3) - 0.5) * 5, nth < 5 ? 1 : 0, nth % 3 ? RAMPS.gold[4] : ACCENTS.starLight) } }
    const { x, y } = path(flight.t)
    const art = small.side[Math.floor(clock * 9) % 4]
    const k = mixed(1, 0.42, soft((flight.t - 0.35) / 0.65))
    paper.drawImage(art, Math.round(x - art.width * k / 2), Math.round(y - art.height * k / 2), Math.round(art.width * k), Math.round(art.height * k))
  }
  function drawLanding({ at, t }: { at: At; t: number }): void {
    const { x, y, r } = world()
    const seen = seenAt(eye, at)
    for (let nth = 0; nth < 10; nth += 1) { const turn = nth / 10 * Math.PI * 2; const far = 2 + t * 20; if (t < 0.7) glitter(x + seen.x * r + Math.cos(turn) * far, y + seen.y * r + Math.sin(turn) * far, t < 0.35 ? 1 : 0, RAMPS.gold[t < 0.35 ? 5 : 4]) }
    glitter(x + seen.x * r, y + seen.y * r, 2, RAMPS.gold[5])
  }

  function draw(): void {
    if (disposed || !sky) return
    paper.setTransform(1, 0, 0, 1, 0, 0)
    stageDraw(() => {
      const { x, y, r } = finer(world())
      painter.moment = new Date(moment ?? Date.now())
      const { data, image, canvas: stars } = sky!
      const seen = heavens.paint({ eye, at: painter.moment, width: stars.width, height: stars.height, cx: x, cy: y, focal: Math.min(plan.w, plan.h) * 1.35 * scale / grid, clock: still ? 0 : clock, shows: painter.shows, behind: r })
      if (heavens.changed || seen !== starry) { starry = seen; data.set(seen); stars.getContext('2d')?.putImageData(image, 0, 0) }
      paper.setTransform(grid / step, 0, 0, grid / step, 0, 0)
      paper.drawImage(stars, 0, 0)
      paper.setTransform(scale / step, 0, 0, scale / step, 0, 0)
      drawHim()
      drawWorld()
      drawLittle()
    })
  }
  /** All of it is drawn in the pixels of the picture, and shown `scale` times as large. */
  function stageDraw(paint: () => void): void {
    paper.imageSmoothingEnabled = false
    paper.setTransform(scale / step, 0, 0, scale / step, 0, 0)
    paint()
    paper.setTransform(1, 0, 0, 1, 0, 0)
  }

  function burst(): void {
    const { x, y, r } = world()
    while (sprouted < order.length && order[sprouted].at <= outbreak.now) {
      const sprout = order[sprouted]
      sprouted += 1
      const seen = seenAt(eye, sprout)
      if (seen.front < 0.1 || scraps.length > 90) continue
      const turn = Math.atan2(seen.y, seen.x) + (hash2(sprouted, 1, 4) - 0.5) * 1.4
      const fast = r * (0.35 + hash2(sprouted, 2, 4) * 0.7)
      scraps.push({ x: x + seen.x * r, y: y + seen.y * r, dx: Math.cos(turn) * fast, dy: Math.sin(turn) * fast - r * 0.25, age: 0, long: 1.1 + hash2(sprouted, 3, 4) * 1.1, art: scrapArt[sprouted % scrapArt.length] })
    }
  }
  const order = [...outbreak.sprouts].sort((a, b) => a.at - b.at)
  const scrapArt = Array.from({ length: 40 }, (_, nth) => { const letter = litter(nth * 13 + 5); const art = sprite(letter.width + 2, letter.height + 2); stamp(art, letter, 1, 1); outline(art, RAMPS.bramble[0]); return toCanvas(art) })

  function tick(dt: number): void {
    clock += dt
    if (plan !== goal) {
      const k = 1 - Math.exp(-dt * 7)
      const toward = <X extends object>(from: X, to: X): X => Object.fromEntries(Object.entries(from).map(([key, value]) => { const end = to[key as keyof X] as unknown; return [key, typeof value === 'number' ? mixed(value, end as number, k) : toward(value as object, end as object)] })) as X
      const next = toward(plan, goal)
      plan = Math.abs(next.him.y - goal.him.y) + Math.abs(next.held.x - goal.held.x) + Math.abs(next.held.r - goal.held.r) < 0.4 ? goal : next
    }
    if (rising) up = Math.min(1, up + dt / RISE_S)
    if (rising) actor.step(dt)
    if (hopped !== null && up >= 0.92) hopped = hopped < 1 ? Math.min(1, hopped + dt / HOP_S) : hopped + dt
    if (growing > 0 && outbreak.now < 1.05) { outbreak.now = Math.min(1.05, outbreak.now + dt / growing); burst() }
    const roadGoal = netStage === 'off' ? 0 : 1
    const bridgeGoal = netStage === 'bridges' ? 1 : 0
    if (roadProgress !== roadGoal) roadProgress = roadProgress < roadGoal ? Math.min(1, roadProgress + dt / ROAD_IGNITE_S) : Math.max(0, roadProgress - dt / 0.45)
    if (bridgeProgress !== bridgeGoal) bridgeProgress = bridgeProgress < bridgeGoal ? Math.min(1, bridgeProgress + dt / BRIDGE_IGNITE_S) : Math.max(0, bridgeProgress - dt / 0.45)
    scraps = scraps.filter(scrap => scrap.age < scrap.long)
    for (const scrap of scraps) { scrap.age += dt; scrap.x += scrap.dx * dt; scrap.y += scrap.dy * dt; scrap.dx *= 1 - dt * 0.9; scrap.dy += dt * 26 }
    if (aim) {
      const k = 1 - Math.exp(-dt * 3.2)
      eye = { lat: eye.lat + (aim.lat - eye.lat) * k, lon: turned(eye.lon + turned(aim.lon - eye.lon) * k) }
    } else if (!held) {
      // Whoever spins it lets it run, and after a while it turns as it always does.
      const k = 1 - Math.exp(-dt * 0.9)
      spin = { lat: spin.lat * (1 - k * 2.2), lon: spin.lon + (SPIN - spin.lon) * k }
      eye = { lat: Math.max(-72, Math.min(72, eye.lat + spin.lat * dt + (14 - eye.lat) * dt * 0.05)), lon: turned(eye.lon + spin.lon * dt) }
    }
    if (Math.abs(spin.lon) > 1.5) flips = spin.lon < 0
    steps += dt * Math.min(16, 3.4 + Math.abs(spin.lon) * 0.16)
    if (flight) {
      flight.t = Math.min(1, flight.t + dt / FLIGHT_S)
      if (flight.t >= 1) { const { to, landed } = flight; gone = { at: to, t: 0 }; flight = null; setTimeout(landed, 420) }
    }
    if (gone) gone.t += dt
  }
  function loop(now: number): void {
    frame = 0
    if (disposed || still || document.hidden) return
    if (lastDrawMs && now - lastDrawMs < MIN_FRAME_MS * 0.92) {
      frame = requestAnimationFrame(loop)
      return
    }
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 0.033
    last = now
    lastDrawMs = now
    tick(dt)
    draw()
    frame = requestAnimationFrame(loop)
  }
  const wake = () => { if (disposed || document.hidden) return; if (still) draw(); else if (!frame) { last = 0; lastDrawMs = 0; frame = requestAnimationFrame(loop) } }
  const onVisibility = () => {
    if (document.hidden) { if (frame) { cancelAnimationFrame(frame); frame = 0 } }
    else wake()
  }
  document.addEventListener('visibilitychange', onVisibility)

  const uncount = [
    countsFor('opening', () => bytesIn(canvas, sky?.canvas, cast?.canvas) + (sky?.data.byteLength ?? 0) + (cast?.data.byteLength ?? 0) + heavens.bytes + painter.bytes + outbreak.when.byteLength),
    countsFor('globe cells', () => painter.cellBytes),
    countsFor('languages on the globe', () => [...reaches.values()].reduce((sum, reach) => sum + reach.byteLength, 0)),
  ]
  // The graphics chip has started anew, and everything on this canvas is gone.
  canvas.addEventListener('contextrestored', wake)
  fit()
  wake()
  return {
    resize() { fit(); wake() },
    setStill(next) { still = next; look(); if (still && frame) { cancelAnimationFrame(frame); frame = 0 } wake() },
    keepClear(next) { if (Math.abs(next - below) < 1) return; below = next; fit(); wake() },
    rise() { rising = true; if (still) up = 1; wake() },
    act(gesture) { actor.perform(gesture); if (still) actor.freeze(); wake() },
    speak(next) { actor.speak(next && !still); wake() },
    hop() { hopped ??= still ? 2 : 0; wake() },
    overgrow(seconds) { growing = seconds; if (still) outbreak.now = 1.05; wake() },
    network(stage) {
      netStage = stage
      if (stage === 'roads') aim = { lat: 21, lon: -92 }
      else if (stage === 'bridges') aim = { lat: 26, lon: -42 }
      else aim = null
      if (still) {
        roadProgress = stage === 'off' ? 0 : 1
        bridgeProgress = stage === 'bridges' ? 1 : 0
        if (aim) eye = aim
      }
      wake()
    },
    light(tongues) {
      for (const code of [...reaches.keys()]) if (!tongues.some(one => one.code === code)) reaches.delete(code)
      painter.tongues = tongues.map(({ code, ink }) => ({ reach: reaches.get(code) ?? (reaches.set(code, reachOf(code, globe.ground)), reaches.get(code)!), ink }))
      wake()
    },
    turnTo(at) { aim = { lat: Math.max(-40, Math.min(40, at.lat)), lon: at.lon }; if (still) eye = aim; else actor.start(); wake() },
    dress(view) { moment = view.moment; painter.weather = view.clouds; painter.thunder = view.lightning; painter.shows = view.layers; wake() },
    tell(telling) { painter.bare = !telling; painter.outbreak = outbreak; wake() },
    grab() { held = true; aim = null; spin = { lat: 0, lon: 0 }; turnedAt = performance.now(); wake() },
    drag(dx, dy) {
      const much = 57.3 / (world().r * scale / (devicePixelRatio || 1))
      const dt = Math.max(0.004, (performance.now() - turnedAt) / 1000)
      turnedAt = performance.now()
      eye = { lat: Math.max(-72, Math.min(72, eye.lat + dy * much)), lon: turned(eye.lon - dx * much) }
      const k = Math.min(1, dt * 14)
      spin = { lat: spin.lat + (dy * much / dt - spin.lat) * k, lon: spin.lon + (-dx * much / dt - spin.lon) * k }
      wake()
    },
    release() { held = false; if (performance.now() - turnedAt > 120) spin = { lat: 0, lon: 0 }; spin = { lat: Math.max(-120, Math.min(120, spin.lat)), lon: Math.max(-420, Math.min(420, spin.lon)) }; wake() },
    send(to, landed) {
      if (still) { gone = { at: to, t: 1 }; wake(); landed(); return }
      aim = { lat: Math.max(-40, Math.min(40, to.lat)), lon: to.lon }
      if (hopped !== null) { hopped = Math.max(1.6, hopped); actor.perform('bye') }
      flight = { to, t: 0, landed }
      wake()
    },
    dispose() {
      disposed = true
      if (frame) cancelAnimationFrame(frame)
      document.removeEventListener('visibilitychange', onVisibility)
      for (const out of uncount) out()
      canvas.removeEventListener('contextrestored', wake)
      letGo(canvas, sky?.canvas, cast?.canvas)
      sky = cast = null
      heavens.rest()
      painter.tongues = []
      painter.rest()
      reaches.clear()
    },
  }
}
