/** Every colour the pixel-art world is drawn with, as ramps from shadow to light.
 *
 * Runtime colour data, like the skill-domain palette: the canvas scenes cannot
 * read stylesheet tokens per pixel. Interface chrome around the scenes still uses
 * tokens.css. Ramps are hue-shifted (shadows lean blue or plum, lights lean
 * yellow), which is what keeps flat pixels from looking like a paint-bucket fill. */

/** A colour packed for a little-endian RGBA pixel buffer (0xAABBGGRR). */
export type Color = number
/** Six tones from deepest shadow (also the outline) to brightest light. */
export type Ramp = readonly [Color, Color, Color, Color, Color, Color]

export const CLEAR: Color = 0

export function color(hex: string, alpha = 255): Color {
  const value = Number.parseInt(hex, 16)
  return ((alpha << 24) | ((value & 0xff) << 16) | (value & 0xff00) | (value >> 16)) >>> 0
}

const ramp = (tones: string): Ramp => {
  const colors = tones.split(' ').map(tone => color(tone))
  if (colors.length !== 6) throw new Error(`A ramp has six tones, got ${colors.length}: ${tones}`)
  return colors as unknown as Ramp
}

export const RAMPS = {
  // Ground
  meadow: ramp('24493a 34693f 4c8a43 6aa84b 8cc257 b4d96e'),
  lush: ramp('12493b 1b6b45 2f8e4d 53ae52 82c95c b5e277'),
  alpine: ramp('234b45 336951 4c8858 6da468 92bf7b bcd896'),
  dry: ramp('64502f 8a7038 ac9144 c9af56 dfc974 f0e09b'),
  sand: ramp('8b6044 b3834f d3a562 e8c57e f4dc9f fcefc8'),
  snow: ramp('6d82ac 8fa6cc b3c8e2 d3e2f1 eaf3fa ffffff'),
  dirt: ramp('553629 79503a 9b6d4a ba8c5f d3ab7c e8cda1'),
  // Built things
  stone: ramp('2e3045 494e66 6b7189 9096a6 b5bac2 d9dbd9'),
  limestone: ramp('5d4844 86695a ad8d70 ceb18c e6d0a9 f6e9cd'),
  wood: ramp('33202a 52312f 744839 996648 bd8a5d dcb382'),
  teak: ramp('2c1a24 472730 683a35 8a5540 ab7650 cb9d70'),
  brick: ramp('43202f 6b2f36 93453f b7624b d1835f e6a97f'),
  plaster: ramp('6b5a63 a08d8a c9b9a9 e4d8c2 f4ecd8 fffaec'),
  white: ramp('5f6d92 92a3c0 bccbdd dce6ee f0f5f7 ffffff'),
  ochre: ramp('6d3d2c 9c6233 c98a3c e5ae4f f3cb74 fbe5a4'),
  rose: ramp('6b2b3d 9d4650 c96c66 e39482 f2b8a0 fbdcc6'),
  sky: ramp('27406b 3b6694 5b8fb8 85b5d0 b0d3e0 d9ecef'),
  mint: ramp('23504f 38786c 5c9f88 88c0a2 b4dabc dcf0d8'),
  cobalt: ramp('16224f 1f3a80 2c5cb0 4785d2 76afe4 b0d6f1'),
  // Roofs
  clay: ramp('4d1e2c 7b2f30 a84633 cb6540 e2895a f2b283'),
  slate: ramp('1f2340 323b5b 4b5a7a 6a7f99 90a7b7 bccdd2'),
  charcoal: ramp('191b2b 292f44 3e485d 5a677a 7d8b99 a8b4ba'),
  thatch: ramp('49302a 725033 9b763f c19b52 dcbd72 efd99c'),
  tin: ramp('1c3b46 2c5b60 45807b 69a496 96c4ae c5e0c8'),
  shingle: ramp('3a2733 583c40 7a5850 9c7965 bd9d80 dbc3a2'),
  // Water and growing things
  water: ramp('17346a 1f5394 2f79ba 4aa1d3 7cc8e4 baeaf1'),
  oak: ramp('17352f 24533a 387641 57994a 82bb56 b4da75'),
  pine: ramp('122f30 1b493f 2a684b 428759 68a76b 97c788'),
  autumn: ramp('56202c 8b352b bd532d de7b36 f1a84c fad47b'),
  blossom: ramp('74355f a74e7b d3779b eba2b9 f7c9d5 feeaee'),
  olive: ramp('2b3a35 455942 677b51 8a9c67 afbe88 d2dbb1'),
  palm: ramp('123c36 1b5e42 2f864a 59aa50 92ca5c c8e47d'),
  bamboo: ramp('1f4433 336b3c 559147 80b456 aed06b d7e892'),
  // The brambles, and what makes them let go
  bramble: ramp('1a0f2e 2f1c49 4a2f69 6b4788 9068aa c39fd0'),
  dew: ramp('1d4a78 2f7fb6 57b4dc 93dcee c9f4f8 ffffff'),
  // Cloth, hair and light
  red: ramp('4a1530 7d2238 b23542 d95a50 ef8a6d fabb97'),
  orange: ramp('5a2424 91402a c9662e ea9038 f8b858 fddc8f'),
  gold: ramp('62351f 9c5e23 d1932c f2c244 fce27f fff8cd'),
  leaf: ramp('1c3b36 2c6043 498a4d 74b159 a6d06f d6ea9c'),
  teal: ramp('163a42 23595f 397e82 59a4a2 8cc9c0 c8ebe0'),
  indigo: ramp('1d1f48 2f3575 4a56a3 6f80c8 9daee0 cddaf3'),
  violet: ramp('2f1c4b 4f2f75 774c9f a071c2 c69fdc e7cff0'),
  pink: ramp('5c1f49 92366a c55b8a e58aa8 f5b8c5 fde2e2'),
  cream: ramp('665564 9b8788 c8b7a7 e6dac1 f6eed9 fffbf0'),
  grey: ramp('23263a 3d4259 5e657c 868da0 b0b6c1 dadde0'),
  black: ramp('15131f 23202f 353244 4c495d 6a687b 8f8f9d'),
  silver: ramp('55566e 7f8298 a8acba cbced4 e5e7e7 fafbf7'),
  // Skin, light to deep
  porcelain: ramp('6b3440 b4695c e0a07f f5c7a0 fcdfc0 fff1df'),
  fair: ramp('5b2b38 9c564b c98660 e2ab7e f1c99e fbe4c4'),
  tan: ramp('4a2433 7f4440 ab6b4c c98d63 dfad81 f0cfa8'),
  brown: ramp('351b2c 5c3235 824c3d a56a4d c28a66 dcae8a'),
  deep: ramp('261526 42252f 60393a 7f5144 9f6f57 c0937a'),
} as const

export type RampName = keyof typeof RAMPS

/** Single accents that belong to no ramp. */
export const ACCENTS = {
  ink: color('211a2c'),
  shadow: color('1b1f45', 82),
  deepShadow: color('171638', 120),
  foam: color('f0fbf8'),
  windowGlow: color('ffd884'),
  windowHot: color('fff3c0'),
  glassDay: color('7fb6cf'),
  glassShine: color('d3ecef'),
  glassDark: color('365a79'),
  star: color('e0485b'),
  starLight: color('ff8a8a'),
  ember: color('ff8b3d'),
  smoke: color('e6e6ee', 190),
  white: color('ffffff'),
} as const

/** The globe is one small world seen from far off, so it keeps its own banded
 * tones: flat oceans, soft land, and a night side that glows where people live. */
export const GLOBE = {
  space: color('0d1030'),
  spaceGlow: color('1b2256'),
  starDim: color('5a68a8'),
  starMid: color('a9b8e8'),
  starBright: color('fffbe6'),
  air: [color('8fd8f5'), color('5aa9e6'), color('3a71c4'), color('26479a'), color('1a2e72')],
  // Ocean tones from shoreline shallows to deep water.
  ocean: ['7fd9d8', '55bcd3', '3a99c8', '2f7dba', '2867a8', '225694'].map(tone => color(tone)),
  foam: color('d9f5ee'),
  // Land tones: [shade, base, light] for each kind of ground.
  land: {
    ice: ['b5cbe6', 'e3eef8', 'ffffff'],
    tundra: ['7f9a83', 'a5b99a', 'c8d4b4'],
    taiga: ['2f6a57', '438661', '62a272'],
    temperate: ['4a8f4c', '6cb257', '95cf6a'],
    steppe: ['9a9a4e', 'bfb963', 'dcd382'],
    desert: ['cf9a57', 'eac07a', 'f8dc9f'],
    savanna: ['a89a46', 'cbbb58', 'e2d57c'],
    jungle: ['1f7a4a', '359950', '5dbb5e'],
    rock: ['77685f', '9c8d7e', 'c9bca6'],
    snowcap: ['a9bbd6', 'dbe7f3', 'ffffff'],
  } as const,
  cityLight: color('ffd37a'),
  cloud: [color('ffffff'), color('dfeaf7'), color('b5c9e8')],
} as const

export type GroundKind = keyof typeof GLOBE.land

export const channels = (value: Color): [number, number, number, number] =>
  [value & 0xff, (value >>> 8) & 0xff, (value >>> 16) & 0xff, value >>> 24]

/** Straight interpolation between two opaque colours, `t` from 0 to 1. */
export function mix(from: Color, to: Color, t: number): Color {
  const r1 = from & 0xff
  const g1 = (from >>> 8) & 0xff
  const b1 = (from >>> 16) & 0xff
  const a1 = from >>> 24
  const r = Math.round(r1 + ((to & 0xff) - r1) * t)
  const g = Math.round(g1 + (((to >>> 8) & 0xff) - g1) * t)
  const b = Math.round(b1 + (((to >>> 16) & 0xff) - b1) * t)
  const a = Math.round(a1 + ((to >>> 24) - a1) * t)
  return ((a << 24) | (b << 16) | (g << 8) | r) >>> 0
}
