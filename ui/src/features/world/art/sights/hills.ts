import { noise2 } from '../../../../domain/world/noise'
import { ACCENTS, CLEAR, RAMPS, mix, type Color, type Ramp } from '../palette'
import { shade, type Sprite } from '../pixels'
import { SLANT, rangeSprite, type Peak } from '../relief'
import { heap, type Drawn } from './heap'
import { boulder, rolls, tree, type Piece, type Scene, type Where } from './scene'

/** Mountains, volcanoes, dunes: everything to see that is made of land. */

/** What grows on slopes, and what they are made of. */
const GRASS: Record<string, Ramp> = { jungle: RAMPS.lush, temperate: RAMPS.meadow, taiga: RAMPS.pine, savanna: RAMPS.dry, steppe: RAMPS.dry, desert: RAMPS.sand, tundra: RAMPS.alpine, rock: RAMPS.alpine, snowcap: RAMPS.snow, ice: RAMPS.snow }
const ROCK: Record<string, Ramp> = { jungle: RAMPS.lush, savanna: RAMPS.shingle, steppe: RAMPS.shingle, desert: RAMPS.clay }
export const grassOf = ({ land, snowy }: Where): Ramp => snowy ? RAMPS.snow : GRASS[land] ?? RAMPS.meadow
export const rockOf = ({ land }: Where): Ramp => ROCK[land] ?? RAMPS.stone
/** From which share of its height on a mountain is white there. */
const snowOn = ({ land, warm }: Where): number => land === 'ice' || land === 'snowcap' ? 0.3 : land === 'rock' || land === 'tundra' || land === 'taiga' ? 0.56 : warm ? 1 : 0.7

/** Trees along the foot of something, which is `foot` pixels back from the front edge at any spot of it: thick at the sides
 * and few in front of its middle. */
export function wood(where: Where, count: number, half: number, foot: (x: number) => number, first = 0): Piece[] {
  const roll = rolls(where.seed + first * 131)
  return Array.from({ length: count }, (_, n) => {
    const x = Math.round((n % 2 ? 1 : -1) * half * (0.3 + 0.7 * Math.sqrt(roll(n * 3)))), edge = Math.max(4, foot(x) + 5)
    return tree(where, first + n, x, Math.round(edge * (0.35 + 0.65 * roll(n * 3 + 1))), 0.78 + roll(n * 3 + 2) * 0.42)
  })
}
/** Where the foot of mountains is, back from the front edge. */
export const footOf = (peaks: readonly Peak[]) => (x: number): number => Math.min(150, ...peaks.map(({ x: at, y, reach }) => Math.abs(x - at) >= reach ? 150 : -y - Math.sqrt(1 - ((x - at) / reach) ** 2) * reach / SLANT))

export function mountain(where: Where): Scene {
  const { seed } = where, roll = rolls(seed), side = roll(1) < 0.5 ? -1 : 1, [snow, rock, grass] = [snowOn(where), rockOf(where), grassOf(where)]
  const peak = (x: number, back: number, reach: number, high: number, nth: number): Peak => ({ x: side * x, y: -back, reach, high: high * (0.92 + roll(nth) * 0.16), seed: seed + nth * 31, snow: snow < 1 ? snow + (200 - high) / 900 : 1, rock, grass })
  const peaks = [peak(-14, 84, 112, 196, 1), peak(70, 98, 86, 134, 2), peak(-92, 104, 74, 112, 3), peak(34, 54, 60, 62, 4), peak(-66, 52, 52, 48, 5), peak(112, 72, 46, 52, 6)]
  return {
    wide: 19, deep: 10,
    pieces: [
      { key: 'range', x: 0, back: 0, behind: 80, draw: () => rangeSprite(peaks, seed) },
      ...where.land === 'ice' ? [] : wood(where, 16, 150, footOf(peaks)),
      ...[[-38, 7, 1], [26, 5, 4], [44, 11, 2]].map(([x, back, nth]) => boulder(nth, side * x, back, rock === RAMPS.lush ? RAMPS.stone : rock)),
    ],
  }
}

/** The four tones of whatever flows, which take turns from one picture to the next. */
export const flowing = (base: Drawn, tones: readonly Color[], frames: number): Drawn[] => Array.from({ length: frames }, (_, frame) => {
  const turned = new Map(tones.map((tone, nth) => [tone, tones[(nth + tones.length * frames - Math.round(frame * tones.length / frames)) % tones.length]]))
  return { ...base, art: { ...base.art, data: base.art.data.map(tone => turned.get(tone) ?? tone) } }
})
const only = (art: Sprite, tones: readonly Color[]): Sprite => ({ ...art, data: art.data.map(tone => tones.includes(tone) ? tone : CLEAR) })

const LAVA: readonly Color[] = [RAMPS.gold[4], ACCENTS.ember, RAMPS.orange[2], RAMPS.red[2]]

export function volcano(where: Where): Scene {
  const { seed, land } = where, roll = rolls(seed), grass = grassOf(where), ash = land === 'desert' || land === 'savanna' ? RAMPS.shingle : RAMPS.charcoal
  const [reach, middle, high, lip] = [128, 74, 168, 0.17]
  const streams = [-1.9 + roll(1) * 0.5, -0.95 + roll(2) * 0.4]
  // Its foot runs far out here and there, so that nothing about it is round.
  const at = (x: number, back: number) => { const dx = x / reach, dy = (back - middle) * SLANT / reach, turn = Math.atan2(dy, dx), r = Math.sqrt(dx * dx + dy * dy); return { r: r * (1 + (noise2(Math.cos(turn) * 2.6 + 9, Math.sin(turn) * 2.6 + 9, seed + 6) - 0.3) * 0.62 * Math.min(1, r)), turn } }
  /** How far a spot is from the middle of a stream of lava, in pixels, and how wide that is there. */
  const hot = (r: number, turn: number) => streams.some((from, nth) => { const wander = (noise2(r * 5, nth * 9, seed) - 0.5) * 0.7 * r; const ends = 0.62 + nth * 0.16; return r < ends && Math.abs(turn - from - wander) * r * reach < 1.4 + 3.6 * r * (1 - r / ends) + noise2(r * 16, nth, seed + 4) })
  const cone = heapOnce(() => heap({
    half: 134, deep: 152, edge: RAMPS.black[1], step: 3, fades: 9,
    high: (x, back) => {
      const { r, turn } = at(x, back)
      if (r >= 1) return 0
      const gully = (1 - Math.abs(noise2(turn * 3.4, 2, seed) * 2 - 1)) * 13 * Math.sin(Math.min(1, r * 1.25) * Math.PI), rim = high * (1 - lip) ** 1.28
      const flank = high * (1 - r) ** 1.28 - gully + (noise2(x / 8, back / 5, seed + 1) - 0.5) * 4
      return r < lip ? rim - 34 * (1 - (r / lip) ** 2) + (noise2(turn * 2, 5, seed) - 0.5) * 6 : Math.min(flank, rim + (noise2(turn * 2, 5, seed) - 0.5) * 6)
    },
    tone: ({ x, back, up, light }) => {
      const { r, turn } = at(x, back)
      if (r < lip * 0.82) return LAVA[Math.floor(noise2(x / 3, back / 2, seed) * 4)]
      if (hot(r, turn)) return LAVA[(Math.floor(r * 34 + noise2(x / 3, back, seed) * 1.4)) % 4]
      const grain = noise2(x / 3.4, back / 2.2, seed + 2) - 0.5, green = up / high + (noise2(x / 9, back / 6, seed + 3) - 0.5) * 0.2
      if (green < 0.13) return shade(grass, Math.min(0.62, 0.3 + light * 0.34 + grain * 0.2))
      const tone = shade(ash, light * 1.02 - 0.06 + grain * 0.2)
      return green < 0.2 ? mix(tone, shade(grass, light * 0.7), 0.5) : r < lip * 1.5 ? mix(tone, RAMPS.red[2], 0.36) : tone
    },
  }))
  return {
    wide: 17, deep: 9,
    pieces: [
      { key: 'cone', x: 0, back: 0, behind: middle, light: 74, rise: middle + 128, draw: () => flowing(cone(), LAVA, 4).map(one => ({ ...one, glow: only(one.art, LAVA) })) },
      ...[-15, 0, 14].map((x, nth) => ({ key: `vent-${nth}`, x, back: middle, smoke: { x: 0, y: -Math.round(high * 0.72) - nth % 2 * 5 }, draw: () => NOTHING })),
      ...where.land === 'ice' ? [] : wood(where, 14, 138, x => Math.abs(x) >= reach ? 90 : middle - Math.sqrt(1 - (x / reach) ** 2) * reach / SLANT),
      ...[[-30, 6, 1], [22, 9, 4], [58, 5, 5]].map(([x, back, nth]) => boulder(nth, x, back, ash)),
    ],
  }
}
/** For whatever is only there because something comes out of it. */
export const NOTHING: Drawn = { art: { width: 1, height: 1, data: new Uint32Array(1) }, ax: 0, ay: 0 }
/** Drawn when it is first asked for, and then kept. */
export const heapOnce = (draw: () => Drawn): (() => Drawn) => { let made: Drawn | null = null; return () => made ??= draw() }

export function dunes(where: Where): Scene {
  const { seed } = where, roll = rolls(seed), sand = where.land === 'savanna' ? RAMPS.ochre : RAMPS.sand
  // Each has a crest that winds toward the viewer, with a side in the sun and one in the shade.
  const ones = [
    { x: 26, far: 118, near: 22, high: 104, left: 128, right: 74, sway: 26, turn: roll(1) * 6 },
    { x: -92, far: 96, near: 14, high: 66, left: 84, right: 66, sway: 17, turn: roll(2) * 6 },
    { x: 112, far: 88, near: 6, high: 52, left: 74, right: 52, sway: 14, turn: roll(3) * 6 },
    { x: -26, far: 44, near: 0, high: 24, left: 88, right: 56, sway: 12, turn: roll(4) * 6 },
  ]
  return {
    wide: 22, deep: 10,
    pieces: [{
      key: 'dunes', x: 0, back: 0,
      draw: () => heap({
        half: 186, deep: 158, edge: sand[1], step: 2, fades: 7,
        high: (x, back) => ones.reduce((most, { x: at, far, near, high, left, right, sway, turn }) => {
          const along = (back - near) / (far - near)
          if (along <= -0.02 || along >= 1.4) return most
          // Up along the crest to its top, and down again behind it.
          const crest = along <= 1 ? Math.sin(Math.max(0, along) * Math.PI / 2) ** 0.9 : Math.cos((along - 1) / 0.4 * Math.PI / 2), middle = at + Math.sin(along * 4.2 + turn) * sway * (1.15 - along * 0.5)
          const away = (x - middle) / (x < middle ? left : right) / (0.45 + 0.55 * crest)
          return Math.abs(away) >= 1 ? most : Math.max(most, high * crest * (1 - Math.abs(away)) ** (x < middle ? 1.25 : 1.05))
        }, 0),
        tone: ({ x, back, up, light }) => {
          const ripple = Math.sin((back * 1.7 + x * 0.34 + noise2(x / 22, back / 15, seed) * 26) * 0.92)
          return shade(sand, light * 1.02 - 0.16 + Math.min(1, up / 90) * 0.16 + (light > 0.45 ? (ripple > 0.62 ? -0.16 : 0) : ripple > 0.75 ? -0.08 : 0) + (noise2(x / 14, back / 9, seed + 2) - 0.5) * 0.12)
        },
      }),
    }],
  }
}
