import { noise2 } from '../../../../domain/world/noise'
import { ACCENTS, CLEAR, RAMPS, mix, type Color, type Ramp } from '../palette'
import { put, shade, sprite } from '../pixels'
import { SLANT, rangeSprite } from '../relief'
import { heap, rim, type Drawn } from './heap'
import { flowing, grassOf, heapOnce, NOTHING, rockOf, wood } from './hills'
import { boulder, rolls, tree, type Piece, type Scene, type Where } from './scene'

/** Everything to see that water and wind have cut out of rock. */

/** The layers of red rock, from the top down. */
const LAYERS: readonly Ramp[] = [RAMPS.clay, RAMPS.rose, RAMPS.clay, RAMPS.ochre, RAMPS.brick, RAMPS.clay, RAMPS.rose, RAMPS.brick]
/** Which layer is seen at a height: they are not all as thick, and not quite level. */
const layered = (x: number, up: number, seed: number, thick = 11): Ramp => LAYERS[((Math.floor((up + (noise2(x / 26, 3, seed) - 0.5) * 7 + noise2(up / 9, 1, seed + 1) * 6) / thick) % LAYERS.length) + LAYERS.length) % LAYERS.length]
const FALL: readonly Color[] = [ACCENTS.foam, RAMPS.water[5], RAMPS.water[4], RAMPS.water[5]]
const RIVER: readonly Color[] = [RAMPS.water[3], RAMPS.water[4], RAMPS.water[2]]

/** A flat-topped tower of layered rock. */
const butte = (nth: number, x: number, back: number, half: number, high: number, seed: number): Piece => ({
  key: `butte-${nth}`, x, back, behind: back + half / SLANT,
  draw: () => heap({
    half: Math.ceil(half * 1.7), deep: Math.ceil(half * 2.2), edge: RAMPS.clay[0], step: 2, fades: 6,
    high: (dx, b) => {
      const r = Math.hypot(dx / half, (b - half * 1.05) * SLANT / half / 1.3) * (1 + (noise2(Math.atan2(b - half, dx) * 2.4, nth, seed) - 0.5) * 0.4)
      return r < 0.62 ? high + (noise2(dx / 7, b / 5, seed) - 0.5) * 3 : r < 0.74 ? high * 0.82 : r < 1.62 ? high * 0.34 * ((1.62 - r) / 0.88) ** 1.5 : 0
    },
    tone: ({ x: dx, back: b, up, light }) => {
      const grain = noise2(dx / 2.2, up / 5, seed + 5) - 0.5
      if (up < high * 0.33) return shade(RAMPS.clay, light * 0.8 + 0.06 + (noise2(dx / 4, b / 3, seed) - 0.5) * 0.3)
      return shade(up > high - 4 ? RAMPS.rose : layered(dx, high - up, seed, 9), light * 1.05 + grain * 0.34)
    },
  }),
})

export function canyon(where: Where): Scene {
  const { seed } = where, roll = rolls(seed), [half, near, far, depth] = [152, 20, 148, 82]
  const inside = (x: number) => { const t = Math.min(1, Math.abs(x) / half); return Math.sqrt(1 - t * t * t) }
  // Both of its rims wind, and toward its ends it closes.
  const front = (x: number) => near + (1 - inside(x)) * 46 + (noise2(x / 17, 1, seed) - 0.5) * 13 + (noise2(x / 5, 2, seed) - 0.5) * 4, rear = (x: number) => far - (1 - inside(x)) * 46 + (noise2(x / 21, 5, seed) - 0.5) * 20 + (noise2(x / 5, 6, seed) - 0.5) * 5
  const gorge = heapOnce(() => heap({
    half: half + 4, deep: 166, edge: RAMPS.clay[0], step: 2, fades: 0, lined: false,
    high: (x, back) => {
      const [a, b] = [front(x), rear(x)]
      if (back <= a || back >= b || Math.abs(x) >= half) return 0
      const down = depth * Math.min(1, inside(x) * 1.25), wall = b - back
      // Down in steps: a wall, a ledge, a wall.
      return -(wall < 3 ? down * 0.3 * (wall / 3) + 1 : wall < 11 ? down * 0.34 : wall < 14 ? down * 0.62 : wall < 25 ? down * 0.68 : down)
    },
    tone: ({ x, back, up, wall }) => {
      const bend = rear(x), side = noise2((x + bend * 1.4) / 13, 7, seed) - 0.5, lit = 0.5 - (rear(x + 5) - rear(x - 5)) * 0.035
      if (!wall && up < -depth * Math.min(1, inside(x) * 1.25) + 2) {
        const river = Math.abs(back - (front(x) + (rear(x) - front(x)) * 0.62) - Math.sin(x / 23) * 4)
        return river < 9 ? RIVER[(Math.floor(x / 5 + noise2(x / 9, back / 2, seed) * 5) + 300) % 3] : shade(river < 12 ? RAMPS.leaf : RAMPS.brick, 0.32 + (noise2(x / 4, back / 2, seed) - 0.5) * 0.4)
      }
      const dim = Math.max(0, -up / depth) * 0.3
      return shade(layered(x, -up, seed, 10), (wall ? 0.5 : 0.74) + (lit - 0.5) + side * 0.3 - dim + (noise2(x / 2.2, up / 7, seed + 5) - 0.5) * 0.36)
    },
  }))
  return {
    wide: 20, deep: 12,
    pieces: [
      { key: 'gorge', x: 0, back: 0, behind: 999, draw: () => flowing(gorge(), RIVER, 3) },
      butte(1, -84 - roll(1) * 16, 146, 26, 88, seed + 3), butte(2, 58 + roll(2) * 20, 152, 34, 66, seed + 9), butte(3, 122, 138, 17, 50, seed + 5),
      ...[[-60, 12, 2], [-48, 7, 4], [96, 9, 1], [22, 14, 5]].map(([x, back, nth]) => boulder(nth, x, back, RAMPS.clay)),
    ],
  }
}

/** A bridge of rock that the wind has left standing. */
export function arch(where: Where): Scene {
  const { seed } = where, roll = rolls(seed), [half, high] = [104, 138], hole = { x: 10, half: 52, high: 92 }
  const span = (): Drawn => {
    const art = sprite(half * 2 + 6, high + 6), foot = art.height - 2, mid = art.width >> 1
    const top = (x: number) => { const t = Math.abs(x + 6) / half; return t >= 1 ? 0 : high * (1 - t ** 4.4) ** 0.42 - 9 * Math.max(0, x / half) + (noise2(x / 9, 1, seed) - 0.5) * 12 + (noise2(x / 3, 2, seed) - 0.5) * 4 }
    const under = (x: number) => { const t = Math.abs(x - hole.x) / hole.half; return t >= 1 ? 0 : hole.high * Math.sqrt(1 - t * t) + (noise2(x / 6, 3, seed) - 0.5) * 6 }
    for (let row = 0; row <= foot; row += 1) for (let n = 0; n < art.width; n += 1) {
      const [x, up] = [n - mid, foot - row]
      if (up > top(x) || up < under(x)) continue
      const bulge = noise2(x / 15, up / 18, seed + 3) - 0.5, thick = up - under(x), left = x < hole.x
      // Its underside is in the shade, and so is whatever turns away from the sun.
      const inner = !left && x < hole.x + hole.half + 14 && up < hole.high * 0.9 ? 0.2 : thick < 9 && Math.abs(x - hole.x) < hole.half ? -0.34 : 0
      const across = left ? (x + half) / (half + hole.x - hole.half) : (x - hole.x - hole.half) / (half - hole.x - hole.half)
      const light = 0.62 - Math.max(-0.4, Math.min(1, across)) * 0.3 + bulge * 0.5 + inner + (up > top(x) - 5 ? 0.24 : 0) + (noise2(x / 2.1, up / 5.4, seed + 5) - 0.5) * 0.34
      put(art, n, row, up < 7 && up / 7 < noise2(x / 3, up, seed) ? CLEAR : shade(layered(x, high - up, seed, 13), light))
    }
    rim(art, RAMPS.clay[0])
    return { art, ax: mid, ay: foot }
  }
  return {
    wide: 18, deep: 7,
    pieces: [
      { key: 'arch', x: 0, back: 34, shade: 0, draw: span },
      butte(1, -118, 58, 20, 66, seed + 3), butte(2, 112, 50, 14, 46, seed + 8), butte(3, 132, 26, 9, 26, seed + 4),
      ...[[-86, 14, 2], [-70, 20, 5], [70, 12, 1], [16, 40, 4], [86, 18, 3]].map(([x, back, nth]) => boulder(nth, x, back, RAMPS.clay)),
      ...[[-52, 8], [44, 6], [104, 8]].map(([x, back], nth) => tree(where, nth, x + Math.round(roll(nth) * 14), back, 1, { kind: 'bush' })),
    ],
  }
}

export function cave(where: Where): Scene {
  const { seed } = where, [rock, grass] = [RAMPS.stone, grassOf(where)], [reach, high, middle] = [126, 128, 82], mouth = { half: 45, high: 68 }
  const hill = (): Drawn => {
    const made = heap({
      half: 134, deep: 150, edge: RAMPS.black[1], step: 2, fades: 7,
      high: (x, back) => {
        const turn = Math.atan2((back - middle) * SLANT, x), r = Math.hypot(x, (back - middle) * SLANT) / reach * (1 + (noise2(Math.cos(turn) * 2.4 + 5, Math.sin(turn) * 2.4 + 5, seed) - 0.42) * 0.5)
        if (r >= 1) return 0
        // Steep to the front, and round on top.
        return high * Math.min(1, (1 - r) * 3.4) ** 0.62 * (0.8 + 0.2 * noise2(x / 34, 2, seed + 2)) + (noise2(x / 9, back / 6, seed + 3) - 0.5) * 9
      },
      tone: ({ x, back, up, light, wall }) => {
        const grain = noise2(x / 3, up / 4.4, seed + 5) - 0.5, crack = Math.abs(noise2(x / 8, up / 17, seed + 6) - 0.5) < 0.035 ? -0.3 : 0
        // Grass lies on top and hangs over its edge.
        if (!wall && up > high * 0.5 && light > 0.5 - noise2(x / 5, 3, seed) * 0.2) return shade(grass, 0.4 + light * 0.36 + (noise2(x / 3, back / 2, seed) - 0.5) * 0.34)
        return shade(rock, light * 1.08 - 0.06 + grain * 0.42 + crack)
      },
    }), { art, ax, ay } = made, floor = ay - 13
    const open = (x: number) => { const t = Math.abs(x) / mouth.half; return t >= 1 ? 0 : mouth.high * (1 - t ** 2.6) ** 0.6 + (noise2(x / 4, 8, seed) - 0.5) * 7 }
    for (let x = -mouth.half; x <= mouth.half; x += 1) {
      const tall = open(x), drip = Math.max(0, noise2(x / 2.4, 11, seed) - 0.5) * 34 * (1 - Math.abs(x) / mouth.half)
      for (let up = -8 + Math.round((x / mouth.half) ** 2 * 7); up < tall; up += 1) {
        const [n, row] = [ax + x, floor - up], deep = Math.min(tall - up, mouth.half - Math.abs(x), 16)
        if (up > tall - 4) put(art, n, row, rock[1])
        // Stone hangs from its roof, and far in there is something that glows.
        else if (up > tall - 4 - drip) put(art, n, row, shade(rock, 0.3 - (x / mouth.half) * 0.16))
        else put(art, n, row, up < 5 ? mix(RAMPS.wood[1], RAMPS.black[1], Math.min(1, deep / 12)) : RAMPS.black[deep < 6 ? 2 : deep < 11 ? 1 : 0])
      }
    }
    const glow = sprite(art.width, art.height)
    for (const [x, up, size] of [[-25, 7, 17], [-17, 4, 11], [-31, 9, 8], [20, 5, 14], [28, 8, 20], [13, 3, 8], [4, 18, 7]]) for (let k = 0; k < size; k += 1) for (let w = -Math.floor((size - k) / 5); w <= (size - k) / 5; w += 1) { const [n, row] = [ax + x + w + Math.round(k * (x < 0 ? -0.22 : 0.2)), floor - up - k], tone = RAMPS.dew[w < 0 ? 5 : w === 0 ? 4 : 3]; put(art, n, row, tone); put(glow, n, row, tone) }
    return { ...made, glow }
  }
  return {
    wide: 18, deep: 10,
    pieces: [
      { key: 'cave', x: 0, back: 0, behind: 99, light: 44, rise: 40, draw: hill },
      ...wood(where, 12, 138, x => Math.abs(x) >= reach ? 80 : middle - Math.sqrt(1 - (x / reach) ** 2) * reach / SLANT),
      ...[[-56, 84, 1], [38, 92, 4], [70, 78, 2]].map(([x, back, nth]) => ({ ...tree(where, 30 + nth, x, back, 0.9, { up: 104 }) })),
      ...[[-55, 10, 1], [-68, 16, 3], [54, 9, 5], [66, 17, 2]].map(([x, back, nth]) => boulder(nth, x, back, rock)),
    ],
  }
}

/** Ice that comes down between two mountains and breaks off into the water. */
export function glacier(where: Where): Scene {
  const { seed } = where, front = 72, [ice, blue] = [RAMPS.snow, RAMPS.dew], rock = rockOf({ ...where, land: 'rock' })
  const wall = (x: number, back: number, reach: number, high: number, nth: number) => ({ x, y: -back, reach, high, seed: seed + nth * 31, snow: 0.34, rock, grass: RAMPS.alpine })
  const tongue = (): Drawn => heap({
    half: 78, deep: 168, edge: RAMPS.water[1], step: 2, fades: 0,
    high: (x, back) => {
      const from = front + (noise2(x / 9, 1, seed) - 0.5) * 12, wide = 56 + (back - front) * 0.1 + (noise2(back / 14, 4, seed) - 0.5) * 12
      if (back < from || Math.abs(x) > wide) return 0
      const steps = Math.abs(Math.sin((back + Math.abs(x) * 0.42 + (noise2(x / 12, back / 9, seed) - 0.5) * 12) / 7))
      return 30 + (back - from) * 0.66 - (steps < 0.2 ? 7 : 0) - (Math.abs(x) / wide) ** 4 * 14 + (noise2(x / 6, back / 5, seed + 2) - 0.5) * 6
    },
    tone: ({ x, back, up, light, wall: face }) => {
      const crack = Math.abs(Math.sin((back + Math.abs(x) * 0.42 + (noise2(x / 12, back / 9, seed) - 0.5) * 12) / 7)) < 0.24
      if (face && up < 34) return Math.abs(noise2(x / 3.4, up / 16, seed + 3) - 0.5) < 0.07 ? blue[1] : shade(blue, 0.42 + up / 60 + (noise2(x / 5, up / 9, seed) - 0.5) * 0.5)
      return crack ? blue[2] : shade(ice, light + 0.24 + (noise2(x / 5, back / 4, seed) - 0.5) * 0.24)
    },
  })
  const berg = (nth: number, x: number, back: number, size: number): Piece => ({
    key: `berg-${nth}`, x, back, bobbing: true,
    draw: () => heap({ half: size, deep: size, edge: RAMPS.water[1], step: 1, fades: 0, high: (dx, b) => { const r = Math.hypot(dx / size, (b - size / 2) * 2 / size); return r >= 1 ? 0 : size * (1 - r) ** 0.6 * (0.7 + noise2(dx / 5, nth, seed) * 0.7) }, tone: ({ up, light }) => up < 3 ? blue[2] : shade(ice, light * 1.1 - 0.04) }),
  })
  return {
    wide: 21, deep: 11,
    ground: (right, back) => Math.hypot((right + 0.2) / 9.6, (back - 1.8) / 3.4) + (noise2(right / 3, back / 3, seed) - 0.5) * 0.28 < 1 ? 'water' : null,
    pieces: [
      { key: 'left', x: 0, back: 0, behind: 90, draw: () => rangeSprite([wall(-104, 104, 78, 150, 1), wall(-146, 88, 44, 74, 2)], seed) },
      { key: 'right', x: 0, back: 0, behind: 91, draw: () => rangeSprite([wall(108, 110, 82, 174, 4), wall(150, 90, 42, 66, 5)], seed + 7) },
      { key: 'ice', x: 0, back: 0, behind: 120, draw: tongue },
      berg(1, -48, 34, 11), berg(2, 30, 22, 15), berg(3, 84, 40, 9), berg(4, -96, 26, 7),
      ...[[-158, 30, 1], [160, 34, 4], [148, 26, 2]].map(([x, back, nth]) => boulder(nth, x, back, rock)),
    ],
  }
}

export function waterfall(where: Where): Scene {
  const { seed } = where, [rock, grass] = [where.land === 'desert' || where.land === 'savanna' ? RAMPS.clay : RAMPS.stone, grassOf(where)], [half, high] = [146, 122], fall = 21
  const brink = (x: number) => 66 + (x / half) ** 2 * 26 + (noise2(x / 15, 1, seed) - 0.5) * 14 + (noise2(x / 5, 2, seed) - 0.5) * 5 + (Math.abs(x) < fall + 5 ? 7 : 0)
  const wide = (up: number) => fall + (1 - up / high) * 5 + (noise2(up / 9, 3, seed) - 0.5) * 4
  const cliff = heapOnce(() => heap({
    half: half + 4, deep: 152, edge: RAMPS.black[1], step: 2, fades: 6,
    high: (x, back) => {
      const t = Math.abs(x) / half, from = brink(x)
      if (t >= 1) return 0
      const top = high * Math.min(1, (1 - t) * 3.2) ** 0.7 + (noise2(x / 11, 5, seed) - 0.5) * 12
      // Its rock stands out in columns, and what has fallen off lies at its foot.
      if (back < from) return Math.abs(x) < fall + 6 ? 0 : Math.max(0, 26 - (from - back) * 1.7) * (0.5 + noise2(x / 8, 6, seed))
      return back - from < 5 ? top * (0.62 + noise2(x / 7, 7, seed) * 0.3) : back > 146 ? 0 : top - (Math.abs(x) < fall ? 5 : 0)
    },
    tone: ({ x, back, up, light, wall }) => {
      const over = Math.abs(x) < wide(up)
      if (over && (wall || back < brink(x) + 9)) return FALL[(Math.floor(noise2(x / 1.7, 9, seed) * 23) + Math.floor((high - up) / 7 + noise2(x / 2, up / 9, seed) * 1.6)) % 4]
      if (over && up > high * 0.5) return RIVER[(Math.floor(back / 5 + noise2(x / 6, back / 3, seed) * 4)) % 3]
      const moss = noise2(x / 9, up / 14, seed + 4) > 0.62 || up > high * 0.9 - noise2(x / 3, 4, seed) * 14
      if (!wall && up > high * 0.4) return shade(grass, 0.42 + light * 0.34 + (noise2(x / 3, back / 2, seed) - 0.5) * 0.36)
      const wet = Math.max(0, 1 - (Math.abs(x) - fall) / 16) * 0.2, grain = (noise2(x / 2.6, up / 12, seed + 5) - 0.5) * 0.5 + (Math.abs(noise2(x / 6, up / 30, seed + 6) - 0.5) < 0.04 ? -0.26 : 0)
      return moss ? shade(grass, light * 0.72 + grain * 0.6) : shade(rock, light * 1.06 - 0.04 + grain - wet)
    },
  }))
  const spray = (frame: number): Drawn => {
    const art = sprite(76, 24)
    for (let y = 0; y < 24; y += 1) for (let x = 0; x < 76; x += 1) { const d = Math.hypot((x - 38) / 36, (y - 15) / 9) + (noise2(x / 5 + frame * 3, y / 4, seed + frame) - 0.5) * 0.9; if (d < 0.62) put(art, x, y, d < 0.34 ? ACCENTS.white : ACCENTS.foam); else if (d < 0.86 && (x + y + frame) % 2) put(art, x, y, RAMPS.water[5]) }
    return { art, ax: 38, ay: 16 }
  }
  return {
    wide: 19, deep: 10,
    ground: (right, back) => back < 5 && Math.hypot(right / 5.6, (back - 2.1) / 2.7) + (noise2(right / 3, back / 3, seed) - 0.5) * 0.3 < 1 ? 'water' : null,
    pieces: [
      { key: 'cliff', x: 0, back: 0, behind: 141, draw: () => flowing(cliff(), FALL, 4) },
      { key: 'spray', x: 0, back: 62, draw: () => [0, 1, 2, 3].map(spray) },
      ...[-22, 0, 20].map((x, nth) => ({ key: `mist-${nth}`, x, back: 58, smoke: { x: 0, y: -4 }, draw: () => NOTHING })),
      ...wood(where, 10, 150, x => brink(x) - 14),
      ...[[-88, 104, 1], [-52, 120, 2], [-116, 112, 3], [44, 114, 4], [78, 100, 5], [112, 110, 6], [62, 132, 7]].map(([x, back, nth]) => tree(where, 30 + nth, x, back, 0.86 + (nth % 3) * 0.12, { up: high * 0.93 })),
      ...[[-42, 40, 1], [-54, 32, 3], [40, 44, 5], [58, 34, 2], [-70, 18, 4], [82, 22, 6]].map(([x, back, nth]) => boulder(nth, x, back, rock)),
    ],
  }
}
