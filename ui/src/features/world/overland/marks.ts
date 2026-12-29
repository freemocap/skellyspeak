import { hash2 } from '../../../domain/world/noise'
import { STROKES, afloat, boat, boatside } from '../art/boat'
import { css, drawing, letGo, toCanvas } from '../art/canvas'
import { cityscape, type CityLook, type CitySize } from '../art/cityscape'
import { flag } from '../art/ornaments'
import { ACCENTS, RAMPS, color, type Color } from '../art/palette'
import { WALK_FRAMES, skelly, type Facing } from '../art/people'
import { framesOf, landmark, type Landmark } from '../art/landmarks'
import { fromRows, outline, put, sprite, stamp, twice } from '../art/pixels'
import { snare } from '../art/snared'

/** Overland place sprites (free, snared, blossoming, globe markers) and `land.png` loader. */

const FLOWERS = [RAMPS.pink, RAMPS.gold, RAMPS.white]
const CLOTHS = ['red', 'gold', 'teal', 'violet', 'orange', 'cobalt'] as const

export interface PlaceLooks {
  free: HTMLCanvasElement[]
  snared: HTMLCanvasElement
  dx: number
  dy: number
  w: number
  h: number
  going: () => HTMLCanvasElement[]
}

export interface LookInput {
  id: string
  lat: number
  lon: number
  icon: string | null
  isFlag: boolean
  size: CitySize
  look: CityLook
  /** What grows there. */
  land: string
}

/** How tall a sight is on the map. */
const HIGH = 28

/** The places that were looked at last, and more of them than there is ever room for on a screen. Whoever walks around the
 * world would otherwise have thousands with them by the end. */
const MOST_LOOKS = 140
const made = new Map<string, PlaceLooks & { /** When somebody wanted it last. */ used: number }>()
let asked = 0
/** Whether a place has been drawn already. The first time takes a while. */
export const looksReady = (id: string): boolean => made.has(id)

export function looksOf(place: LookInput, order: number): PlaceLooks {
  const known = made.get(place.id)
  if (known) { known.used = asked += 1; return known }
  if (made.size >= MOST_LOOKS) made.delete([...made].reduce((oldest, one) => one[1].used < oldest[1].used ? one : oldest)[0])
  const n = Math.abs(Math.round(place.lat * 173 + place.lon * 311))
  const pick = <X>(k: number, list: readonly X[]) => list[Math.floor(hash2(n, k, 3) * list.length)]

  if (place.isFlag) {
    const cloth = CLOTHS[order % CLOTHS.length]
    const free = [0, 1, 2, 3].map(f => toCanvas(twice(flag(cloth, f))))
    const looks = {
      used: asked += 1,
      free,
      snared: free[0],
      dx: 0,
      dy: 0,
      w: 26,
      h: 32,
      going: () => [],
    }
    made.set(place.id, looks)
    return looks
  }

  // Somebody is up in every one of them, so there is light in the windows.
  const sight = (frame = 0) => landmark(place.icon as Landmark, HIGH, n, { look: place.look, warm: Math.abs(place.lat) < 30, land: place.land }, frame)
  const art = place.icon ? sight() : cityscape(n % 997, place.size, place.look)
  const caught = snare(art, (n % 97) + 3, { much: place.icon ? 1 : place.size })
  let going: HTMLCanvasElement[] | null = null
  const looks = {
    used: asked += 1,
    free: place.icon ? Array.from({ length: framesOf(place.icon as Landmark) }, (_, frame) => toCanvas(sight(frame))) : [toCanvas(art)],
    snared: toCanvas(caught.art),
    dx: caught.dx,
    dy: caught.dy,
    w: art.width,
    h: art.height,
    going: () => {
      going ??= [1, 0.8, 0.55, 0.3, 0.12].map(grown =>
        toCanvas(snare(art, (n % 97) + 3, { much: place.icon ? 1 : place.size, bloom: pick(4, FLOWERS), grown }).art),
      )
      return going
    },
  }
  made.set(place.id, looks)
  return looks
}

const mark = (rows: string[], key: Record<string, number>, dark: string): HTMLCanvasElement => {
  const inner = fromRows(rows, key)
  const art = sprite(inner.width + 2, inner.height + 2)
  stamp(art, inner, 1, 1)
  outline(art, color(dark))
  return toCanvas(art)
}

/** People live there: a light that shines through the brambles, the hotter the nearer to its middle. A dark line around it
 * makes it stand out from any land. */
const WARM = { core: color('fffbe6'), body: color('ffd968'), edge: color('f3a53a'), line: color('2e1406') }
/** The same where none of the languages is spoken that somebody is here for. */
const PALE = { core: color('ffffff'), body: color('d9d0f0'), edge: color('ab9dd2'), line: color('170d2e') }

const round = new Map<string, HTMLCanvasElement>()
/** Draws something round once, `across` pixels wide without the line around it. */
function roundly(key: string, across: number, line: Color, toneAt: (off: number) => Color | null): HTMLCanvasElement {
  const known = round.get(key)
  if (known) return known
  const art = sprite(across + 2, across + 2), middle = (across + 1) / 2
  for (let y = 1; y <= across; y += 1) for (let x = 1; x <= across; x += 1) {
    const off = Math.hypot(x - middle, y - middle), tone = off <= across / 2 + 0.1 ? toneAt(off) : null
    if (tone !== null) put(art, x, y, tone)
  }
  outline(art, line)
  const made = toCanvas(art)
  round.set(key, made)
  return made
}
/** The light of a place, so many pixels across. */
export function lightOf(across: number, warm: boolean): HTMLCanvasElement {
  const { core, body, edge, line } = warm ? WARM : PALE
  return roundly(`${across} ${warm}`, across, line, off => off < across * 0.21 ? core : off < across * 0.39 ? body : edge)
}
/** Around the one that was pressed. */
export const ringOf = (across: number): HTMLCanvasElement => roundly(`${across} ring`, across, WARM.line, off => off > across / 2 - 0.95 ? color('ffffff') : null)

/** The shine around a light, soft on purpose: it is air and not a thing. */
function halo(): HTMLCanvasElement {
  const { art: canvas, paint: paper } = drawing(48, 48)
  if (!paper) return canvas
  const shine = paper.createRadialGradient(24, 24, 2, 24, 24, 24)
  shine.addColorStop(0, css(color('ffe9a0')))
  shine.addColorStop(0.35, css(color('ffc24a', 130)))
  shine.addColorStop(1, css(color('ff9a2a', 0)))
  paper.fillStyle = shine
  paper.fillRect(0, 0, 48, 48)
  return canvas
}

const HOUSE = ['..r..', '.rrr.', 'rrrrr', '.www.', '.wdw.']
/** Something to see, and nobody's town. Over a whole region there are more of those than of cities, and they are smaller;
 * whoever walks about has only a few around. */
const GEM = ['..y..', '.yYy.', 'yYYYy', '.yYy.', '..y..'], LARGE_GEM = ['...y...', '..yYy..', '.yYYYy.', 'yYYYYYy', '.yYYYy.', '..yYy..', '...y...']
/** A capital, as on any map. From far off there is only room for its middle. */
const STAR = ['...y...', '...y...', 'yyyYyyy', '.yYYYy.', '..yYy..', '.yy.yy.', '.y...y.'], SPECK = ['.y.', 'yYy', '.y.']

let marksCache: {
  free: HTMLCanvasElement
  /** A sight from far off, and from close by. */
  gems: { warm: HTMLCanvasElement; pale: HTMLCanvasElement }[]
  flag: HTMLCanvasElement
  /** A hut on legs. */
  station: HTMLCanvasElement
  star: HTMLCanvasElement
  speck: HTMLCanvasElement
  halo: HTMLCanvasElement
  asking: HTMLCanvasElement
  skelly: Record<Facing, HTMLCanvasElement[]>
  /** What he crosses the water in: with nobody in it, only its side in front of him, and with him, stroke by stroke. */
  boat: Record<Facing, { empty: HTMLCanvasElement; side: HTMLCanvasElement; rowed: HTMLCanvasElement[] }>
} | null = null

export function getMarks() {
  if (marksCache) return marksCache
  const q = fromRows(['.yyyy.', 'yy..yy', '....yy', '...yy.', '..yy..', '......', '..yy..'], { y: RAMPS.gold[4] })
  const f = sprite(8, 9)
  stamp(f, q, 1, 1)
  outline(f, RAMPS.black[1])

  const buildFacing = (facing: Facing) =>
    Array.from({ length: WALK_FRAMES }, (_, frame) => toCanvas(skelly(facing, frame)))
  const launched = (facing: Facing) => ({ empty: toCanvas(boat(facing)), side: toCanvas(boatside(facing)), rowed: Array.from({ length: STROKES }, (_, stroke) => toCanvas(afloat(facing, stroke))) })

  marksCache = {
    free: mark(HOUSE, { r: RAMPS.clay[4], w: RAMPS.cream[5], d: RAMPS.wood[1] }, '4a2a10'),
    gems: [GEM, LARGE_GEM].map(rows => ({ warm: mark(rows, { y: RAMPS.gold[3], Y: RAMPS.gold[5] }, '4a2a10'), pale: mark(rows, { y: PALE.edge, Y: PALE.core }, '170d2e') })),
    flag: mark(['wrrr.', 'wrrrr', 'wrrr.', 'w....', 'w....'], { r: RAMPS.red[3], w: RAMPS.cream[5] }, '2a1020'),
    station: mark(['....m', 'rrrrm', 'rwrwr', 'rrrrr', 'l...l'], { r: RAMPS.red[3], w: ACCENTS.windowHot, m: RAMPS.silver[4], l: RAMPS.black[3] }, '2a1020'),
    star: mark(STAR, { y: color('ffffff'), Y: color('fff1b8') }, '4a2208'),
    speck: mark(SPECK, { y: color('ffffff'), Y: color('fff1b8') }, '4a2208'),
    halo: halo(),
    asking: toCanvas(twice(f)),
    skelly: {
      down: buildFacing('down'),
      up: buildFacing('up'),
      side: buildFacing('side'),
    },
    boat: { down: launched('down'), up: launched('up'), side: launched('side') },
  }
  return marksCache
}

/** Loads `/world/land.png` via `<img>` (allowed by Tauri `img-src`, no `fetch` or
 * `DecompressionStream`) and decodes it into a `Globe` plus 3-byte RGB buffer for workers. */
/** The bytes that a picture holds in its red, green and blue. */
export async function bytesInPicture(url: string): Promise<Uint8Array> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image()
    el.onload = () => resolve(el)
    el.onerror = () => reject(new Error(`Could not load ${url}.`))
    el.src = url
  })
  const canvas = document.createElement('canvas')
  canvas.width = img.naturalWidth
  canvas.height = img.naturalHeight
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error(`2D canvas unavailable for decoding ${url}.`)
  ctx.drawImage(img, 0, 0)
  const rgba = ctx.getImageData(0, 0, canvas.width, canvas.height).data
  const bytes = new Uint8Array(rgba.length / 4 * 3)
  for (let from = 0, to = 0; from < rgba.length; from += 4) {
    bytes[to++] = rgba[from]
    bytes[to++] = rgba[from + 1]
    bytes[to++] = rgba[from + 2]
  }
  letGo(canvas)
  return bytes
}
