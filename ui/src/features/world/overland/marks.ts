import { GH, GW, unpackGlobe, type Globe } from '../../../domain/world/globe-grid'
import { hash2 } from '../../../domain/world/noise'
import { toCanvas } from '../art/canvas'
import { RAMPS, color } from '../art/palette'
import { WALK_FRAMES, skelly, type Facing } from '../art/people'
import { fromRows, outline, sprite, stamp, type Sprite } from '../art/pixels'
import { sightSmall, twice, type Sight } from '../art/sights'
import { snare } from '../art/snared'
import { flag, hamlet } from '../globe/ornaments'

/** Overland place sprites (free, snared, blossoming, globe markers) and `land.png` loader. */

const PAINTS = ['ochre', 'rose', 'white', 'mint', 'cobalt', 'cream'] as const
const ROOFS = ['clay', 'clay', 'teal', 'slate', 'thatch'] as const
const FLOWERS = [RAMPS.pink, RAMPS.gold, RAMPS.white]
const CLOTHS = ['red', 'gold', 'teal', 'violet', 'orange', 'cobalt'] as const

const halved = (s: Sprite): Sprite => {
  const out = sprite(Math.ceil(s.width / 2), Math.ceil(s.height / 2))
  for (let y = 0; y < out.height; y += 1) {
    for (let x = 0; x < out.width; x += 1) {
      out.data[y * out.width + x] = s.data[Math.min(s.height - 1, y * 2) * s.width + Math.min(s.width - 1, x * 2)]
    }
  }
  return out
}

export interface PlaceLooks {
  free: HTMLCanvasElement[]
  snared: HTMLCanvasElement
  dx: number
  dy: number
  w: number
  h: number
  small: HTMLCanvasElement
  smallSnared: HTMLCanvasElement
  going: () => HTMLCanvasElement[]
}

export interface LookInput {
  id: string
  lat: number
  lon: number
  icon: string | null
  isFlag: boolean
}

const made = new Map<string, PlaceLooks>()

export function looksOf(place: LookInput, order: number): PlaceLooks {
  const known = made.get(place.id)
  if (known) return known
  const n = Math.abs(Math.round(place.lat * 173 + place.lon * 311))
  const pick = <X>(k: number, list: readonly X[]) => list[Math.floor(hash2(n, k, 3) * list.length)]

  if (place.isFlag) {
    const cloth = CLOTHS[order % CLOTHS.length]
    const free = [0, 1, 2, 3].map(f => toCanvas(twice(flag(cloth, f))))
    const small = toCanvas(flag(cloth, 0))
    const looks: PlaceLooks = {
      free,
      snared: free[0],
      dx: 0,
      dy: 0,
      w: 26,
      h: 32,
      small,
      smallSnared: small,
      going: () => [],
    }
    made.set(place.id, looks)
    return looks
  }

  const little = place.icon
    ? sightSmall(place.icon as Sight)
    : hamlet(pick(1, PAINTS), pick(2, ROOFS), 1 + Math.floor(hash2(n, 3, 3) * 3), false)
  const art = twice(little)
  const caught = snare(art, (n % 97) + 3)
  let going: HTMLCanvasElement[] | null = null
  const looks: PlaceLooks = {
    free: [toCanvas(art)],
    snared: toCanvas(caught.art),
    dx: caught.dx,
    dy: caught.dy,
    w: art.width,
    h: art.height,
    small: toCanvas(little),
    smallSnared: toCanvas(halved(caught.art)),
    going: () => {
      going ??= [1, 0.8, 0.55, 0.3, 0.12].map(grown =>
        toCanvas(snare(art, (n % 97) + 3, { bloom: pick(4, FLOWERS), grown }).art),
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

const HOUSE = ['..r..', '.rrr.', 'rrrrr', '.www.', '.wdw.']

let marksCache: {
  free: HTMLCanvasElement
  sight: HTMLCanvasElement
  caught: HTMLCanvasElement
  flag: HTMLCanvasElement
  told: HTMLCanvasElement
  asking: HTMLCanvasElement
  boat: HTMLCanvasElement
  skelly: Record<Facing, HTMLCanvasElement[]>
} | null = null

export function getMarks() {
  if (marksCache) return marksCache
  const q = fromRows(['.yyyy.', 'yy..yy', '....yy', '...yy.', '..yy..', '......', '..yy..'], { y: RAMPS.gold[4] })
  const f = sprite(8, 9)
  stamp(f, q, 1, 1)
  outline(f, RAMPS.black[1])

  const buildFacing = (facing: Facing) =>
    Array.from({ length: WALK_FRAMES }, (_, frame) => toCanvas(skelly(facing, frame)))

  marksCache = {
    free: mark(HOUSE, { r: RAMPS.clay[4], w: RAMPS.cream[5], d: RAMPS.wood[1] }, '4a2a10'),
    sight: mark(['..y..', '.yYy.', 'yYYYy', '.yYy.', '..y..'], { y: RAMPS.gold[3], Y: RAMPS.gold[5] }, '4a2a10'),
    caught: mark(HOUSE, { r: RAMPS.bramble[4], w: RAMPS.bramble[5], d: RAMPS.bramble[1] }, '1a0f2e'),
    flag: mark(['wrrr.', 'wrrrr', 'wrrr.', 'w....', 'w....'], { r: RAMPS.red[3], w: RAMPS.cream[5] }, '2a1020'),
    told: mark(['.yyy.', 'yy.yy', '...yy', '..yy.', '..yy.', '.....', '..yy.'], { y: RAMPS.gold[4] }, '3a2410'),
    asking: toCanvas(twice(f)),
    boat: toCanvas(twice(sightSmall('canoe'))),
    skelly: {
      down: buildFacing('down'),
      up: buildFacing('up'),
      side: buildFacing('side'),
    },
  }
  return marksCache
}

/** Loads `/world/land.png` via `<img>` (allowed by Tauri `img-src`, no `fetch` or
 * `DecompressionStream`) and decodes it into a `Globe` plus 3-byte RGB buffer for workers. */
export async function loadGlobeImage(url = '/world/land.png'): Promise<{ globe: Globe; packed: Uint8Array }> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image()
    el.onload = () => resolve(el)
    el.onerror = () => reject(new Error(`Could not load globe image from ${url}.`))
    el.src = url
  })
  const canvas = document.createElement('canvas')
  canvas.width = GW
  canvas.height = GH
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('2D canvas unavailable for decoding globe image.')
  ctx.drawImage(img, 0, 0)
  const rgba = ctx.getImageData(0, 0, GW, GH).data
  const globe = unpackGlobe(rgba)
  const packed = new Uint8Array(GW * GH * 3)
  for (let i = 0; i < GW * GH; i += 1) {
    packed[i * 3] = rgba[i * 4]
    packed[i * 3 + 1] = rgba[i * 4 + 1]
    packed[i * 3 + 2] = rgba[i * 4 + 2]
  }
  return { globe, packed }
}
