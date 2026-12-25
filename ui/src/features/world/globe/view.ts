import { hash2 } from '../../../domain/world/noise'
import type { SunPosition } from '../../../domain/world/sun'
import { edgeOf, toCanvas } from '../art/canvas'
import { PERSON } from '../art/people'
import { sprite, type Sprite } from '../art/pixels'
import { SHEET_ROW } from '../town/folk'
import type { Stage } from './orbit'
import { project } from './ornaments'
import { paintSpace, type Planet, type PlanetView } from './planet'

/** Puts one moment of the globe on the canvas: stars, the planet painted pixel by
 * pixel, and the little things standing on it. The planet is painted small and
 * enlarged by whole pixels; what stands on it is placed at the screen's own
 * resolution, so it glides while the art stays sharp. */

/** Something standing on the planet, by the point on the ground it touches. */
export interface Standing {
  lat: number
  lon: number
  art: HTMLCanvasElement
  /** Art pixels it rides above the ground, as a boat does on a swell. */
  lift?: number
  picked?: boolean
  /** Seconds since it was chosen, for the ring at its foot. */
  chosen?: number | null
}

/** Somebody up on the very edge of the planet: every pose of theirs, and the one to show. */
export interface Wanderer { sheet: HTMLCanvasElement; heading: keyof typeof SHEET_ROW; frame: number }

export interface GlobeMoment {
  stage: Stage
  view: PlanetView
  sun: SunPosition
  /** Seconds the globe has been turning. */
  clock: number
  /** How far it has turned since it was opened, in degrees, never wrapped. */
  turned: number
  still: boolean
  standing: readonly Standing[]
  wanderer: Wanderer | null
}

/** Things this near the edge of the disc are already going over it. */
export const HORIZON = 0.16
/** Stars slide this many art pixels for every degree the planet turns. */
const PARALLAX = 0.45
const STARS = 46

export interface GlobeView { resize: (stage: Stage, width: number, height: number) => void; draw: (moment: GlobeMoment) => void }

export function createGlobeView(canvas: HTMLCanvasElement, planet: Planet): GlobeView {
  const view = canvas.getContext('2d', { alpha: false })
  const sheet = document.createElement('canvas')
  const paper = sheet.getContext('2d')
  let buffer: Sprite = sprite(1, 1)
  let pixels: ImageData | null = null
  let space: HTMLCanvasElement | null = null
  let twinkles: { x: number; y: number; pace: number }[] = []

  function sky({ stage, clock, turned, view: { lat }, still }: GlobeMoment): void {
    if (!view || !space) return
    const { zoom } = stage
    const wide = space.width * zoom
    const slide = Math.round(turned * PARALLAX * zoom)
    const left = ((slide % wide) + wide) % wide - wide
    const top = Math.round((lat * 0.28 - 20) * zoom)
    for (let x = left; x < canvas.width; x += wide) view.drawImage(space, x, top, wide, space.height * zoom)
    if (still) return
    // A few stars catch the eye now and then: a cross for a moment, then a point.
    view.fillStyle = 'cornsilk'
    for (const { x, y, pace } of twinkles) {
      const shine = Math.sin(clock * pace + x)
      if (shine < 0.72) continue
      const at = { x: ((((x + turned * PARALLAX) % space.width) + space.width) % space.width) * zoom, y: y * zoom + top }
      const reach = shine > 0.93 ? 1 : 0
      view.fillRect(Math.round(at.x) - reach * zoom, Math.round(at.y), (1 + reach * 2) * zoom, zoom)
      view.fillRect(Math.round(at.x), Math.round(at.y) - reach * zoom, zoom, (1 + reach * 2) * zoom)
    }
  }

  function stand(moment: GlobeMoment): void {
    if (!view) return
    const { stage: { zoom }, view: planetView, still } = moment
    const seen = moment.standing.map(item => ({ item, spot: project(item.lat, item.lon, planetView) })).filter(({ spot }) => spot.depth > HORIZON).sort((a, b) => a.spot.y - b.spot.y)
    for (const { item, spot } of seen) {
      const { art } = item
      const x = Math.round((spot.x - art.width / 2) * zoom)
      const y = Math.round((spot.y - art.height + 2 - (item.lift ?? 0)) * zoom)
      if (x > canvas.width || y > canvas.height || x + art.width * zoom < 0 || y + art.height * zoom < 0) continue
      if (item.chosen !== undefined && item.chosen !== null) {
        const reach = still ? 9 : 7 + ((item.chosen * 0.8) % 1) * 7
        view.globalAlpha = still ? 1 : 1 - ((item.chosen * 0.8) % 1)
        view.fillStyle = 'cornsilk'
        for (let step = 0; step < 20; step += 1) {
          const turn = (step / 20) * Math.PI * 2
          view.fillRect(Math.round((spot.x + Math.cos(turn) * reach) * zoom), Math.round((spot.y + Math.sin(turn) * reach * 0.5) * zoom), zoom, zoom)
        }
        view.globalAlpha = 1
      }
      if (item.picked) {
        const edge = edgeOf(art)
        for (const [dx, dy] of [[-zoom, 0], [zoom, 0], [0, -zoom], [0, zoom]]) view.drawImage(edge, x + dx, y + dy, art.width * zoom, art.height * zoom)
      }
      view.drawImage(art, x, y, art.width * zoom, art.height * zoom)
    }
  }

  function wander({ stage: { zoom }, view: { cx, cy, radius }, wanderer }: GlobeMoment): void {
    if (!view || !wanderer) return
    const { width, height, anchorX, anchorY } = PERSON
    const { sheet, heading, frame } = wanderer
    view.drawImage(sheet, frame * width, SHEET_ROW[heading] * height, width, height, Math.round((cx - anchorX) * zoom), Math.round((cy - radius - anchorY + 1) * zoom), width * zoom, height * zoom)
  }

  return {
    resize(stage, width, height) {
      if (canvas.width !== width) canvas.width = width
      if (canvas.height !== height) canvas.height = height
      if (buffer.width === stage.width && buffer.height === stage.height) return
      buffer = sprite(stage.width, stage.height)
      sheet.width = stage.width
      sheet.height = stage.height
      if (!paper) return
      // The painter writes straight into the picture the browser uploads.
      const bytes = new Uint8ClampedArray(buffer.data.buffer as ArrayBuffer)
      pixels = new ImageData(bytes, stage.width, stage.height)
      const field = paintSpace(Math.max(stage.width, 240), stage.height + 44, 9)
      space = toCanvas(field)
      twinkles = Array.from({ length: STARS }, (_, index) => ({ x: Math.floor(hash2(index, 1, 5) * field.width), y: Math.floor(hash2(index, 2, 5) * field.height), pace: 0.5 + hash2(index, 3, 5) * 1.3 }))
    },
    draw(moment) {
      if (!view || !paper || !pixels) return
      const { stage, view: planetView, sun, clock, still } = moment
      buffer.data.fill(0)
      planet.paint(buffer, planetView, sun, still ? 0 : clock)
      paper.putImageData(pixels, 0, 0)
      view.imageSmoothingEnabled = false
      sky(moment)
      view.drawImage(sheet, 0, 0, stage.width * stage.zoom, stage.height * stage.zoom)
      stand(moment)
      wander(moment)
    },
  }
}
