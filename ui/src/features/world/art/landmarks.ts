import { noise2, sequence } from '../../../domain/world/noise'
import { monument, type CityLook, type Monument } from './cityscape'
import { ACCENTS, CLEAR, RAMPS, type Color, type Ramp } from './palette'
import { at, disc, line, outline, put, rect, shade, sprite, type Sprite } from './pixels'

/** What there is to see besides towns, drawn as what it is: a mountain, a waterfall, a ring of old stones. Every one is
 * drawn to a height, so that it has the same pixels as the houses around it on the map, from halfway down and from close by. */

export const LANDMARKS = [
  'abbey', 'acacia', 'arch', 'ash', 'balls', 'bus', 'canoe', 'canyon', 'castle', 'cave', 'ceiba', 'cenote', 'dunes', 'forest', 'glacier', 'island', 'lake', 'lighthouse', 'mosque', 'mountain', 'oasis', 'observatory',
  'pole', 'pools', 'pyramid', 'quetzal', 'radio', 'ruins', 'salt', 'shrine', 'spring', 'station', 'stones', 'temple', 'turtle', 'volcano', 'waterfall',
] as const
export type Landmark = (typeof LANDMARKS)[number]
export const isLandmark = (icon: string | null): icon is Landmark => (LANDMARKS as readonly (string | null)[]).includes(icon)

/** How people build around it, whether it is warm there all year, and what grows. `grounded` is for where it stands on real ground and brings none of its own. */
export interface Setting { look: CityLook; warm: boolean; land: string; grounded?: boolean }

interface Kit extends Setting { art: Sprite; foot: number; mid: number; high: number; seed: number; random: () => number; /** Which picture of it this is, from 0 on, for whatever moves. */ frame: number }

const rough = (kit: Kit, x: number, y: number, size: number, nth = 0) => noise2(x / size, y / size, kit.seed + nth) - 0.5
/** Every pixel for which `tone` gives a color. */
function fill({ art }: Kit, tone: (x: number, y: number) => Color): void {
  for (let y = 0; y < art.height; y += 1) for (let x = 0; x < art.width; x += 1) { const color = tone(x, y); if (color !== CLEAR) put(art, x, y, color) }
}
/** Something with a lit and a dark side that begins at `from` on row `y`. */
function band({ art }: Kit, from: number, y: number, wide: number, ramp: Ramp, light = 0.6): void {
  if (wide < 1) return
  rect(art, from, y, wide, 1, shade(ramp, light))
  put(art, from, y, shade(ramp, light + 0.22))
  rect(art, from + wide - Math.max(1, wide >> 2), y, Math.max(1, wide >> 2), 1, shade(ramp, light - 0.3))
}
/** The ground that something stands on. */
function ground(kit: Kit, wide: number, tall: number, ramp: Ramp): void { if (!kit.grounded) mound(kit, wide, tall, ramp) }
/** A flat mound with an uneven edge. */
function mound(kit: Kit, wide: number, tall: number, ramp: Ramp, mid = kit.mid): void {
  fill(kit, (x, y) => {
    const t = (x - mid) / wide, up = kit.foot - y
    if (Math.abs(t) >= 1 || up < 0) return CLEAR
    const top = tall * Math.sqrt(1 - t * t) + rough(kit, x, 0, 3, 5) * 1.6
    return up > top ? CLEAR : shade(ramp, up > top - 1.2 ? 0.86 : 0.55 + rough(kit, x, y, 2.4, 7) * 0.4)
  })
}
/** A pool or a lake. */
function water(kit: Kit, cx: number, cy: number, rx: number, ry: number, ramp: Ramp = RAMPS.water): void {
  fill(kit, (x, y) => {
    const d = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2
    if (d > 1) return CLEAR
    if (d > 0.8 && y < cy) return ramp[2]
    return rough(kit, x + kit.frame * 1.7, y * 3.2, 4, 11) > 0.2 ? ramp[5] : ramp[d < 0.42 ? 3 : 4]
  })
}

/** Rock with crags and a ridge that wanders down from the top. `snow` is where it begins, as a share of the height. */
function massif(kit: Kit, cx: number, high: number, steep: number, ramp: Ramp, snow: number): void {
  fill(kit, (x, y) => {
    const up = kit.foot - y
    if (up < 0) return CLEAR
    const top = high - Math.abs(x - cx) * steep + rough(kit, x, cx, 2.6, 1) * high * 0.2 * Math.min(1, Math.abs(x - cx) / 3)
    if (up > top) return CLEAR
    const lit = x < cx + rough(kit, 3, y, 4.5, 2) * high * 0.34
    if (up > high * snow + rough(kit, x, 9, 2.4, 3) * high * 0.34) return shade(RAMPS.snow, lit ? 0.95 : 0.42)
    if (up < high * 0.13 + rough(kit, x, 5, 2.6, 4) * 3) return shade(kit.warm ? RAMPS.lush : RAMPS.pine, lit ? 0.72 : 0.4)
    return shade(ramp, (lit ? 0.66 : 0.24) + rough(kit, x, y, 2.3, 6) * 0.4)
  })
}

function tree(kit: Kit, x: number, foot: number, high: number, kind: 'pine' | 'leafy' | 'palm' | 'flat'): void {
  const { art } = kit
  if (kind === 'pine') {
    for (let up = 1; up < high; up += 1) { const wide = Math.max(0, Math.round(high * 0.26 * (1 - up / high) + (up % 3 === 0 ? 0.9 : 0))); rect(art, x - wide, foot - up, wide * 2 + 1, 1, shade(RAMPS.pine, up % 3 === 0 ? 0.35 : 0.6)); put(art, x - wide, foot - up, RAMPS.pine[4]) }
    put(art, x, foot, RAMPS.wood[2])
  } else if (kind === 'palm') {
    const lean = kit.random() < 0.5 ? -1 : 1
    for (let up = 0; up < high; up += 1) put(art, x + Math.round((up / high) ** 2 * lean * high * 0.16), foot - up, RAMPS.wood[up % 3 ? 3 : 2])
    const cx = x + Math.round(lean * high * 0.16), r = Math.max(2, Math.round(high * 0.34))
    for (const [dx, dy] of [[-1, 0.5], [-0.9, -0.2], [-0.4, -0.7], [0.4, -0.7], [0.9, -0.2], [1, 0.5]]) line(art, cx, foot - high, cx + Math.round(dx * r), foot - high + Math.round(dy * r), RAMPS.palm[dx < 0 ? 4 : 3])
  } else if (kind === 'flat') {
    const top = foot - high, r = high * 0.62
    line(art, x, foot, x, top + 3, RAMPS.wood[2]); line(art, x, foot - Math.round(high * 0.4), x - Math.round(r * 0.5), top + 2, RAMPS.wood[2]); line(art, x, foot - Math.round(high * 0.4), x + Math.round(r * 0.5), top + 2, RAMPS.wood[1])
    disc(art, x, top + 1, r, Math.max(1.4, high * 0.13), RAMPS.olive[2]); disc(art, x - 1, top, r * 0.8, Math.max(1, high * 0.08), RAMPS.olive[4])
  } else {
    rect(art, x, foot - Math.round(high * 0.36), Math.max(1, Math.round(high * 0.1)), Math.round(high * 0.36) + 1, RAMPS.wood[2])
    const r = high * 0.36, cy = foot - high + r
    disc(art, x, cy, r, r, RAMPS.oak[2]); disc(art, x - r * 0.2, cy - r * 0.2, r * 0.76, r * 0.72, RAMPS.oak[3]); disc(art, x - r * 0.36, cy - r * 0.4, r * 0.4, r * 0.36, RAMPS.oak[4])
  }
}

/** Rows of cut stone, with a joint here and there. */
function wall(kit: Kit, from: number, foot: number, wide: number, tall: number, ramp: Ramp): void {
  for (let up = 0; up < tall; up += 1) { band(kit, from, foot - up, wide, ramp, up % 3 === 2 ? 0.46 : 0.62); if (up % 3 !== 2 && wide > 5) put(kit.art, from + 1 + ((up >> 1) * 5 + kit.seed) % (wide - 2), foot - up, shade(ramp, 0.4)) }
}

const DRAW: Record<Landmark, (kit: Kit) => void> = {
  mountain(kit) {
    const { mid, high, seed } = kit, side = seed % 2 ? 1 : -1, ramp = kit.land === 'desert' || kit.land === 'savanna' ? RAMPS.brick : kit.land === 'jungle' ? RAMPS.lush : RAMPS.stone
    massif(kit, mid + side * high * 0.46, high * 0.66, 1.25, ramp, kit.warm ? 2 : 0.74)
    massif(kit, mid - side * high * 0.12, high, 1.35, ramp, kit.warm && kit.land !== 'snowcap' && kit.land !== 'rock' ? 0.94 : 0.6)
  },
  volcano(kit) {
    const { art, mid, foot, high } = kit, cone = Math.round(high * 0.72), lip = Math.max(2, high * 0.13)
    fill(kit, (x, y) => {
      const up = foot - y, off = Math.abs(x - mid)
      if (up < 0 || up > cone || off > lip + (cone - up) * 0.78 + rough(kit, x, y, 3, 1) * 1.4 || (up > cone - 2 && off < lip * 0.62)) return CLEAR
      const lava = off < 1.2 + rough(kit, 1, y, 3, 2) * 1.6 && up > cone * 0.42
      if (lava) return up % 3 ? ACCENTS.ember : RAMPS.gold[4]
      return up < high * 0.1 ? shade(kit.warm ? RAMPS.lush : RAMPS.pine, x < mid ? 0.7 : 0.4) : shade(RAMPS.charcoal, (x < mid ? 0.62 : 0.24) + rough(kit, x, y, 2.4, 3) * 0.4)
    })
    rect(art, Math.round(mid - lip * 0.5), foot - cone + 1, Math.max(1, Math.round(lip)), 1, RAMPS.orange[3])
    const puff = high * 0.075
    for (const [dx, dy, r] of [[0.02 + kit.frame * 0.018, 0.8 + kit.frame * 0.014, 1], [0.1 + kit.frame * 0.022, 0.87 + kit.frame * 0.01, 1.4 - kit.frame * 0.06], [0.22 + kit.frame * 0.02, 0.93, 1.2 - kit.frame * 0.18]]) { disc(art, mid + dx * high, foot - dy * high, puff * r + 0.6, puff * r, RAMPS.grey[3]); disc(art, mid + dx * high - puff * 0.3, foot - dy * high - puff * 0.3, puff * r * 0.7, puff * r * 0.6, RAMPS.grey[5]) }
  },
  waterfall(kit) {
    const { art, mid, foot, high } = kit, half = high * 0.62, fall = Math.max(1.6, high * 0.13), top = high * 0.92
    fill(kit, (x, y) => {
      const up = foot - y, off = Math.abs(x - mid)
      if (up < high * 0.07 || off > half + rough(kit, 0, y, 3, 1) * 3 || up > top - off * 0.16 + rough(kit, x, 0, 3, 2) * 2) return CLEAR
      if (off < fall * (1 + (1 - up / top) * 0.35)) return (Math.floor(x + Math.sin(y * 0.4) * 0.6) + ((y + 40 - kit.frame * 3) >> 2)) % 3 === 0 ? RAMPS.water[4] : up > top - 2 ? RAMPS.water[3] : RAMPS.water[5]
      if (up > top - off * 0.16 - 3) return shade(kit.warm ? RAMPS.lush : RAMPS.oak, x < mid ? 0.72 : 0.5)
      return shade(RAMPS.stone, (x < mid ? 0.56 : 0.28) + rough(kit, x * 2.4, y, 3, 3) * 0.5)
    })
    water(kit, mid, foot - high * 0.045, half * 0.8, Math.max(1.6, high * 0.09))
    for (let n = 0; n < high * 0.34; n += 1) put(art, Math.round(mid + (kit.random() - 0.5) * fall * 4.6), Math.round(foot - high * 0.05 - kit.random() * high * 0.13), ACCENTS.foam)
  },
  cave(kit) {
    const { mid, foot, high } = kit, wide = high * 0.86, tall = high * 0.82, deep = high * 0.4, mouth = high * 0.5
    fill(kit, (x, y) => {
      const t = (x - mid) / wide, up = foot - y
      if (Math.abs(t) >= 1 || up < 0 || up > tall * Math.sqrt(1 - t * t) + rough(kit, x, 0, 3.4, 1) * high * 0.18) return CLEAR
      const inside = ((x - mid) / deep) ** 2 + (up / (mouth + rough(kit, x, 1, 2, 2) * high * 0.16)) ** 2
      if (inside < 0.72) return up < 2 ? RAMPS.wood[1] : (x + y * 2 + kit.seed) % 17 === 0 && up > mouth * 0.3 ? RAMPS.teal[4] : RAMPS.black[inside < 0.4 ? 0 : 1]
      if (inside < 1) return RAMPS.stone[1]
      return up > tall * Math.sqrt(1 - t * t) - 2.2 ? shade(kit.warm ? RAMPS.lush : RAMPS.oak, t < 0 ? 0.76 : 0.5) : shade(RAMPS.stone, (t < 0 ? 0.64 : 0.34) + rough(kit, x, y, 2.6, 4) * 0.5)
    })
  },
  spring(kit) {
    const { art, mid, foot, high } = kit
    mound(kit, high * 0.92, high * 0.34, RAMPS.limestone)
    water(kit, mid, foot - high * 0.2, high * 0.66, Math.max(1.8, high * 0.13), RAMPS.teal)
    for (const [nth, dx] of [-0.34, 0.02, 0.36].entries()) for (let up = 0; up < high * (0.52 + nth % 2 * 0.14); up += 1) { const x = Math.round(mid + dx * high + Math.sin(up * 0.42 + nth * 2 - kit.frame * Math.PI / 2) * high * 0.06); if ((up + nth) % 5 < 4) { put(art, x, Math.round(foot - high * 0.27 - up), RAMPS.white[up % 3 ? 4 : 5]); if (high > 24 && up % 4 < 2) put(art, x + 1, Math.round(foot - high * 0.27 - up), RAMPS.white[3]) } }
  },
  canyon(kit) {
    const { mid, foot, high } = kit
    fill(kit, (x, y) => {
      const up = foot - y, side = x < mid ? -1 : 1, off = Math.abs(x - mid), tall = high * (side < 0 ? 0.96 : 0.84)
      const step = Math.floor(up / Math.max(3, high * 0.17)), gap = high * 0.1 + step * high * 0.075 + rough(kit, side, y, 2, 1) * 2.4
      if (up < 0 || up > tall + rough(kit, x, 2, 4, 2) * 2 || off > high * 0.86 - step * 0.8 || off < gap) return up >= 0 && up < Math.max(2, high * 0.07) && off < gap ? RAMPS.water[(x + y) % 3 ? 3 : 4] : CLEAR
      const layer = [RAMPS.clay, RAMPS.brick, RAMPS.ochre, RAMPS.clay, RAMPS.rose][(step + kit.seed) % 5]
      return shade(layer, (off < gap + 2 ? 0.3 : side < 0 ? 0.5 : 0.66) + (up % Math.max(3, Math.round(high * 0.17)) === 0 ? -0.2 : 0) + rough(kit, x, y * 2, 3, 3) * 0.3)
    })
  },
  arch(kit) {
    const { mid, foot, high } = kit, ramp = kit.land === 'taiga' || kit.land === 'temperate' || kit.land === 'tundra' ? RAMPS.stone : RAMPS.clay
    ground(kit, high * 0.92, high * 0.14, kit.land === 'desert' ? RAMPS.sand : ramp === RAMPS.stone ? RAMPS.alpine : RAMPS.dry)
    fill(kit, (x, y) => {
      const up = foot - y - high * 0.06, t = (x - mid) / (high * 0.66)
      if (up < 0 || Math.abs(t) > 1) return CLEAR
      const outer = high * 0.88 * Math.sqrt(1 - t * t * 0.86) + rough(kit, x, 0, 3.4, 1) * high * 0.16, inner = high * 0.56 * Math.sqrt(Math.max(0, 1 - ((x - mid - high * 0.06) / (high * 0.36)) ** 2)) + rough(kit, x, 3, 2.4, 2) * 2
      return up > outer || (up < inner && Math.abs(x - mid - high * 0.06) < high * 0.36) ? CLEAR : shade(ramp, (t < -0.2 ? 0.72 : t > 0.45 ? 0.3 : 0.52) + (Math.floor(up / 3) % 3 === 0 ? -0.14 : 0) + rough(kit, x, y, 2.6, 3) * 0.3)
    })
  },
  oasis(kit) {
    const { mid, foot, high } = kit
    mound(kit, high * 0.95, high * 0.24, RAMPS.sand)
    water(kit, mid, foot - high * 0.09, high * 0.52, Math.max(1.6, high * 0.085))
    for (const [dx, tall] of [[-0.56, 0.7], [-0.2, 0.92], [0.34, 0.8], [0.62, 0.56]]) tree(kit, Math.round(mid + dx * high), Math.round(foot - high * 0.16), Math.round(high * tall * 0.82), 'palm')
  },
  lighthouse(kit) {
    const { art, mid, foot, high } = kit, base = Math.round(high * 0.14), tall = Math.round(high * 0.7)
    water(kit, mid, foot - 1, high * 0.72, Math.max(1.5, high * 0.07)); mound(kit, high * 0.42, base + 1, RAMPS.stone)
    for (let up = 0; up < tall; up += 1) { const wide = Math.max(3, Math.round(high * 0.24 * (1 - up / tall * 0.36))); band(kit, mid - (wide >> 1), foot - base - up, wide, Math.floor(up / (tall / 5)) % 2 ? RAMPS.red : RAMPS.white, Math.floor(up / (tall / 5)) % 2 ? 0.5 : 0.8) }
    const top = foot - base - tall, r = Math.max(2, Math.round(high * 0.085))
    rect(art, mid - r - 1, top, r * 2 + 2, 1, RAMPS.black[2]); rect(art, mid - r, top - Math.round(high * 0.08), r * 2, Math.round(high * 0.08), RAMPS.gold[5]); for (let up = 0; up <= r; up += 1) band(kit, mid - r + up, top - Math.round(high * 0.08) - 1 - up, (r - up) * 2, RAMPS.red, 0.6)
  },
  castle(kit) {
    const { mid, foot, high } = kit, ramp = kit.land === 'desert' || kit.warm ? RAMPS.limestone : RAMPS.stone
    const base = Math.round(high * 0.16), unit = Math.max(3, Math.round(high * 0.2))
    ground(kit, high * 0.88, base + 2, kit.land === 'desert' ? RAMPS.sand : RAMPS.alpine)
    const tower = (cx: number, wide: number, tall: number, roofed: boolean) => {
      const from = cx - (wide >> 1); wall(kit, from, foot - base, wide, tall, ramp)
      if (roofed) for (let up = 0; up < wide * 0.9; up += 1) band(kit, from - 1 + Math.round(up * 0.6), foot - base - tall - up, wide + 2 - Math.round(up * 1.2), RAMPS.cobalt, 0.55)
      else for (let n = 0; n < wide + 1; n += 2) put(kit.art, from + n, foot - base - tall, shade(ramp, 0.7))
      if (tall > 7) rect(kit.art, cx - (wide > 5 ? 1 : 0), foot - base - Math.round(tall * 0.66), 1, Math.max(1, Math.round(high * 0.06)), RAMPS.black[1])
    }
    tower(Math.round(mid - high * 0.02), Math.round(unit * 1.5), Math.round(high * 0.6), true)
    for (const side of [-1, 1]) tower(Math.round(mid + side * high * 0.5), unit, Math.round(high * (side < 0 ? 0.52 : 0.42)), !kit.warm)
    const from = Math.round(mid - high * 0.46), wide = Math.round(high * 0.92), tall = Math.round(high * 0.25)
    wall(kit, from, foot - base, wide, tall, ramp); for (let n = 0; n < wide; n += 3) rect(kit.art, from + n, foot - base - tall, 2, 1, shade(ramp, 0.75))
    disc(kit.art, mid, foot - base - tall * 0.3, Math.max(1.2, high * 0.055), tall * 0.42, RAMPS.wood[1]); rect(kit.art, Math.round(mid - high * 0.05), foot - base - Math.round(tall * 0.3), Math.max(2, Math.round(high * 0.1)), Math.round(tall * 0.3) + 1, RAMPS.wood[1])
  },
  pyramid(kit) {
    const { mid, foot, high } = kit
    ground(kit, high * 0.98, high * 0.1, RAMPS.sand)
    for (const [cx, tall] of [[mid + high * 0.48, high * 0.52], [mid - high * 0.12, high * 0.94]]) fill(kit, (x, y) => {
      const up = foot - y - 1, off = x - cx
      if (up < 0 || Math.abs(off) > (tall - up) * 0.76) return CLEAR
      return shade(up > tall * 0.86 ? RAMPS.white : RAMPS.limestone, (off < tall * 0.1 ? 0.7 : 0.26) + (up % 3 === 0 ? -0.12 : 0) + rough(kit, x, y, 2, 2) * 0.2)
    })
  },
  temple(kit) { ground(kit, kit.high * 0.9, kit.high * 0.08, RAMPS.lush); local(kit, 'steps', 0.96) },
  shrine(kit) {
    const { mid, foot, high } = kit
    ground(kit, high * 0.86, high * 0.14, kit.warm ? RAMPS.lush : RAMPS.meadow)
    for (const [dx, tall] of [[-0.62, 0.46], [0.58, 0.4]]) tree(kit, Math.round(mid + dx * high), Math.round(foot - high * 0.06), Math.round(high * tall), kit.warm ? 'leafy' : 'pine')
    local({ ...kit, foot: Math.round(foot - high * 0.06) }, ['pagoda', 'stupa', 'gate', 'meru'].includes(kit.look.monument) ? kit.look.monument : 'pagoda', 0.86)
  },
  mosque(kit) { ground(kit, kit.high * 0.86, kit.high * 0.09, kit.land === 'desert' ? RAMPS.sand : RAMPS.meadow); local(kit, 'minaret', 0.96) },
  abbey(kit) {
    const { mid, foot, high } = kit, light = kit.warm ? RAMPS.limestone : RAMPS.stone, nave = Math.round(high * 0.72), from = Math.round(mid - high * 0.18), tall = Math.round(high * 0.3)
    ground(kit, high * 0.9, high * 0.1, RAMPS.alpine)
    wall(kit, from, foot - 1, nave, tall, light); for (let up = 0; up < high * 0.2; up += 1) band(kit, from - 1 + Math.round(up * 0.3), foot - 1 - tall - up, nave + 2 - Math.round(up * 0.6), RAMPS.clay, up % 3 === 2 ? 0.4 : 0.6)
    for (let n = from + 3; n < from + nave - 2; n += Math.max(3, Math.round(high * 0.13))) rect(kit.art, n, foot - 1 - Math.round(tall * 0.72), Math.max(1, Math.round(high * 0.04)), Math.round(tall * 0.42), ACCENTS.windowGlow)
    local(kit, ['onions', 'domes', 'belltower', 'spire'].includes(kit.look.monument) ? 'belltower' : 'spire', 0.94, Math.round(mid - high * 0.3))
  },
  stones(kit) {
    const { mid, foot, high } = kit
    ground(kit, high * 0.98, high * 0.16, RAMPS.meadow)
    const back = [-0.5, -0.17, 0.17, 0.5], front = [-0.72, -0.36, 0.04, 0.42, 0.74]
    for (const [row, base, size, light] of [[back, 0.2, 0.46, 0.42], [front, 0.06, 0.6, 0.66]] as const) for (const [nth, dx] of row.entries()) {
      const wide = Math.max(2, Math.round(high * 0.11)), tall = Math.round(high * size * (0.86 + kit.random() * 0.24)), x = Math.round(mid + dx * high) - (wide >> 1), y = Math.round(foot - high * base)
      for (let up = 0; up < tall; up += 1) band(kit, x + Math.round(rough(kit, nth, up, 5, 3) * 1.6), y - up, wide - (up > tall - 2 ? 1 : 0), RAMPS.stone, light + rough(kit, nth * 9, up, 2, 5) * 0.3)
      if (nth % 2 === 1 && nth + 1 < row.length) { const reach = Math.round((row[nth + 1] - dx) * high) + wide; for (let up = 0; up < Math.max(2, high * 0.09); up += 1) band(kit, x - 1, y - tall - up, reach + 1, RAMPS.stone, light + 0.1) }
    }
  },
  ruins(kit) {
    const { art, mid, foot, high } = kit, base = Math.round(high * 0.16), ramp = kit.land === 'jungle' ? RAMPS.stone : RAMPS.limestone
    ground(kit, high * 0.95, high * 0.12, kit.land === 'desert' ? RAMPS.sand : kit.warm ? RAMPS.dry : RAMPS.meadow)
    for (let step = 0; step < 3; step += 1) band(kit, Math.round(mid - high * (0.68 - step * 0.05)), foot - Math.round(high * 0.06) - step, Math.round(high * (1.36 - step * 0.1)), ramp, 0.7 - step * 0.06)
    const wide = Math.max(2, Math.round(high * 0.1))
    for (const [nth, [dx, tall]] of ([[-0.56, 0.62], [-0.3, 0.62], [-0.04, 0.62], [0.24, 0.36], [0.5, 0.5]] as const).entries()) {
      const x = Math.round(mid + dx * high) - (wide >> 1), size = Math.round(high * tall)
      for (let up = 0; up < size; up += 1) { band(kit, x, foot - base - up, wide, ramp, 0.66); if (wide > 3 && up % 2) put(art, x + 1 + (up >> 1) % (wide - 2), foot - base - up, shade(ramp, 0.46)) }
      if (nth < 3) rect(art, x - 1, foot - base - size, wide + 2, 1, shade(ramp, 0.86)); else put(art, x + (nth % 2 ? 0 : wide - 1), foot - base - size, shade(ramp, 0.6))
    }
    const top = foot - base - Math.round(high * 0.62) - 1; for (let up = 0; up < Math.max(2, high * 0.1); up += 1) band(kit, Math.round(mid - high * 0.64), top - up, Math.round(high * (0.68 - up * 0.012)), ramp, up % 3 === 1 ? 0.5 : 0.74)
    disc(art, mid + high * 0.76, foot - high * 0.08, high * 0.075, high * 0.075, shade(ramp, 0.5)); if (kit.land === 'jungle') for (let n = 0; n < 7; n += 1) line(art, Math.round(mid - high * 0.6 + n * high * 0.11), top, Math.round(mid - high * 0.6 + n * high * 0.11), top + Math.round(kit.random() * high * 0.28), RAMPS.lush[3])
  },
  observatory(kit) {
    const { art, mid, foot, high } = kit, r = high * 0.34, base = high * 0.3, y = Math.round(foot - base - high * 0.16)
    mound(kit, high * 0.98, base, kit.land === 'desert' ? RAMPS.dry : RAMPS.stone)
    wall(kit, Math.round(mid - r), Math.round(foot - base * 0.92), Math.round(r * 2), Math.round(high * 0.18), RAMPS.white)
    fill(kit, (x, row) => { const d = ((x - mid) / r) ** 2 + ((row - y) / (r * 1.08)) ** 2; return row > y || d > 1 ? CLEAR : Math.abs(x - mid - r * 0.2) < Math.max(0.8, r * 0.17) && row < y - 1 ? RAMPS.black[1] : shade(RAMPS.white, x < mid - r * 0.2 ? 0.86 : x > mid + r * 0.5 ? 0.3 : 0.6) })
    line(art, Math.round(mid + r * 0.2), Math.round(y - r * 0.6), Math.round(mid + r * 0.62), Math.round(y - r * 1.25), RAMPS.silver[3])
  },
  glacier(kit) {
    const { mid, foot, high } = kit
    for (const side of [-1, 1]) massif(kit, mid + side * high * 0.54, high * (side < 0 ? 0.96 : 0.8), 2.3, RAMPS.charcoal, 0.72)
    fill(kit, (x, y) => {
      const up = foot - y, t = up / (high * 0.72), cx = mid + Math.sin(t * 2.4 + kit.seed) * high * 0.1, half = high * (0.52 - t * 0.36)
      if (up < high * 0.08 || t > 1 || Math.abs(x - cx) > half) return CLEAR
      if (up < high * 0.24) return (x + (y >> 1)) % 4 === 0 ? RAMPS.water[4] : RAMPS.snow[Math.abs(x - cx) > half * 0.7 ? 2 : 4]
      return Math.sin(up * 0.9 + (x - cx) ** 2 * 0.02 + rough(kit, x, y, 3, 2)) > 0.72 ? RAMPS.water[4] : shade(RAMPS.snow, x < cx ? 0.86 : 0.62)
    })
    water(kit, mid, foot - high * 0.03, high * 0.8, Math.max(1.5, high * 0.07)); for (const dx of [-0.42, 0.1, 0.5]) disc(kit.art, mid + dx * high, foot - high * 0.03, Math.max(1, high * 0.05), 1, RAMPS.snow[5])
  },
  dunes(kit) {
    const { mid, foot, high } = kit
    for (const [cx, tall, wide] of [[-0.3, 0.58, 0.72], [0.42, 0.74, 0.7], [-0.02, 0.36, 0.95]]) fill(kit, (x, y) => {
      const t = (x - mid - cx * high) / (wide * high), up = foot - y
      if (Math.abs(t) >= 1 || up < 0) return CLEAR
      // The side that the wind comes from is long, the other one is steep.
      const top = high * tall * (t < 0.16 ? Math.cos((t - 0.16) / 1.16 * Math.PI / 2) ** 1.5 : Math.max(0, 1 - (t - 0.16) / 0.84) ** 1.2)
      if (up > top) return CLEAR
      const crest = 0.16 - (top - up) / high * 0.5
      return t < crest ? shade(RAMPS.sand, 0.74 - (Math.sin((up + x * 0.4) * 1.5) > 0.8 ? 0.16 : 0)) : shade(RAMPS.sand, 0.26)
    })
  },
  salt(kit) {
    const { mid, foot, high } = kit
    fill(kit, (x, y) => { const d = ((x - mid) / (high * 0.98)) ** 2 + ((y - foot + high * 0.16) / (high * 0.18)) ** 2; return d > 1 ? CLEAR : d > 0.84 ? RAMPS.pink[3] : (x * 2 + y * 3) % 11 === 0 || (x * 2 - y * 3 + 99) % 13 === 0 ? RAMPS.snow[2] : RAMPS.snow[4] })
    for (const [dx, size] of [[-0.5, 0.42], [0.46, 0.5], [-0.02, 0.62]]) for (let up = 0; up < high * size; up += 1) { const wide = Math.max(1, Math.round((high * size - up) * 1.1)); band(kit, Math.round(mid + dx * high) - (wide >> 1), Math.round(foot - high * 0.12) - up, wide, RAMPS.snow, 0.72) }
  },
  lake(kit) {
    const { art, mid, foot, high } = kit
    for (const [dx, tall] of [[-0.42, 0.52], [0.36, 0.66], [-0.02, 0.42]]) massif(kit, mid + dx * high, high * tall + high * 0.26, 1.7, kit.warm ? RAMPS.lush : RAMPS.alpine, kit.warm ? 2 : 0.86)
    water(kit, mid, foot - high * 0.16, high * 0.98, high * 0.17)
    const x = Math.round(mid + high * 0.12), y = Math.round(foot - high * 0.14), sail = Math.max(3, Math.round(high * 0.3))
    for (let up = 0; up < sail; up += 1) rect(art, x + 1, y - 1 - up, Math.max(1, Math.round((sail - up) * 0.6)), 1, RAMPS.white[up % 3 ? 5 : 4]); line(art, x, y - sail, x, y, RAMPS.wood[2]); rect(art, x - Math.round(high * 0.09), y, Math.round(high * 0.28), Math.max(1, Math.round(high * 0.05)), RAMPS.red[3])
  },
  island(kit) {
    const { mid, foot, high } = kit
    water(kit, mid, foot - high * 0.1, high * 0.98, high * 0.13); mound(kit, high * 0.66, high * 0.24, kit.warm ? RAMPS.sand : RAMPS.stone)
    if (kit.warm) { mound(kit, high * 0.44, high * 0.34, RAMPS.lush); for (const [dx, tall] of [[-0.24, 0.6], [0.06, 0.74], [0.3, 0.52]]) tree(kit, Math.round(mid + dx * high), Math.round(foot - high * 0.26), Math.round(high * tall * 0.9), 'palm') } else { massif(kit, mid - high * 0.08, high * 0.74, 1.6, RAMPS.stone, 2); for (const [dx, tall] of [[0.22, 0.34], [0.36, 0.26]]) tree(kit, Math.round(mid + dx * high), Math.round(foot - high * 0.2), Math.round(high * tall), 'pine') }
  },
  forest(kit) {
    const { mid, foot, high } = kit, kind = kit.land === 'jungle' ? 'leafy' : kit.warm ? 'leafy' : ['taiga', 'tundra', 'snowcap', 'rock'].includes(kit.land) ? 'pine' : 'mixed'
    ground(kit, high * 0.95, high * 0.1, kit.land === 'jungle' ? RAMPS.lush : RAMPS.meadow)
    for (const [nth, [dx, tall, up]] of ([[-0.3, 0.74, 0.2], [0.34, 0.8, 0.2], [0.02, 0.96, 0.14], [-0.64, 0.6, 0.1], [0.68, 0.62, 0.1], [-0.22, 0.56, 0.02], [0.3, 0.5, 0.02]] as const).entries()) tree(kit, Math.round(mid + dx * high), Math.round(foot - up * high), Math.round(high * tall * (1 - up)), kind === 'mixed' ? nth % 3 ? 'pine' : 'leafy' : kind)
  },
  acacia(kit) {
    const { art, mid, foot, high } = kit
    ground(kit, high * 0.98, high * 0.15, RAMPS.dry); water(kit, mid + high * 0.34, foot - high * 0.08, high * 0.4, Math.max(1.3, high * 0.055))
    tree(kit, Math.round(mid - high * 0.3), Math.round(foot - high * 0.12), Math.round(high * 0.82), 'flat'); tree(kit, Math.round(mid + high * 0.6), Math.round(foot - high * 0.15), Math.round(high * 0.46), 'flat')
    for (let x = Math.round(mid - high * 0.9); x < mid + high * 0.9; x += 3) put(art, x, Math.round(foot - high * 0.12 + rough(kit, x, 0, 2, 9) * 3), RAMPS.dry[5])
  },
  canoe(kit) {
    const { art, mid, foot, high } = kit
    fill(kit, (x, y) => {
      const up = foot - y, t = up / (high * 0.62), bank = high * 0.98 * (1 - t * 0.24), far = Math.abs(x - mid) / bank
      if (up < 0 || far > 1 || t > 1 - far * far * 0.4 + rough(kit, x, 0, 3, 6) * 0.14) return CLEAR
      const cx = mid + Math.sin(t * 3.4 + 0.4) * high * 0.3, half = high * (0.34 - t * 0.2)
      if (Math.abs(x - cx) < half) return rough(kit, x, y * 2.4, 3.4, 3) > 0.18 ? RAMPS.water[5] : RAMPS.water[x < cx ? 4 : 3]
      return shade(kit.warm ? RAMPS.lush : RAMPS.meadow, 0.6 + rough(kit, x, y, 2.4, 4) * 0.4)
    })
    for (const [dx, up, tall] of [[-0.62, 0.46, 0.46], [0.66, 0.4, 0.5], [-0.76, 0.16, 0.42]]) tree(kit, Math.round(mid + dx * high), Math.round(foot - up * high), Math.round(high * tall), kit.warm ? 'leafy' : 'pine')
    const x = Math.round(mid + high * 0.08), y = Math.round(foot - high * 0.14), long = Math.max(4, Math.round(high * 0.42)); rect(art, x - (long >> 1), y, long, Math.max(1, Math.round(high * 0.06)), RAMPS.wood[3]); put(art, x - (long >> 1) - 1, y - 1, RAMPS.wood[3]); put(art, x + (long >> 1), y - 1, RAMPS.wood[3]); rect(art, x, y - Math.max(2, Math.round(high * 0.1)), Math.max(1, Math.round(high * 0.05)), Math.max(2, Math.round(high * 0.1)), RAMPS.red[3])
  },
  station(kit) {
    const { art, mid, foot, high } = kit, floor = Math.round(foot - high * 0.3), tall = Math.round(high * 0.3), wide = Math.round(high * 1.02), from = Math.round(mid - high * 0.72)
    ground(kit, high * 0.98, high * 0.13, RAMPS.snow)
    for (let x = from + 2; x < from + wide - 1; x += Math.max(3, Math.round(high * 0.2))) line(art, x, floor, x, foot - 2, RAMPS.charcoal[2])
    for (let up = 0; up < tall; up += 1) band(kit, from + (up > tall - 2 ? 1 : 0), floor - up, wide - (up > tall - 2 ? 2 : 0), up < tall * 0.24 ? RAMPS.cobalt : RAMPS.red, 0.62)
    for (let x = from + 2; x < from + wide - 2; x += Math.max(3, Math.round(high * 0.15))) rect(art, x, floor - Math.round(tall * 0.68), Math.max(1, Math.round(high * 0.07)), Math.max(1, Math.round(high * 0.08)), ACCENTS.windowGlow)
    const mast = from + Math.round(wide * 0.24); line(art, mast, floor - tall, mast, Math.round(foot - high * 0.98), RAMPS.silver[2]); disc(art, mast + high * 0.09, floor - tall - high * 0.1, high * 0.09, high * 0.09, RAMPS.white[4])
    signpost(kit, Math.round(mid + high * 0.62), foot - 1, Math.round(high * 0.62))
  },
  pole(kit) {
    const { art, mid, foot, high } = kit, tall = Math.round(high * 0.62), wide = Math.max(2, Math.round(high * 0.07)), r = Math.max(2, high * 0.12)
    ground(kit, high * 0.98, high * 0.18, RAMPS.snow)
    // Boards in a half circle behind the pole, each with a mark in another color: whoever works here put one up.
    for (let n = 0; n < 9; n += 1) { const way = Math.PI * (0.06 + n / 8 * 0.88), x = Math.round(mid - Math.cos(way) * high * 0.8), y = Math.round(foot - high * (0.1 + Math.sin(way) * 0.12)), size = Math.max(2, Math.round(high * 0.13)); line(art, x, y, x, y - Math.round(high * 0.24), RAMPS.wood[2]); rect(art, x - (size >> 1), y - Math.round(high * 0.24) - size + 1, size + 1, size, [RAMPS.red, RAMPS.gold, RAMPS.teal, RAMPS.violet, RAMPS.leaf, RAMPS.cobalt, RAMPS.orange, RAMPS.pink, RAMPS.mint][n][3]); if (size > 4) glyph(art, x - (size >> 1) + 1, y - Math.round(high * 0.24) - size + 2, n) }
    for (let up = 0; up < tall; up += 1) for (let x = 0; x < wide; x += 1) put(art, mid - (wide >> 1) + x, foot - Math.round(high * 0.1) - up, Math.floor((up + x) / Math.max(2, high * 0.07)) % 2 ? RAMPS.white[5] : RAMPS.red[3])
    const y = foot - high * 0.1 - tall - r + 1; disc(art, mid, y, r, r, RAMPS.silver[3]); disc(art, mid + r * 0.2, y + r * 0.3, r * 0.7, r * 0.5, RAMPS.sky[3]); disc(art, mid - r * 0.36, y - r * 0.36, r * 0.4, r * 0.36, RAMPS.silver[5])
  },
  ash(kit) { DRAW.volcano({ ...kit, high: Math.round(kit.high * 0.98) }) },
  ceiba(kit) {
    const { art, mid, foot, high } = kit, w = Math.max(2, Math.round(high * 0.13))
    ground(kit, high * 0.8, high * 0.09, RAMPS.lush)
    for (let up = 0; up < high * 0.6; up += 1) { const wide = Math.round(w * (1 + 2.6 * Math.max(0, 1 - up / (high * 0.2)) ** 2)); band(kit, mid - (wide >> 1), foot - up, wide, RAMPS.shingle, 0.6) }
    for (const [dx, dy, r] of [[-0.42, 0.62, 0.24], [0.44, 0.64, 0.25], [0, 0.74, 0.32], [-0.2, 0.82, 0.2], [0.24, 0.84, 0.2]]) { disc(art, mid + dx * high, foot - dy * high, r * high, r * high * 0.62, RAMPS.oak[2]); disc(art, mid + (dx - 0.05) * high, foot - (dy + 0.05) * high, r * high * 0.72, r * high * 0.4, RAMPS.oak[3]); disc(art, mid + (dx - 0.09) * high, foot - (dy + 0.09) * high, r * high * 0.4, r * high * 0.2, RAMPS.oak[4]) }
  },
  quetzal(kit) { DRAW.ceiba(kit); const { art, mid, foot, high } = kit, x = Math.round(mid + high * 0.3), y = Math.round(foot - high * 0.5); disc(art, x, y, Math.max(1.4, high * 0.07), Math.max(1.6, high * 0.09), RAMPS.teal[3]); rect(art, x, y + 1, Math.max(1, Math.round(high * 0.05)), Math.max(1, Math.round(high * 0.06)), RAMPS.red[3]); line(art, x, y + 2, x + 1, Math.round(y + high * 0.32), RAMPS.teal[4]) },
  balls(kit) { const { mid, foot, high } = kit; ground(kit, high * 0.95, high * 0.12, RAMPS.lush); for (const [dx, size] of [[0.52, 0.26], [-0.62, 0.17], [-0.06, 0.42]]) fill(kit, (x, y) => { const r = size * high, [px, py] = [(x - mid - dx * high) / r, (y - foot + high * 0.05 + r) / r], d = px * px + py * py; return d > 1 ? CLEAR : shade(RAMPS.stone, 0.62 - (px + py) * 0.42 + rough(kit, x, y, 2.4, 3) * 0.2) }) },
  bus(kit) {
    const { art, mid, foot, high } = kit, wide = Math.round(high * 1.5), tall = Math.round(high * 0.58), from = mid - (wide >> 1), base = foot - Math.round(high * 0.14)
    ground(kit, high * 0.95, high * 0.08, RAMPS.dry)
    for (let up = 0; up < tall; up += 1) band(kit, from + (up > tall - 3 ? 1 : 0), base - up, wide - (up > tall - 3 ? 2 : 0), up < tall * 0.4 ? RAMPS.teal : up < tall * 0.5 ? RAMPS.gold : RAMPS.red, 0.6)
    const pane = Math.max(2, Math.round(high * 0.15)); for (let x = from + 2; x < from + wide - pane; x += pane + 1) rect(art, x, base - Math.round(tall * 0.86), pane, Math.round(tall * 0.28), RAMPS.water[4]); rect(art, from + 1, base - tall - 1, wide - 4, 2, RAMPS.wood[3])
    for (const x of [from + wide * 0.22, from + wide * 0.78]) { disc(art, x, base + 1, high * 0.12, high * 0.12, RAMPS.black[1]); disc(art, x, base + 1, high * 0.05, high * 0.05, RAMPS.silver[3]) }
  },
  pools(kit) { const { mid, foot, high } = kit; for (const [nth, [dx, up, size]] of ([[0.3, 0.62, 0.34], [-0.28, 0.44, 0.44], [0.2, 0.24, 0.6], [-0.18, 0.08, 0.68]] as const).entries()) { mound({ ...kit, foot: Math.round(foot - up * high) }, size * high * 1.12, high * 0.18, nth ? RAMPS.limestone : RAMPS.lush, mid + dx * high); water(kit, mid + dx * high, foot - up * high - high * 0.09, size * high * 0.86, Math.max(1.5, high * 0.075), RAMPS.teal) } },
  cenote(kit) { const { mid, foot, high } = kit; mound(kit, high * 0.98, high * 0.5, RAMPS.lush); fill(kit, (x, y) => { const d = ((x - mid) / (high * 0.6)) ** 2 + ((y - foot + high * 0.24) / (high * 0.24)) ** 2; return d > 1 ? CLEAR : y < foot - high * 0.24 && d > 0.42 ? shade(RAMPS.limestone, 0.4 + rough(kit, x, y, 2, 3) * 0.4) : RAMPS.black[1] }); water(kit, mid, foot - high * 0.17, high * 0.46, high * 0.13); for (const dx of [-0.3, 0.1, 0.36]) line(kit.art, Math.round(mid + dx * high), Math.round(foot - high * 0.46), Math.round(mid + dx * high), Math.round(foot - high * 0.26), RAMPS.lush[3]) },
  radio(kit) {
    const { art, mid, foot, high } = kit, base = Math.round(high * 0.2)
    mound(kit, high * 0.9, base + 1, RAMPS.meadow)
    for (let up = 0; up < high * 0.74; up += 1) { const half = Math.max(0, Math.round(high * 0.15 * (1 - up / (high * 0.74)))), tone = Math.floor(up / Math.max(3, high * 0.14)) % 2 ? RAMPS.white[4] : RAMPS.red[3]; put(art, mid - half, foot - base - up, tone); put(art, mid + half, foot - base - up, tone); if (up % Math.max(3, Math.round(high * 0.12)) === 0) line(art, mid - half, foot - base - up, mid + half, foot - base - up, tone) }
    for (const r of [0.13, 0.22, 0.31]) for (let way = -0.7; way <= 0.7; way += 0.2) for (const side of [-1, 1]) put(art, Math.round(mid + side * Math.cos(way) * r * high), Math.round(foot - high * 0.92 + Math.sin(way) * r * high), RAMPS.gold[4])
  },
  turtle(kit) {
    const { art, mid, foot, high } = kit
    mound(kit, high * 0.98, high * 0.2, RAMPS.sand); water(kit, mid, foot - high * 0.04, high * 0.94, Math.max(1.6, high * 0.09))
    const y = foot - high * 0.34; for (const [dx, dy] of [[-0.42, 0.14], [0.4, 0.16], [-0.3, -0.12], [0.34, -0.1]]) disc(art, mid + dx * high, y + dy * high, high * 0.15, high * 0.06, RAMPS.leaf[3]); disc(art, mid + high * 0.54, y - high * 0.04, high * 0.11, high * 0.09, RAMPS.leaf[4]); put(art, Math.round(mid + high * 0.58), Math.round(y - high * 0.06), RAMPS.black[0])
    fill(kit, (x, row) => { const d = ((x - mid) / (high * 0.42)) ** 2 + ((row - y) / (high * 0.27)) ** 2; return d > 1 || row > y + high * 0.12 ? CLEAR : (Math.floor((x - mid) / Math.max(2, high * 0.14)) + Math.floor((row - y) / Math.max(2, high * 0.12))) % 2 ? RAMPS.leaf[3] : RAMPS.leaf[2] })
  },
}

/** A post with arrows to where everybody is from. */
function signpost({ art, random }: Kit, x: number, foot: number, high: number): void {
  line(art, x, foot, x, foot - high, RAMPS.wood[2])
  const tall = Math.max(1, Math.round(high * 0.13))
  for (let n = 0, y = foot - high; n < 5 && y < foot - high * 0.24; n += 1, y += tall + 1) {
    const long = Math.max(2, Math.round(high * (0.3 + random() * 0.22))), side = n % 2 ? 1 : -1, tone = [RAMPS.gold, RAMPS.teal, RAMPS.red, RAMPS.leaf, RAMPS.violet][n][3]
    rect(art, side > 0 ? x + 1 : x - long, y, long, tall, tone); if (tall > 1) put(art, side > 0 ? x + long + 1 : x - long - 1, y + (tall >> 1), tone)
  }
}

/** Something like a letter, no two of them from the same writing. */
const GLYPHS = ['##.#.###.', '.#.###.#.', '#.#.#.#.#', '###..#.##', '#..##.#.#', '.##.#.##.', '#.###..#.', '..#.##.#.', '##..##..#']
function glyph(art: Sprite, x: number, y: number, nth: number): void { [...GLYPHS[nth % GLYPHS.length]].forEach((dot, n) => { if (dot === '#') put(art, x + n % 3, y + Math.floor(n / 3), RAMPS.white[5]) }) }

/** The building that people around there put up for it. */
function local(kit: Kit, kind: Monument, share: number, x = kit.mid): void {
  monument({ art: kit.art, random: kit.random, look: kit.look }, kind, x, kit.foot, Math.round(kit.high * share))
}

/** In how many pictures it moves: water runs, steam and smoke rise. Everything else stands still. */
export const framesOf = (kind: Landmark): number => ['ash', 'canoe', 'glacier', 'island', 'lake', 'lighthouse', 'oasis', 'spring', 'volcano', 'waterfall'].includes(kind) ? 4 : 1

/** `high` is how tall it is in pixels, without its outline. */
export function landmark(kind: Landmark, high: number, seed: number, setting: Setting, frame = 0): Sprite {
  const art = sprite(Math.round(high * 2) + 6, high + 5), random = sequence(seed * 97 + kind.length * 13 + 5)
  DRAW[kind]({ ...setting, art, foot: art.height - 2, mid: art.width >> 1, high, seed: seed % 991, random, frame })
  // What comes with a line of its own does not get a second one around it.
  const drawn = { ...art, data: art.data.slice() }
  for (let y = 0; y < art.height; y += 1) for (let x = 0; x < art.width; x += 1) if (at(drawn, x, y) === RAMPS.black[1] && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => at(drawn, x + dx, y + dy) === CLEAR)) put(art, x, y, CLEAR)
  outline(art, RAMPS.black[1], RAMPS.shingle[0])
  return trimmed(art)
}

/** Without the empty columns to its left and right, so that it stands in the middle of its picture. */
function trimmed(art: Sprite): Sprite {
  const half = art.width >> 1
  let wide = 0
  for (let y = 0; y < art.height; y += 1) for (let x = 0; x < art.width; x += 1) if (at(art, x, y) !== CLEAR) wide = Math.max(wide, Math.abs(x - half) + 1)
  const cut = sprite(Math.min(art.width, wide * 2 + 1), art.height), left = Math.max(0, half - wide)
  for (let y = 0; y < art.height; y += 1) for (let x = 0; x < cut.width; x += 1) put(cut, x, y, at(art, x + left, y))
  return cut
}
