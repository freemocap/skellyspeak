import { sequence } from '../../../domain/world/noise'
import type { RegionLook, WorldPaint } from '../../../generated/contracts'
import { famous, shapeOf, type Famous } from './famous'
import { ACCENTS, CLEAR, RAMPS, type Color, type Ramp } from './palette'
import { at, disc, outline, put, rect, sprite, stamp, type Sprite } from './pixels'

/** What a place looks like on the map, drawn in the way that people build there: the roofs, the colors and
 * the one building that everybody knows from afar. How many people live there says how much of it there is,
 * so that a village, a town and a city of ten million are never mistaken for each other. */

/** From a few cottages, over towns, to cities of one, two, five and ten million people. */
export type CitySize = 0 | 1 | 2 | 3 | 4 | 5

/** The building that stands out in the skyline of a part of the world. */
export type Monument = 'belltower' | 'spire' | 'minaret' | 'domes' | 'onions' | 'pagoda' | 'stupa' | 'gate' | 'steps' | 'meru' | 'mill' | 'lighthouse' | 'watertower' | 'silo' | 'spikes' | 'tent'

export interface CityLook { build: Pick<RegionLook, 'paints' | 'roof' | 'roof_paint' | 'trees' | 'arched' | 'frame'>; monument: Monument; /** What really stands there, if the whole world knows it. */ famous?: Famous }

/** What people build where nobody has said how they do. */
export const PLAIN: CityLook = { build: { paints: ['cream', 'ochre', 'white'], roof: 'gable', roof_paint: 'clay', trees: ['oak'], arched: false, frame: 'wood' }, monument: 'belltower' }

const ink = RAMPS.black[1]
const paint = (name: WorldPaint): Ramp => RAMPS[name]
const LIT = [ACCENTS.windowGlow, ACCENTS.windowHot]

export interface Kit { art: Sprite; random: () => number; look: CityLook }
const one = <X>({ random }: Kit, list: readonly X[]): X => list[Math.floor(random() * list.length)]

function windows({ art, random }: Kit, x: number, top: number, wide: number, high: number, gap = 3): void {
  const across = Math.max(1, Math.floor((wide - 1) / gap))
  const left = x + Math.floor((wide - (across - 1) * gap) / 2)
  for (let y = top + 2; y < top + high - 1; y += gap) for (let n = 0; n < across; n += 1) put(art, left + n * gap, y, random() < 0.66 ? LIT[Math.floor(random() * 2)] : RAMPS.black[2])
}

/** A roof whose eaves lie on row `y`, over a wall that is `wide` and begins at `x`. */
function roof(kit: Kit, x: number, y: number, wide: number, tones: Ramp): void {
  const { art, look: { build } } = kit
  const row = (up: number, inset: number, tone: Color) => { const w = wide + 2 - inset * 2; if (w > 0) { rect(art, x - 1 + inset, y - up, w, 1, tone); put(art, x + inset - 2, y - up, ink); put(art, x + inset - 1 + w, y - up, ink) } }
  switch (build.roof) {
    case 'flat': rect(art, x - 1, y - 1, wide + 2, 1, tones[4]); rect(art, x - 1, y, wide + 2, 1, tones[2]); if (kit.random() < 0.4) { rect(art, x + 1, y - 3, 2, 2, tones[3]); put(art, x + 1, y - 3, tones[5]) } break
    case 'dome': {
      const r = wide / 2
      for (let up = 0; up <= r; up += 1) { const half = Math.sqrt(Math.max(0, r * r - up * up)); rect(art, Math.round(x + r - half), y - up, Math.round(half * 2), 1, tones[3]); if (half > 1) { rect(art, Math.round(x + r - half), y - up, Math.max(1, Math.round(half * 0.8)), 1, tones[4]); put(art, Math.round(x + r - half), y - up, tones[5]) } }
      put(art, Math.round(x + r - 0.5), y - Math.ceil(r) - 1, RAMPS.gold[4])
      break
    }
    case 'eaves': {
      row(0, -1, tones[2]); row(1, 0, tones[3]); row(2, 1, tones[4]); if (wide > 6) row(3, 2, tones[5])
      put(art, x - 3, y - 1, tones[4]); put(art, x + wide + 2, y - 1, tones[3])
      break
    }
    case 'thatch': row(0, 0, tones[2]); row(1, 0, tones[3]); row(2, 0, tones[4]); row(3, 1, tones[4]); if (wide > 6) row(4, 2, tones[5]); break
    case 'steep': for (let up = 0; up < wide + 1; up += 1) row(up, Math.floor(up / 2) + (up ? 0 : 0), tones[up === 0 ? 2 : up % 3 === 2 ? 3 : up > wide - 2 ? 5 : 4]); break
    case 'chalet': row(0, -1, tones[2]); for (let up = 1; up <= Math.ceil(wide / 2); up += 1) row(up, up - 1, tones[up > wide / 2 - 1 ? 5 : 4]); break
    default: for (let up = 0; up <= Math.ceil(wide / 2); up += 1) row(up, up, tones[up === 0 ? 2 : up > wide / 2 - 1 ? 5 : 4])
  }
}

function house(kit: Kit, x: number, foot: number, wide: number, high: number, near: boolean): void {
  const { art, look: { build } } = kit
  const wall = paint(one(kit, build.paints))
  const top = foot - high
  rect(art, x - 1, top, wide + 2, high, ink)
  rect(art, x, top, wide, high, wall[near ? 4 : 3])
  rect(art, x, top, 1, high, wall[near ? 5 : 4]); rect(art, x + wide - 2, top, 2, high, wall[near ? 2 : 1])
  if (near) {
    windows(kit, x, top - (wide > 7 ? 0 : 1), wide, high - 3)
    const door = x + (wide >> 1) - 1
    rect(art, door, foot - 4, 2, 4, paint(build.frame)[1]); if (build.arched) put(art, door, foot - 4, wall[2])
  } else windows(kit, x, top, wide, high)
  roof(kit, x, top - 1, wide, paint(build.roof_paint))
}

/** A tower of glass and concrete, as they stand in the middle of any very large city. */
function tower(kit: Kit, x: number, foot: number, wide: number, high: number): void {
  const { art, random } = kit
  const wall = RAMPS[one(kit, ['slate', 'sky', 'charcoal', 'silver', 'cobalt'] as const)]
  const top = foot - high
  rect(art, x - 1, top - 1, wide + 2, high + 1, ink)
  rect(art, x, top, wide, high, wall[3]); rect(art, x, top, 1, high, wall[4]); rect(art, x + wide - 2, top, 2, high, wall[2]); rect(art, x, top, wide, 1, wall[5])
  windows(kit, x, top, wide, high, 2)
  const crown = random()
  if (crown < 0.34) { rect(art, x + 2, top - 3, wide - 4, 2, wall[3]); rect(art, x + (wide >> 1), top - 8, 1, 5, RAMPS.stone[3]); put(art, x + (wide >> 1), top - 9, RAMPS.red[4]) } else if (crown < 0.6) for (let up = 0; up < wide >> 1; up += 1) { rect(art, x + up, top - 1 - up, wide - up * 2, 1, wall[4]); put(art, x + up - 1, top - 1 - up, ink); put(art, x + wide - up, top - 1 - up, ink) }
}

/** The building everybody knows, `high` pixels tall, with its middle at `x`. */
export function monument(kit: Kit, kind: Monument, x: number, foot: number, high: number): void {
  const { art, look: { build } } = kit
  const [light, tile] = [paint(build.paints[0]), paint(build.roof_paint)]
  const block = (from: number, up: number, wide: number, tall: number, tones: Ramp) => { rect(art, from - 1, foot - up - tall, wide + 2, tall, ink); rect(art, from, foot - up - tall, wide, tall, tones[4]); rect(art, from + wide - Math.max(1, wide >> 2), foot - up - tall, Math.max(1, wide >> 2), tall, tones[2]); put(art, from, foot - up - tall, tones[5]) }
  const row = (from: number, y: number, wide: number, tone: Color) => { if (wide > 0) { put(art, from - 1, y, ink); put(art, from + wide, y, ink); rect(art, from, y, wide, 1, tone) } }
  const ball = (cx: number, y: number, r: number, tones: Ramp) => { disc(art, cx, y, r + 1, r + 1, ink); disc(art, cx, y, r, r, tones[3]); disc(art, cx - r * 0.25, y - r * 0.25, r * 0.6, r * 0.6, tones[4]); put(art, Math.round(cx - r * 0.45), Math.round(y - r * 0.45), tones[5]) }
  /** A dome that stands on row `y`, a little pointed at its top. */
  const cap = (cx: number, y: number, r: number, tones: Ramp) => {
    const top = Math.round(r * 1.08)
    for (let up = 0; up <= top; up += 1) {
      const half = r * Math.sqrt(Math.max(0, 1 - (up / (top + 0.6)) ** 2.3))
      const [from, wide] = [Math.round(cx - half), Math.max(1, Math.round(half * 2))]
      row(from, y - up, wide, tones[3])
      if (wide > 3) { rect(art, from + 1, y - up, Math.round(wide * 0.36), 1, tones[4]); rect(art, from + wide - Math.max(1, wide >> 3), y - up, Math.max(1, wide >> 3), 1, tones[2]) }
      if (up > r * 0.3 && up < r * 0.8) put(art, from + 1, y - up, tones[5])
    }
    rect(art, Math.round(cx), y - top - 3, 1, 3, RAMPS.gold[4]); put(art, Math.round(cx), y - top - 4, RAMPS.gold[5])
  }
  const w = Math.max(3, Math.round(high * 0.19))
  switch (kind) {
    case 'belltower': case 'spire': {
      const body = Math.round(high * (kind === 'spire' ? 0.5 : 0.76))
      block(x - w, 0, w * 2, Math.round(high * 0.3), light)
      block(x - (w >> 1), 0, w, body, light)
      rect(art, x - 1, foot - body + 2, 2, 3, ACCENTS.windowGlow)
      for (let up = 0; up < high - body; up += 1) { const wide = Math.max(1, Math.round((w + 2) * (1 - up / (high - body)))); row(x - (wide >> 1), foot - body - 1 - up, wide, tile[up % 4 === 3 ? 3 : 4]) }
      break
    }
    case 'minaret': {
      const r = high * 0.27
      block(Math.round(x - r), 0, Math.round(r * 2), Math.round(high * 0.3), light)
      cap(x, Math.round(foot - high * 0.3) - 1, r, tile)
      for (const side of [-1, 1]) {
        const from = Math.round(x + side * (r + 2)) - 1
        const tall = Math.round(high * (side < 0 ? 0.95 : 0.78))
        block(from, 0, 2, tall - 3, light); row(from - 1, foot - Math.round(tall * 0.7), 4, light[5]); row(from, foot - tall + 2, 2, tile[4]); put(art, from, foot - tall + 1, tile[5]); put(art, from, foot - tall, RAMPS.gold[4])
      }
      break
    }
    case 'domes': {
      const r = high * 0.24
      block(Math.round(x - r * 1.9), 0, Math.round(r * 3.8), Math.round(high * 0.4), light)
      for (const side of [-1, 1]) cap(x + side * r * 1.35, Math.round(foot - high * 0.4) - 1, r * 0.5, tile)
      block(Math.round(x - r * 0.9), Math.round(high * 0.38), Math.round(r * 1.8), Math.round(high * 0.16), light)
      cap(x, Math.round(foot - high * 0.54) - 1, r, tile)
      break
    }
    case 'onions': {
      const hues = [RAMPS.gold, RAMPS.cobalt, RAMPS.leaf]
      block(x - w * 2, 0, w * 4, Math.round(high * 0.4), light)
      for (const [nth, off] of [-1.4, 1.4, 0].entries()) {
        const tall = Math.round(high * (off ? 0.58 : 0.78)), cx = Math.round(x + off * w)
        block(cx - 1, 0, 3, tall - 2, light)
        const r = Math.max(2.2, high * (off ? 0.075 : 0.1))
        ball(cx + 0.5, foot - tall, r, hues[(nth + 2) % 3])
        for (let up = 0; up < 3; up += 1) row(cx - 1 + (up ? 1 : 0), Math.round(foot - tall - r) - up, up ? 1 : 3, hues[(nth + 2) % 3][up ? 4 : 3]); put(art, cx, Math.round(foot - tall - r) - 3, RAMPS.gold[5])
      }
      break
    }
    case 'pagoda': case 'meru': {
      const floors = Math.max(3, Math.round(high / (kind === 'meru' ? 6 : 8)))
      const step = high / (floors + 0.6)
      for (let floor = 0; floor < floors; floor += 1) {
        const wide = Math.max(3, Math.round((high * (kind === 'meru' ? 0.42 : 0.44)) * (1 - floor / (floors + 0.8))))
        const y = Math.round(foot - floor * step)
        if (kind === 'pagoda' || floor === 0) { rect(art, x - (wide >> 1) - 1, Math.round(y - step), wide + 2, Math.ceil(step), ink); rect(art, x - (wide >> 1), Math.round(y - step), wide, Math.ceil(step), RAMPS.red[2]); for (let n = x - (wide >> 1) + 1; n < x + (wide >> 1); n += 2) put(art, n, Math.round(y - step / 2), ACCENTS.windowGlow) }
        const eave = Math.round(y - step)
        row(x - (wide >> 1) - 2, eave, wide + 4, tile[2]); row(x - (wide >> 1) - 1, eave - 1, wide + 2, tile[4]); put(art, x - (wide >> 1) - 3, eave - 1, tile[4]); put(art, x + (wide >> 1) + 3, eave - 1, tile[3])
      }
      rect(art, x, foot - high - 1, 1, Math.round(step) - 1, RAMPS.gold[4])
      break
    }
    case 'stupa': {
      for (let step = 0; step < 3; step += 1) row(Math.round(x - high * (0.36 - step * 0.06)), foot - 1 - step * 2, Math.round(high * (0.72 - step * 0.12)), RAMPS.gold[2]), row(Math.round(x - high * (0.36 - step * 0.06)), foot - 2 - step * 2, Math.round(high * (0.72 - step * 0.12)), RAMPS.gold[4])
      for (let up = 6; up < high; up += 1) { const t = (up - 6) / (high - 6); const wide = Math.max(1, Math.round(high * 0.46 * (t < 0.34 ? 1 - t * 1.1 : 0.63 * (1 - t) ** 1.5))); row(x - (wide >> 1), foot - up, wide, RAMPS.gold[up % 5 === 0 ? 2 : 4]); if (wide > 2) put(art, x - (wide >> 1), foot - up, RAMPS.gold[5]) }
      break
    }
    case 'gate': {
      // A gate tower with more and more little gods on it the higher it goes.
      for (let up = 0; up < high; up += 1) { const wide = Math.max(3, Math.round(high * 0.62 * (1 - up / high * 0.66))); const band = Math.floor(up / 4); row(x - (wide >> 1), foot - 1 - up, wide, up % 4 === 3 ? light[2] : light[4]); if (up % 4 === 1) for (let n = x - (wide >> 1) + 1; n < x + (wide >> 1); n += 2) put(art, n, foot - 1 - up, [RAMPS.pink[3], RAMPS.teal[4], RAMPS.gold[4], RAMPS.cobalt[4]][(n + band) & 3]) }
      rect(art, x - 1, foot - 5, 2, 5, ink); row(x - 3, foot - high - 1, 6, RAMPS.gold[4]); put(art, x - 2, foot - high - 2, RAMPS.gold[5]); put(art, x + 1, foot - high - 2, RAMPS.gold[5])
      break
    }
    case 'steps': for (let up = 0; up < high; up += 1) { const wide = Math.max(4, Math.round(high * 1.15 * (1 - Math.floor(up / 4) * 4 / high))); row(x - (wide >> 1), foot - 1 - up, wide, up % 4 === 3 ? RAMPS.limestone[5] : RAMPS.limestone[3]); rect(art, x - 1, foot - 1 - up, 3, 1, RAMPS.limestone[up % 2 ? 4 : 5]) } break
    case 'mill': {
      for (let up = 0; up < high * 0.62; up += 1) { const wide = Math.round(w * 2 * (1 - up / high * 0.6)); row(x - (wide >> 1), foot - 1 - up, wide, light[up % 5 ? 4 : 3]) }
      const hub = Math.round(foot - high * 0.64)
      row(x - w + 1, hub, w * 2 - 2, tile[3]); row(x - w + 2, hub - 1, w * 2 - 4, tile[4])
      for (const [dx, dy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) for (let far = 1; far < high * 0.24; far += 1) { put(art, x + dx * far, hub + dy * far, RAMPS.cream[5]); if (far > 2) put(art, x + dx * far + dx, hub + dy * far, RAMPS.cream[3]) }
      break
    }
    case 'lighthouse': for (let up = 0; up < high * 0.8; up += 1) { const wide = Math.max(3, Math.round(w * 1.4 * (1 - up / high * 0.4))); row(x - (wide >> 1), foot - 1 - up, wide, Math.floor(up / (high * 0.16)) % 2 ? RAMPS.red[3] : RAMPS.white[5]) } block(x - 1, Math.round(high * 0.8), 3, 3, RAMPS.gold); row(x - 2, Math.round(foot - high * 0.8 - 4), 5, RAMPS.red[3]); row(x - 1, Math.round(foot - high * 0.8 - 5), 3, RAMPS.red[4]); break
    case 'watertower': for (const side of [-1, 0, 1]) rect(art, x + side * (w - 1), foot - Math.round(high * 0.55), 1, Math.round(high * 0.55), RAMPS.stone[2]); ball(x + 0.5, foot - high * 0.68, high * 0.15, RAMPS.silver); row(Math.round(x - high * 0.15), Math.round(foot - high * 0.68), Math.round(high * 0.3), RAMPS.red[3]); break
    case 'silo': for (const [off, tall] of [[-w - 1, 0.74], [0, 1], [w + 1, 0.84]] as const) { const h = Math.round(high * tall); block(x + off - (w >> 1), 0, w, h - 2, RAMPS.silver); row(x + off - (w >> 1) + 1, foot - h + 1, w - 2, RAMPS.silver[4]) } break
    case 'spikes': {
      block(x - w * 2, 0, w * 4, Math.round(high * 0.42), light)
      for (const [off, tall] of [[-1.6, 0.66], [0, 1], [1.6, 0.74]] as const) { const h = Math.round(high * tall); for (let up = 0; up < h; up += 1) { const wide = Math.max(1, Math.round(w * 1.1 * (1 - (up / h) ** 1.7))); row(Math.round(x + off * w) - (wide >> 1), foot - 1 - up, wide, light[4]) } for (let up = 5; up < h - 2; up += 4) { put(art, Math.round(x + off * w) - 2, foot - up, RAMPS.wood[1]); put(art, Math.round(x + off * w) + 2, foot - up, RAMPS.wood[1]) } }
      break
    }
    case 'tent': for (const [off, size] of [[-0.62, 0.34], [0.62, 0.3], [0, 0.46]] as const) { const r = high * size, cx = Math.round(x + off * high * 0.8); block(Math.round(cx - r), 0, Math.round(r * 2), Math.round(r * 0.7), RAMPS.white); row(Math.round(cx - r), Math.round(foot - r * 0.5), Math.round(r * 2), RAMPS.red[3]); for (let up = 0; up < r * 0.7; up += 1) { const wide = Math.round(r * 2 * (1 - up / (r * 0.8))); row(cx - (wide >> 1), Math.round(foot - r * 0.7 - 1 - up), wide, RAMPS.cream[up ? 5 : 3]) } } break
  }
}

function tree(kit: Kit, x: number, foot: number, high: number): void {
  const { art, look: { build } } = kit
  const kind = one(kit, build.trees)
  if (kind === 'palm' || kind === 'banana') {
    rect(art, x, foot - high, 1, high, RAMPS.wood[3])
    for (const [dx, dy] of [[-3, 1], [-2, 0], [-1, -1], [0, -1], [1, -1], [2, 0], [3, 1], [-2, 2], [2, 2]]) put(art, x + dx, foot - high + dy, RAMPS.palm[dx < 0 ? 4 : 3])
  } else if (kind === 'pine' || kind === 'cypress' || kind === 'birch') {
    const half = kind === 'cypress' ? 1 : 2
    for (let up = 0; up < high; up += 1) { const wide = Math.max(0, Math.round(half * (1 - up / high))); rect(art, x - wide, foot - 1 - up, wide * 2 + 1, 1, RAMPS.pine[up % 3 ? 3 : 2]); put(art, x - wide, foot - 1 - up, RAMPS.pine[4]) }
  } else if (kind === 'cactus' || kind === 'agave') {
    rect(art, x, foot - high + 2, 2, high - 2, RAMPS.oak[3]); put(art, x - 1, foot - high + 5, RAMPS.oak[4]); put(art, x + 2, foot - high + 4, RAMPS.oak[2])
  } else {
    const tones = kind === 'blossom' ? RAMPS.blossom : kind === 'maple' ? RAMPS.autumn : kind === 'olive' ? RAMPS.olive : kind === 'bamboo' ? RAMPS.bamboo : RAMPS.oak
    rect(art, x, foot - 3, 1, 3, RAMPS.wood[2]); disc(art, x, foot - high * 0.62, 3, high * 0.38, tones[3]); disc(art, x - 1, foot - high * 0.7, 1.6, high * 0.22, tones[4])
  }
}

interface Plan { wide: number; tall: number; unit: number; front: number; back: number; towers: number; monument: number }
const PLANS: readonly Plan[] = [
  { wide: 21, tall: 20, unit: 9, front: 2, back: 0, towers: 0, monument: 0 },
  { wide: 50, tall: 36, unit: 9, front: 4, back: 2, towers: 0, monument: 22 },
  { wide: 74, tall: 50, unit: 9, front: 6, back: 5, towers: 0, monument: 34 },
  { wide: 98, tall: 62, unit: 9, front: 8, back: 8, towers: 1, monument: 44 },
  { wide: 126, tall: 80, unit: 9, front: 10, back: 12, towers: 3, monument: 54 },
  { wide: 162, tall: 104, unit: 9, front: 13, back: 18, towers: 5, monument: 68 },
]

/** What the whole world knows of a city, as large as the city has room for. */
function known(kind: Famous, { wide, tall }: Plan): Sprite {
  const { wide: across, behind } = shapeOf(kind)
  return famous(kind, Math.floor(Math.min(tall * 0.96, wide * (behind ? 0.98 : across > 1.4 ? 0.62 : 0.52) / across)))
}

export function cityscape(seed: number, size: CitySize, look: CityLook): Sprite {
  const { wide, tall, unit, front, back, towers, monument: high } = PLANS[size]
  const art = sprite(wide + 6, tall + 6)
  const random = sequence(seed * 61 + size * 7 + 3)
  const kit: Kit = { art, random, look }
  const foot = art.height - 2
  const spread = (nth: number, count: number, width: number) => Math.round(3 + (count < 2 ? (wide - width) / 2 : nth * (wide - width) / (count - 1)))
  /** Everything is tallest near the middle. */
  const middle = (x: number) => 1 - Math.abs((x - art.width / 2) / (art.width / 2)) ** 1.6
  const building = look.famous && size ? known(look.famous, PLANS[size]) : null, behind = building !== null && shapeOf(look.famous!).behind
  const from0 = building ? Math.round((art.width - building.width) * (building.width > wide * 0.4 ? 0.5 : seed % 2 ? 0.32 : 0.68)) : 0
  /** The building everybody knows has a square around it, or nothing tall before it. */
  const inTheWay = (x: number, width: number) => building !== null && (behind ? x + width > art.width * 0.2 && x < art.width * 0.8 : x + width > from0 && x < from0 + building.width)
  if (building && behind) stamp(art, building, from0, foot + 2 - building.height)
  for (let nth = 0; nth < towers; nth += 1) {
    const width = unit + Math.round(random() * 2)
    const x = Math.round(wide * 0.14 + 3 + (nth + random() * 0.5) * (wide * 0.72 - width) / Math.max(1, towers - 0.5))
    const up = Math.round(tall * (0.42 + 0.46 * middle(x + width / 2) * (0.75 + random() * 0.25)))
    if (!inTheWay(x, width)) tower(kit, x, foot, width, up)
  }
  // Behind the first row houses are taller, and the taller the larger the city.
  for (let nth = 0; nth < back; nth += 1) { const width = unit - 2 + Math.round(random() * 3); const x = spread(nth + 0.5, back + 1, width), up = Math.round(unit * (1.35 + (0.5 + size * 0.42) * middle(x) * random())); if (!inTheWay(x, width)) house(kit, x, foot, width, up, false) }
  // The building everybody knows stands a little off the middle, where nothing hides its top.
  if (building) { if (!behind) stamp(art, building, from0, foot + 2 - building.height) } else if (high) monument(kit, look.monument, Math.round(art.width * (seed % 2 ? 0.36 : 0.64)), foot, high)
  for (let nth = 0; nth < front; nth += 1) { const width = unit - 1 + Math.round(random() * 2), x = spread(nth, front, width), up = Math.round(unit * (0.7 + random() * 0.35)); if (behind || !inTheWay(x, width)) house(kit, x, foot, width, up, true) }
  for (let nth = size ? 0 : 1; nth < 2 + size; nth += 1) { const x = nth % 2 ? 2 + Math.round(random() * 5) + (nth >> 1) * Math.round(wide / (size + 2)) : art.width - 3 - Math.round(random() * 5) - (nth >> 1) * Math.round(wide / (size + 2)); if (nth < 2 || random() < 0.5) tree(kit, x, foot, 8 + Math.round(random() * 4)) }
  // Nothing reaches down into the ground.
  for (let y = foot; y < art.height; y += 1) for (let x = 0; x < art.width; x += 1) put(art, x, y, CLEAR)
  outline(art, RAMPS.black[0], RAMPS.shingle[0])
  return art
}

/** How light it is where somebody looks through the windows at night. For tests. */
export const windowsIn = (art: Sprite): number => { let lit = 0; for (let y = 0; y < art.height; y += 1) for (let x = 0; x < art.width; x += 1) if (LIT.includes(at(art, x, y) as typeof LIT[number])) lit += 1; return lit }

