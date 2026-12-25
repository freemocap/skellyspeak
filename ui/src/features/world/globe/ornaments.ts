import { LAND_KINDS, cellFor, type Atlas, type LandKind } from '../../../domain/world/atlas'
import { RANGES } from '../../../domain/world/coastline'
import { sequence } from '../../../domain/world/noise'
import { ACCENTS, RAMPS, mix, type Color, type RampName } from '../art/palette'
import { fromRows, outline, put, rect, sprite, stamp, type Sprite } from '../art/pixels'
import type { PlanetView } from './planet'

/** The toy-sized things that stand on the globe: peaks, woods, boats, and the
 * villages themselves. They keep their size as the planet turns. */

const KEY: Record<string, Color> = {
  k: RAMPS.black[1], w: ACCENTS.white, W: RAMPS.snow[2], s: RAMPS.stone[3], S: RAMPS.stone[2], d: RAMPS.stone[1],
  g: RAMPS.oak[4], G: RAMPS.oak[3], h: RAMPS.oak[2], p: RAMPS.pine[4], P: RAMPS.pine[3], q: RAMPS.pine[2],
  b: RAMPS.wood[3], B: RAMPS.wood[2], l: RAMPS.palm[4], L: RAMPS.palm[3], c: RAMPS.leaf[3], C: RAMPS.leaf[2],
  t: RAMPS.bramble[4], T: RAMPS.bramble[3], u: RAMPS.bramble[2],
  y: RAMPS.sand[4], Y: RAMPS.sand[2], r: RAMPS.red[3], R: RAMPS.red[2], i: RAMPS.water[5], I: RAMPS.water[4], n: RAMPS.indigo[3], N: RAMPS.indigo[2],
}

const DRAWINGS = {
  peak: ['.....w.....', '....wwW....', '...wwsSW...', '...ssSSd...', '..sssSSdd..', '.ssssSSddd.', 'ssssSSSdddd'],
  crag: ['....s....', '...ssS...', '...sSSd..', '..ssSSd..', '.sssSSdd.', 'sssSSSddd'],
  pine: ['..p..', '.pPq.', '..P..', '.pPq.', 'pPPqq', '..b..'],
  tree: ['.ggG.', 'ggGGh', 'gGGhh', '.Ghh.', '..b..', '..b..'],
  palm: ['.ll.lL.', 'l.lLL.L', '.lLbL..', '...b...', '..b....', '..b....'],
  bramble: ['..tTT....', '.t...T...', 't..tT.T..', 't.t..TuT.', 'Tt.T..T.u', 'T..uT.Tu.', 'uT..uT..u'],
  cactus: ['..c..', 'c.cC.', 'c.cC.C', 'cccCCC', '..cC..', '..cC..'],
  berg: ['...w...', '..wwi..', '.wwwiI.', 'wwwiiII'],
  boat: ['...wr...', '..wwrr..', '.wwwrrr.', 'bbbbbbbb', '.BBBBBB.'],
  whale: ['..i.i....', '...i.....', '.nnnnn..n', 'nnnnnnnnn', 'nNwwNNNN.'],
} as const

export type OrnamentKind = keyof typeof DRAWINGS
const GROWS: Partial<Record<LandKind, readonly OrnamentKind[]>> = {
  taiga: ['pine'], temperate: ['tree', 'tree', 'pine'], jungle: ['palm', 'tree'], savanna: ['tree'], desert: ['cactus'],
}

/** What stands on the land and grows, so that the brambles can have it. */
export const GROWING: ReadonlySet<OrnamentKind> = new Set(Object.values(GROWS).flat())

export interface Ornament { lat: number; lon: number; kind: OrnamentKind }

export function placeOrnaments(atlas: Atlas, keepClear: readonly { lat: number; lon: number }[]): Ornament[] {
  const random = sequence(20261223)
  const placed: Ornament[] = []
  const roomy = (lat: number, lon: number, gap: number, clear: number) => {
    const squeeze = Math.max(0.3, Math.cos((lat * Math.PI) / 180))
    const apart = (other: { lat: number; lon: number }) => Math.hypot((((other.lon - lon + 540) % 360) - 180) * squeeze, other.lat - lat)
    return placed.every(other => apart(other) > gap) && keepClear.every(other => apart(other) > clear)
  }
  for (const range of RANGES) {
    if (range.height < 0.5) continue
    for (let index = 0; index + 1 < range.spine.length; index += 1) {
      const [x1, y1] = range.spine[index]
      const [x2, y2] = range.spine[index + 1]
      const steps = Math.max(1, Math.round(Math.hypot(x2 - x1, y2 - y1) / 6))
      for (let step = 0; step < steps; step += 1) {
        const lon = x1 + ((x2 - x1) * (step + 0.5)) / steps
        const lat = y1 + ((y2 - y1) * (step + 0.5)) / steps
        if (roomy(lat, lon, 5, 3.6)) placed.push({ lat, lon, kind: range.height > 0.75 ? 'peak' : 'crag' })
      }
    }
  }
  for (let attempt = 0; attempt < 2600 && placed.length < 240; attempt += 1) {
    const lat = Math.asin(random() * 1.9 - 0.95) * (180 / Math.PI)
    const lon = random() * 360 - 180
    const cell = cellFor(atlas, lat, lon)
    const ground = atlas.ground[cell]
    if (ground === 0) {
      if (atlas.offshore[cell] < 9) continue
      const kind = Math.abs(lat) > 58 ? 'berg' : random() > 0.45 ? 'boat' : 'whale'
      if (roomy(lat, lon, 25, 9)) placed.push({ lat, lon, kind })
      continue
    }
    const kinds = GROWS[LAND_KINDS[ground - 1]]
    if (kinds && roomy(lat, lon, 6.4, 4.4)) placed.push({ lat, lon, kind: kinds[Math.floor(random() * kinds.length)] })
  }
  return placed
}

let drawn: Record<OrnamentKind, readonly Sprite[]> | null = null

/** Every ornament by day, at dusk and at night. */
export function ornamentArt(): Record<OrnamentKind, readonly Sprite[]> {
  if (drawn) return drawn
  const night = RAMPS.indigo[0]
  const shaded = (source: Sprite, amount: number): Sprite => ({ ...source, data: Uint32Array.from(source.data, tone => tone ? mix(tone, night, amount) : 0) })
  drawn = Object.fromEntries((Object.keys(DRAWINGS) as OrnamentKind[]).map(kind => {
    const picture = fromRows(DRAWINGS[kind], KEY)
    const framed = sprite(picture.width + 2, picture.height + 2)
    stamp(framed, picture, 1, 1)
    outline(framed, RAMPS.black[1], RAMPS.shingle[1])
    return [kind, [framed, shaded(framed, 0.3), shaded(framed, 0.62)]]
  })) as unknown as Record<OrnamentKind, readonly Sprite[]>
  return drawn
}

/** A village seen from orbit: a cottage in its own colours, larger as it grows. */
export function hamlet(wall: RampName, roof: RampName, level: number, lit: boolean): Sprite {
  const art = sprite(21, 17)
  const house = (x: number, y: number, width: number, tall: number) => {
    rect(art, x, y, width, tall, RAMPS[wall][4]); rect(art, x + width - 2, y, 2, tall, RAMPS[wall][2])
    for (let row = 0; row < 4; row += 1) rect(art, x - 1 + row, y - 1 - row, width + 2 - row * 2, 1, RAMPS[roof][row === 0 ? 2 : row === 3 ? 5 : 4])
    rect(art, x + Math.floor(width / 2) - 1, y + tall - 3, 2, 3, RAMPS.wood[1])
    put(art, x + 1, y + 1, lit ? ACCENTS.windowGlow : ACCENTS.glassDay)
    put(art, x + width - 2, y + 1, lit ? ACCENTS.windowHot : ACCENTS.glassDark)
  }
  if (level > 2) house(13, 7, 5, 6)
  if (level > 1) house(2, 8, 5, 5)
  house(7, 9, 7, 6)
  outline(art, RAMPS.black[0], RAMPS.shingle[0])
  return art
}

export const FLAG_FRAMES = 4

/** A little flag for places nobody has settled yet, caught by the wind. */
export function flag(cloth: RampName, frame: number): Sprite {
  const art = sprite(13, 16)
  rect(art, 3, 2, 1, 12, RAMPS.cream[5]); put(art, 3, 2, RAMPS.gold[4])
  for (let column = 0; column < 7; column += 1) {
    const wave = Math.round(Math.sin(column * 0.95 - (frame / FLAG_FRAMES) * Math.PI * 2) * Math.min(1, column * 0.3))
    const lit = Math.cos(column * 0.95 - (frame / FLAG_FRAMES) * Math.PI * 2) > 0
    rect(art, 4 + column, 3 + wave, 1, 5, RAMPS[cloth][lit ? 4 : 3]); put(art, 4 + column, 7 + wave, RAMPS[cloth][2])
  }
  rect(art, 2, 14, 3, 1, RAMPS.cream[2])
  outline(art, RAMPS.black[0], RAMPS.black[1])
  return art
}

/** Where a place on the planet falls on screen; `depth` is 1 at the centre, 0 at the edge. */
export function project(lat: number, lon: number, view: PlanetView): { x: number; y: number; depth: number } {
  const rad = Math.PI / 180
  const turn = (lon - view.lon) * rad
  const level = Math.cos(lat * rad)
  const up = Math.sin(lat * rad)
  const out = level * Math.cos(turn)
  const tiltSin = Math.sin(view.lat * rad)
  const tiltCos = Math.cos(view.lat * rad)
  return {
    x: view.cx + view.radius * level * Math.sin(turn),
    y: view.cy - view.radius * (up * tiltCos - out * tiltSin),
    depth: up * tiltSin + out * tiltCos,
  }
}
