import { fractal2 } from '../../../domain/world/noise'
import type { Heading, Point } from '../../../domain/world/walker'
import { css, cssFrom, edgeOf, letGo, mirrorOf, toCanvas } from '../art/canvas'
import { groundShadow } from '../art/furniture'
import { coin, dewdrop } from '../art/icons'
import { RAMPS } from '../art/palette'
import { PERSON } from '../art/people'
import type { Lens } from './camera'
import { SHEET_ROW } from './folk'
import { cloudShade, daylight, lampPool, lampStrength } from './light'
import { picture, type Mote } from './motes'
import type { Box, Scenery, Thing } from './scenery'
import { FLOWERING, SINKING, type Turn, type Turning } from './turning'

/** Puts one moment of a village on the canvas. It draws at the screen's own
 * resolution. At rest every art pixel is a whole number of screen pixels, so people move
 * smoothly while the art stays sharp. On its way from one closeness to another every picture still
 * begins and ends on a whole screen pixel, so that nothing shows between two that belong together. */

export interface Figure extends Point {
  id: string
  heading: Heading
  frame: number
  sheet: HTMLCanvasElement
  /** How far off the ground they are at this moment. */
  lift: number
}

/** A coin on its way out of the village, or a dewdrop on its way to the thorns: it starts in the
 * world, wherever the camera is by then. A coin ends at a place on the screen, in screen pixels. */
export interface Flight { kind: 'coin' | 'drop'; from: Point; over: Point; to: Point; wait: number; age: number; span: number; /** It ends at a place in the village. */ poured?: boolean }

export interface Moment {
  scenery: Scenery
  lens: Lens
  /** Top left corner of the view, in world pixels. */
  eye: Point
  /** Seconds this village has been open. */
  clock: number
  sunDegrees: number
  still: boolean
  figures: readonly Figure[]
  motes: readonly Mote[]
  weather?: readonly Mote[]
  /** Whoever or whatever is within reach or pointed at: a figure's or a plot's id. */
  picked: string | null
  /** Whoever speaks at this moment, and how far off their chair that takes them, for somebody who belongs to the picture of
   * the room. */
  speaking?: { id: string; lift: number } | null
  /** Whoever at a table has turned around to the learner. */
  turned?: string | null
  /** The learner, whose view of themselves is never blocked. */
  hero: Point
  veils: ReadonlyMap<string, number>
  /** Where brambles are seen through as if with an X-ray, and how far around that, in world pixels. */
  xray: (Point & { reach: number }) | null
  stirs: ReadonlyMap<string, number>
  /** A building being worked on, or springing up finished. */
  jolt: { slotId: string; kind: 'work' | 'rise'; age: number } | null
  mark: (Point & { age: number }) | null
  flights: readonly Flight[]
  /** The village is changing into `scenery`. */
  turn: Turn | null
}

export interface TownView {
  resize: (width: number, height: number) => void
  draw: (moment: Moment) => void
  /** Gives back the memory of the canvas. */
  dispose: () => void
}

/** How much of a bramble still shows where it is seen through. */
const GHOST = 0.2
const FLUTTER = 7
const once = <T,>(make: () => T) => { let made: T | null = null; return () => (made ??= make()) }
const clouds = once(() => toCanvas(cloudShade(256, (x, y) => fractal2(x / 52, y / 38, 91, 3))))
const footShade = once(() => toCanvas(groundShadow(13, 5)))
const drops = once(() => Array.from({ length: 6 }, (_, frame) => toCanvas(dewdrop(frame))))
const coins = once(() => Array.from({ length: 6 }, (_, frame) => toCanvas(coin(frame))))
const pools = new Map<number, HTMLCanvasElement>()
const pool = (radius: number) => { const made = pools.get(radius) ?? toCanvas(lampPool(radius)); pools.set(radius, made); return made }

/** Height and width of something springing up: flat, then tall, then settled. */
export function spring(age: number): { wide: number; tall: number } {
  const wobble = Math.exp(-6.5 * age) * Math.cos(age * 19)
  return { wide: 1 + wobble * 0.22, tall: 1 - wobble * 0.46 }
}

/** A round hole in whole pixels of the village, and everything on the screen but that hole. */
function holeAt({ x, y }: Point, reach: number, sx: (x: number) => number, sy: (y: number) => number, canvas: HTMLCanvasElement): { inside: Path2D; around: Path2D } {
  const [mx, my] = [Math.round(x), Math.round(y)]
  const rows = Array.from({ length: reach * 2 }, (_, row) => Math.round(Math.sqrt(reach * reach - (row + 0.5 - reach) ** 2)))
  const inside = new Path2D()
  // Down its right side and up its left, a step for every row.
  rows.forEach((half, row) => { const at = my - reach + row; if (row === 0) inside.moveTo(sx(mx + half), sy(at)); else inside.lineTo(sx(mx + half), sy(at)); inside.lineTo(sx(mx + half), sy(at + 1)) })
  for (let row = rows.length - 1; row >= 0; row -= 1) { const at = my - reach + row; inside.lineTo(sx(mx - rows[row]), sy(at + 1)); inside.lineTo(sx(mx - rows[row]), sy(at)) }
  inside.closePath()
  const around = new Path2D(inside)
  around.rect(0, 0, canvas.width, canvas.height)
  return { inside, around }
}

export function createTownView(canvas: HTMLCanvasElement): TownView {
  const view = canvas.getContext('2d', { alpha: false })
  const shade = document.createElement('canvas')
  const light = shade.getContext('2d')
  let cachedSun = Number.NaN
  let cachedTint: readonly [number, number, number] = [255, 255, 255]
  let cachedTintCss = ''

  function draw(moment: Moment): void {
    if (!view || !light) return
    const { scenery, lens, eye, clock, still } = moment
    const { zoom } = lens
    const { indoors } = scenery
    const dark = indoors ? 0 : lampStrength(moment.sunDegrees)
    const seen = { left: eye.x - 4, top: eye.y - 4, right: eye.x + lens.width + 4, bottom: eye.y + lens.height + 4 }
    const sx = (x: number) => Math.round((x - eye.x) * zoom)
    const sy = (y: number) => Math.round((y - eye.y) * zoom)
    const blit = (art: CanvasImageSource, x: number, y: number, width: number, height: number) => { const [left, top] = [sx(x), sy(y)]; view.drawImage(art, left, top, sx(x + width) - left, sy(y + height) - top) }

    view.imageSmoothingEnabled = false
    view.globalAlpha = 1
    view.globalCompositeOperation = 'source-over'

    /** A picture of the ground, as much of it as is in view. */
    const lay = (art: HTMLCanvasElement, { left, top }: { left: number; top: number }, part: Box = { left, top, width: art.width, height: art.height }) => {
      const [x1, y1] = [Math.max(part.left, Math.floor(eye.x)), Math.max(part.top, Math.floor(eye.y))]
      const [x2, y2] = [Math.min(part.left + part.width, Math.ceil(eye.x + lens.width) + 1), Math.min(part.top + part.height, Math.ceil(eye.y + lens.height) + 1)]
      if (x2 > x1 && y2 > y1) view.drawImage(art, x1 - left, y1 - top, x2 - x1, y2 - y1, sx(x1), sy(y1), sx(x2) - sx(x1), sy(y2) - sy(y1))
    }
    if (indoors) {
      // Around a room there is only the dark.
      view.fillStyle = css(RAMPS.black[0])
      view.fillRect(0, 0, canvas.width, canvas.height)
    }
    lay(moment.turn?.land ?? scenery.land, scenery.whole)
    if (scenery.waterBounds) lay(scenery.waves[still ? 0 : Math.floor(clock * 3) % scenery.waves.length], { left: 0, top: 0 }, scenery.waterBounds)

    if (moment.mark) {
      const { x, y, age } = moment.mark
      const reach = 3 + Math.min(1, age * 5) * 4
      view.globalAlpha = Math.max(0, 1 - age / 0.6)
      view.fillStyle = 'cornsilk'
      for (let step = 0; step < 16; step += 1) {
        const turn = (step / 16) * Math.PI * 2
        view.fillRect(sx(Math.round(x + Math.cos(turn) * reach)), sy(Math.round(y + Math.sin(turn) * reach * 0.5)), zoom, zoom)
      }
      view.globalAlpha = 1
    }

    const outlined = (art: HTMLCanvasElement, paint: (source: HTMLCanvasElement, dx: number, dy: number) => void) => {
      const edge = edgeOf(art)
      const reach = Math.max(1, Math.round(zoom * 0.7))
      for (const [dx, dy] of [[-reach, 0], [reach, 0], [0, -reach], [0, reach]]) paint(edge, dx, dy)
    }

    // The hole is round in the pixels of the village, like everything else there.
    const { xray } = moment
    const hole = xray && xray.reach >= 2 ? holeAt(xray, Math.round(xray.reach), sx, sy, canvas) : null
    const nearHole = ({ x, y, box }: Thing) => {
      const across = Math.max(x + box.left - xray!.x, 0, xray!.x - (x + box.left + box.width))
      const down = Math.max(y + box.top - xray!.y, 0, xray!.y - (y + box.top + box.height))
      return across * across + down * down < xray!.reach * xray!.reach
    }

    const stand = (thing: Thing) => {
      const frame = thing.frames[still || thing.frames.length === 1 ? 0 : Math.floor(clock * FLUTTER) % thing.frames.length]
      const art = thing.sign && thing.slotId !== null && thing.slotId === moment.turned ? mirrorOf(frame) : frame
      const left = thing.x - thing.anchor.x
      const top = thing.y - thing.anchor.y
      if (left > seen.right || left + art.width < seen.left || top > seen.bottom || top + art.height < seen.top) return
      const wide = Math.round(art.width * zoom)
      const high = (rows: number) => Math.round(rows * zoom)
      const x = sx(left)
      const raised = moment.speaking && thing.sign && moment.speaking.id === thing.slotId ? moment.speaking.lift : 0
      const y = sy(top - raised) + (thing.bobbing && !still ? Math.round(Math.sin(clock * 1.5 + thing.x) * zoom * 0.9) : 0)
      const jolt = moment.jolt && moment.jolt.slotId === thing.slotId ? moment.jolt : null
      if (hole && thing.flowering && thing.depth > 0 && nearHole(thing)) {
        // All of it but for the hole, and inside the hole only a ghost of it.
        for (const [cut, shows] of [[hole.around, 1], [hole.inside, GHOST]] as const) {
          view.save()
          view.clip(cut, 'evenodd')
          view.globalAlpha = shows
          view.drawImage(art, sx(left), sy(top), Math.round(art.width * zoom), Math.round(art.height * zoom))
          view.restore()
        }
        return
      }
      const veil = moment.veils.get(thing.key) ?? 1
      view.globalAlpha = veil
      if (jolt) {
        const { wide: stretch, tall } = jolt.kind === 'rise' ? spring(jolt.age) : { wide: 1, tall: 1 }
        const shake = jolt.kind === 'work' ? Math.round(Math.sin(jolt.age * 62)) * Math.max(1, zoom >> 1) : 0
        const foot = sx(thing.x)
        const floor = sy(thing.y)
        view.drawImage(art, Math.round(foot - thing.anchor.x * zoom * stretch) + shake, Math.round(floor - thing.anchor.y * zoom * tall), Math.round(wide * stretch), Math.round(art.height * zoom * tall))
      } else {
        const stir = moment.stirs.get(thing.key) ?? 0
        if ((thing.sway > 0 && !still) || stir > 0) {
          // Gusts cross the village from west to east; tops move most, roots not at all.
          const gust = 0.35 + 0.65 * Math.max(0, Math.sin(clock * 0.55 - thing.x * 0.008 + thing.y * 0.003))
          const bend = Math.sin(clock * 1.9 + thing.x * 0.31) * gust * thing.sway * zoom * 0.55 + Math.sin(clock * 21) * stir * zoom * 0.7
          const cut = [Math.round(art.height * 0.34), Math.round(art.height * 0.62)]
          const band = (from: number, to: number, share: number) => view.drawImage(art, 0, from, art.width, to - from, x + Math.round(bend * share), y + high(from), wide, high(to) - high(from))
          band(cut[1], art.height, 0)
          band(cut[0], cut[1], 0.5)
          band(0, cut[0], 1)
        } else {
          if (thing.sign && moment.picked === thing.slotId) outlined(art, (edge, dx, dy) => view.drawImage(edge, x + dx, y + dy, wide, high(art.height)))
          view.drawImage(art, x, y, wide, high(art.height))
        }
        if (thing.glow && dark > 0) {
          view.globalAlpha = dark * veil
          view.drawImage(thing.glow, x, y, wide, high(art.height))
        }
      }
      view.globalAlpha = 1
    }

    const appear = (figure: Figure) => {
      const { width, height, anchorX, anchorY } = PERSON
      if (figure.x + width < seen.left || figure.x - width > seen.right || figure.y < seen.top || figure.y - height > seen.bottom) return
      const x = sx(figure.x - anchorX)
      const y = sy(figure.y - anchorY - figure.lift)
      const paint = (source: HTMLCanvasElement, dx: number, dy: number) => view.drawImage(source, figure.frame * width, SHEET_ROW[figure.heading] * height, width, height, x + dx, y + dy, Math.round(width * zoom), Math.round(height * zoom))
      blit(footShade(), figure.x - 6, figure.y - 3, 13, 5)
      if (moment.picked === figure.id) outlined(figure.sheet, paint)
      paint(figure.sheet, 0, 0)
    }

    /** Something springing up from its foot, or sinking into the ground: `left` of it still shows. */
    const rise = (thing: Thing, art: HTMLCanvasElement, tall: number, left = 1) => {
      const rows = Math.max(0, Math.round(thing.anchor.y * left))
      if (rows > 0) view.drawImage(art, 0, 0, art.width, rows, sx(thing.x - thing.anchor.x), Math.round(sy(thing.y) - rows * zoom * tall), art.width * zoom, Math.round(rows * zoom * tall))
    }
    const change = ({ was, is, at }: Turning, age: number) => {
      const since = age - at
      if (since < 0) { if (was) stand(was); return }
      if (was?.flowering && (!is || !is.flowering)) {
        if (since < FLOWERING + SINKING) rise(was, was.flowering, spring(since).tall, since < FLOWERING ? 1 : 1 - ((since - FLOWERING) / SINKING) ** 1.6)
      } else if (is && !was) { if (since < 0.6) rise(is, is.frames[0], spring(since).tall); else stand(is) }
      else if (is) stand(is)
    }

    let next = 0
    const { turn } = moment
    for (const thing of turn ? turn.things : scenery.things) {
      while (next < moment.figures.length && moment.figures[next].y <= thing.depth) appear(moment.figures[next++])
      if (turn) change(thing as Turning, turn.age); else stand(thing as Thing)
    }
    while (next < moment.figures.length) appear(moment.figures[next++])

    const scatter = (mote: Mote) => {
      const { art, alpha } = picture(mote)
      if (alpha <= 0) return
      view.globalAlpha = alpha
      blit(art, mote.x - (art.width >> 1), mote.y - (art.height >> 1), art.width, art.height)
    }
    for (const mote of moment.motes) if (mote.kind !== 'firefly') scatter(mote)
    if (moment.weather) for (const mote of moment.weather) if (mote.kind !== 'firefly') scatter(mote)
    view.globalAlpha = 1

    if (dark < 1 && !still && !indoors) {
      const tile = clouds()
      const size = tile.width * 2
      const drift = { x: clock * 7, y: clock * 2.2 }
      view.globalAlpha = 1 - dark
      for (let x = Math.floor((eye.x - drift.x) / size) * size + drift.x; x < seen.right; x += size)
        for (let y = Math.floor((eye.y - drift.y) / size) * size + drift.y; y < seen.bottom; y += size) blit(tile, x, y, size, size)
      view.globalAlpha = 1
    }

    if (moment.sunDegrees !== cachedSun) {
      cachedSun = moment.sunDegrees
      cachedTint = daylight(cachedSun)
      cachedTintCss = cssFrom(cachedTint)
    }
    const tint = cachedTint
    if (!indoors && tint[0] + tint[1] + tint[2] < 765) {
      const ox = Math.floor(eye.x)
      const oy = Math.floor(eye.y)
      const width = Math.ceil(lens.width) + 2
      const height = Math.ceil(lens.height) + 2
      if (shade.width !== width || shade.height !== height) { shade.width = width; shade.height = height }
      light.globalCompositeOperation = 'source-over'
      light.globalAlpha = 1
      light.fillStyle = cachedTintCss
      light.fillRect(0, 0, width, height)
      if (dark > 0) {
        const shine = (radius: number, x: number, y: number, strength: number) => {
          if (x + radius < seen.left || x - radius > seen.right || y + radius < seen.top || y - radius > seen.bottom) return
          const art = pool(radius)
          light.globalAlpha = strength
          light.drawImage(art, Math.round(x - radius - ox), Math.round(y - art.height / 2 - oy))
        }
        for (const thing of scenery.lights) {
          const flicker = still ? 1 : 0.94 + Math.sin(clock * 7 + thing.x) * 0.03 + Math.sin(clock * 17.3 + thing.y) * 0.03
          shine(thing.light, thing.x, thing.y - 3, dark * 0.86 * flicker)
          if (thing.lightRise > 20) shine(26, thing.x, thing.y - thing.lightRise, dark * flicker)
        }
        // The learner carries a lantern, so nobody has to feel their way.
        shine(38, moment.hero.x, moment.hero.y - 6, dark * 0.62)
        // Windows and lamps themselves are not dimmed at all.
        light.globalCompositeOperation = 'lighter'
        light.globalAlpha = dark
        for (const thing of scenery.glows) {
          const glow = thing.glow!
          const left = thing.x - thing.anchor.x
          const top = thing.y - thing.anchor.y
          if (left > seen.right || left + glow.width < seen.left || top > seen.bottom || top + glow.height < seen.top) continue
          light.drawImage(glow, left - ox, top - oy)
        }
      }
      view.globalCompositeOperation = 'multiply'
      blit(shade, ox, oy, width, height)
      view.globalCompositeOperation = 'source-over'
    }
    for (const mote of moment.motes) if (mote.kind === 'firefly') scatter(mote)
    if (moment.weather) for (const mote of moment.weather) if (mote.kind === 'firefly') scatter(mote)
    view.globalAlpha = 1

    const scale = Math.max(1, Math.round(zoom * 0.7))
    for (const flight of moment.flights) {
      const t = Math.max(0, Math.min(1, (flight.age - flight.wait) / flight.span))
      if (flight.age < flight.wait) continue
      // Out in a scatter, a beat in the air, then drawn in ever faster.
      const out = Math.min(1, t / 0.4)
      const home = Math.max(0, (t - 0.34) / 0.66) ** 2.4
      const easeOut = 1 - (1 - out) ** 3
      const art = (flight.kind === 'coin' ? coins() : drops())[Math.floor(flight.age * 14) % 6]
      const [startX, startY] = [sx(flight.from.x), sy(flight.from.y)]
      // Paid by somebody at the top of the screen, they still scatter in sight.
      const [overX, overY] = [sx(flight.over.x), Math.max(art.height * scale, sy(flight.over.y))]
      const end = flight.poured ? { x: sx(flight.to.x), y: sy(flight.to.y) } : flight.to
      const x = startX + (overX - startX) * easeOut + (end.x - overX) * home
      const y = startY + (overY - startY) * easeOut + (end.y - overY) * home
      view.drawImage(art, Math.round(x - (art.width * scale) / 2), Math.round(y - (art.height * scale) / 2), art.width * scale, art.height * scale)
    }
  }

  return {
    resize(width, height) {
      if (canvas.width !== width) canvas.width = width
      if (canvas.height !== height) canvas.height = height
    },
    draw,
    dispose() { letGo(canvas, shade) },
  }
}
