import { CONSTELLATIONS, type Constellation } from '../../../domain/world/constellations'
import type { At } from '../../../domain/world/land'
import { hash2, noise2 } from '../../../domain/world/noise'
import { planetsAt, type PlanetId } from '../../../domain/world/planets'
import { STARS, type Star } from '../../../domain/world/stars'
import { moonOverhead, skyTime, sunOverhead } from '../../../domain/world/sun'
import { GLOBE, color, mix, type Color } from './palette'

/** What is around the world: the real stars, where they really stand at the moment that is looked at, the
 * Milky Way, the planets among them, the moon in its phase, and the sun. All of them are so far away that they
 * do not move when one goes around the world, so turning the world is what turns the sky behind it. */

const RAD = Math.PI / 180
const BAYER = Float64Array.from([0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5], value => (value + 0.5) / 16 - 0.5)
/** The glow of the Milky Way is worked out for the corners of squares of so many pixels, and passes from one to the next. */
const BLOCK = 8

/** How bright the Milky Way is at each degree of the sky, from right ascension and declination. */
const GLOW = (() => {
  const map = new Uint8Array(360 * 181)
  const [pole, up, north] = [192.85948 * RAD, 27.12825 * RAD, 122.93192]
  for (let row = 0; row <= 180; row += 1) for (let turn = 0; turn < 360; turn += 1) {
    const [a, d] = [turn * RAD - pole, (90 - row) * RAD]
    const b = Math.asin(Math.sin(d) * Math.sin(up) + Math.cos(d) * Math.cos(up) * Math.cos(a)) / RAD
    const l = ((north - Math.atan2(Math.cos(d) * Math.sin(a), Math.sin(d) * Math.cos(up) - Math.cos(d) * Math.sin(up) * Math.cos(a)) / RAD) % 360 + 540) % 360 - 180
    const heart = Math.exp(-((l / 34) ** 2))
    let light = Math.exp(-((Math.abs(b) / (8 + 9 * heart)) ** 1.35)) * (0.5 + 0.5 * Math.exp(-((l / 70) ** 2)))
    // Dust lies in front of the brightest part of it.
    light -= 0.42 * Math.exp(-(((b - 1.5) / 3) ** 2)) * Math.exp(-(((l - 28) / 42) ** 2))
    light += (noise2(turn / 7, row / 7, 91) - 0.5) * 0.34 * Math.min(1, light * 2.2)
    // The two small galaxies that travel with ours, over the far south.
    for (const [ra, dec, wide, much] of [[80.9, -69.8, 4.6, 0.75], [13.2, -72.8, 2.6, 0.6]]) { const away = Math.hypot((turned(turn - ra)) * Math.cos(d), 90 - row - dec) / wide; if (away < 1.6) light = Math.max(light, much * Math.exp(-away * away)) }
    map[row * 360 + turn] = Math.max(0, Math.min(255, Math.round(light * 255)))
  }
  return map
})()
function turned(degrees: number): number { return ((degrees + 540) % 360 + 360) % 360 - 180 }

/** Space, from its darkest part to the heart of the Milky Way. */
const DEPTH = Uint32Array.from([GLOBE.space, mix(GLOBE.space, GLOBE.spaceGlow, 0.55), GLOBE.spaceGlow, color('29316b'), color('3b4384'), color('57599a')])
const TINTS: readonly (readonly [number, Color])[] = [[0, color('b9cdff')], [0.3, color('eef2ff')], [0.6, color('fff7e2')], [1, color('ffe9b8')], [1.4, color('ffd29a')], [9, color('ffb588')]]
const tintOf = ({ tint }: Star) => TINTS.find(([to]) => tint < to)![1]
const MOON = [color('f4f0dc'), color('cfcbb8'), color('3a3f63')]
const SUN = [color('fffbe0'), color('ffe48a'), color('ffc24a'), color('c9803c')]

/** How the planets look from here: how bright they are decides how large they are drawn, in pixels from the middle to the
 * edge, and Saturn has its rings. */
const PLANETS: Readonly<Record<PlanetId, { tone: Color; dark: Color; size: number }>> = {
  mercury: { tone: color('d8c6b2'), dark: color('9c8a7c'), size: 2.3 },
  venus: { tone: color('fff6d2'), dark: color('ecd79a'), size: 4.6 },
  mars: { tone: color('ff9a68'), dark: color('c9583a'), size: 3.6 },
  jupiter: { tone: color('f8e3bd'), dark: color('c99a70'), size: 5.4 },
  saturn: { tone: color('f6dc9c'), dark: color('c4a05c'), size: 4 },
  uranus: { tone: color('b4f0ec'), dark: color('72bcc4'), size: 2.8 },
  neptune: { tone: color('8fb4ff'), dark: color('5072d8'), size: 2.8 },
}
/** The light of a star around its middle, by how bright it is: how much of it there is so many pixels away, straight
 * across and slantwise. The brightest have arms. */
const SHINES: readonly { least: number; across: readonly number[]; slant: number }[] = [
  { least: 0.6, across: [1, 0.95, 0.8, 0.5, 0.25], slant: 0.7 },
  { least: 1.7, across: [1, 0.85, 0.5, 0.2], slant: 0.4 },
  { least: 2.8, across: [1, 0.55], slant: 0.15 },
  { least: 3.8, across: [0.95, 0.25], slant: 0 },
  { least: 4.8, across: [0.8], slant: 0 },
  { least: 99, across: [0.5], slant: 0 },
]
const JOINED = color('7f97ea')

type Way = readonly [number, number, number]
const wayOf = ({ x, y, z }: { x: number; y: number; z: number }): Way => [x, y, z]
const dot = (a: Way, b: Way) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const toward = ({ lat, lon }: At): Way => [Math.cos(lat * RAD) * Math.cos(lon * RAD), Math.cos(lat * RAD) * Math.sin(lon * RAD), Math.sin(lat * RAD)]

/** Where the eye is, what time it is there, and where in the picture the world hangs. `focal` is how many pixels one
 * radian is wide. */
export interface Outlook { eye: At; at: Date; cx: number; cy: number; focal: number }
type Spot = readonly [x: number, y: number]

/** Finds where in the picture something in the sky is seen, or null if it is behind whoever looks. `over` is asked for
 * what is known by the place on Earth that it stands over, and `among` for what is known by its place among the stars. */
function through({ eye: { lat, lon }, at, cx, cy, focal }: Outlook) {
  const [s, c, sl, cl] = [Math.sin(lat * RAD), Math.cos(lat * RAD), Math.sin(lon * RAD), Math.cos(lon * RAD)]
  // From the middle of the Earth outward: to the right of the picture, up, and away from the eye.
  const right: Way = [-sl, cl, 0], up: Way = [-s * cl, -s * sl, c], away: Way = [-c * cl, -c * sl, -s]
  const over = (way: Way): Spot | null => {
    const back = dot(way, away)
    return back > 0.12 ? [cx + dot(way, right) / back * focal, cy - dot(way, up) / back * focal] : null
  }
  const turn = skyTime(at)
  const [cos, sin] = [Math.cos(turn * RAD), Math.sin(turn * RAD)]
  // The Earth has turned under the sky.
  return { right, up, away, turn, over, among: ([x, y, z]: Way) => over([x * cos + y * sin, y * cos - x * sin, z]) }
}

/** What there is to see of the sky. */
export interface SkyShows { stars: boolean; planets: boolean; constellations: boolean }
/** Something in the sky that has a name, and where in the picture it is. */
export type Named = { x: number; y: number; weight: number } & ({ kind: 'planet'; id: PlanetId } | { kind: 'star'; name: string } | { kind: 'figure'; id: string; names: Constellation['names'] })

/** The middle of each constellation, for its name. */
const FIGURES = CONSTELLATIONS.map(({ id, names, lines }) => {
  const stars = [...new Set(lines.flat())]
  const sum = [0, 1, 2].map(axis => stars.reduce((all, star) => all + wayOf(STARS[star])[axis], 0))
  const long = Math.hypot(...sum)
  return { id, names, stars, middle: [sum[0] / long, sum[1] / long, sum[2] / long] as Way }
})

/** The stars that a line leads to. */
const JOINING: ReadonlySet<number> = new Set(CONSTELLATIONS.flatMap(({ lines }) => lines.flat()))

export class Heavens {
  private data = new Uint32Array(0)
  private last = ''
  /** Whether the last picture that was asked for was another one than the one before. */
  changed = false

  get bytes(): number { return this.data.byteLength }
  rest(): void { this.data = new Uint32Array(0); this.last = '' }

  /** The sky around the world, in the pixels of the picture. The same picture is given again until something moves.
   * `behind` is how far the world reaches from its middle: nobody sees what is behind it. */
  paint({ width, height, clock, shows, behind, ...outlook }: Outlook & { width: number; height: number; clock: number; shows: SkyShows; behind: number }): Uint32Array {
    const { eye, at, cx, cy, focal } = outlook
    const beat = Math.floor(clock * 3)
    const key = `${eye.lat.toFixed(2)} ${eye.lon.toFixed(2)} ${Math.floor(at.getTime() / 60_000)} ${width} ${height} ${cx.toFixed(1)} ${cy.toFixed(1)} ${focal.toFixed(1)} ${behind.toFixed(0)} ${beat} ${shows.stars} ${shows.planets} ${shows.constellations}`
    this.changed = key !== this.last
    if (!this.changed) return this.data
    this.last = key
    if (this.data.length !== width * height) this.data = new Uint32Array(width * height)
    const { data } = this
    const { right, up, away, turn, over, among } = through(outlook), hidden = Math.max(0, behind - BLOCK) ** 2
    if (!shows.stars) data.fill(DEPTH[0])
    else {
      const across = Math.ceil(width / BLOCK) + 1, down = Math.ceil(height / BLOCK) + 1
      const corner = (i: number, j: number) => {
        const a = (i * BLOCK - cx) / focal, b = (cy - j * BLOCK) / focal
        const vx = away[0] + right[0] * a + up[0] * b, vy = away[1] + right[1] * a + up[1] * b, vz = away[2] + right[2] * a + up[2] * b
        const dec = 90 - Math.asin(vz / Math.sqrt(vx * vx + vy * vy + vz * vz)) / RAD, ra = ((Math.atan2(vy, vx) / RAD + turn) % 360 + 360) % 360
        const row = Math.min(179, Math.floor(dec)), column = Math.floor(ra), next = (column + 1) % 360, u = ra - column, v = dec - row
        return ((GLOW[row * 360 + column] * (1 - u) + GLOW[row * 360 + next] * u) * (1 - v) + (GLOW[row * 360 + 360 + column] * (1 - u) + GLOW[row * 360 + 360 + next] * u) * v) / 255 * (DEPTH.length - 1) + 0.5
      }
      let over = Float32Array.from({ length: across }, (_, i) => corner(i, 0))
      for (let j = 0; j < down - 1; j += 1) {
        const under = Float32Array.from({ length: across }, (_, i) => corner(i, j + 1)), low = Math.min(height, (j + 1) * BLOCK)
        for (let i = 0; i < across - 1; i += 1) {
          if (((i + 0.5) * BLOCK - cx) ** 2 + ((j + 0.5) * BLOCK - cy) ** 2 < hidden) continue
          const end = Math.min(width, (i + 1) * BLOCK)
          for (let py = j * BLOCK; py < low; py += 1) {
            const v = (py - j * BLOCK) / BLOCK, step = ((over[i + 1] - over[i]) * (1 - v) + (under[i + 1] - under[i]) * v) / BLOCK
            let light = over[i] * (1 - v) + under[i] * v
            for (let px = i * BLOCK; px < end; px += 1, light += step) data[py * width + px] = DEPTH[(light + BAYER[(py & 3) * 4 + (px & 3)] * 0.9) | 0]
          }
        }
        over = under
      }
    }
    const put = (x: number, y: number, tone: Color, much = 1) => { if (x >= 0 && y >= 0 && x < width && y < height) data[y * width + x] = much < 1 ? mix(data[y * width + x], tone, much) : tone }
    const near = (spot: Spot | null, room: number): Spot | null => spot && spot[0] > -room && spot[1] > -room && spot[0] < width + room && spot[1] < height + room ? [Math.floor(spot[0]), Math.floor(spot[1])] : null

    if (shows.constellations) for (const { lines } of CONSTELLATIONS) for (const line of lines) {
      const ends = line.map(star => near(among(wayOf(STARS[star])), 400))
      for (let nth = 1; nth < ends.length; nth += 1) {
        const [from, to] = [ends[nth - 1], ends[nth]]
        if (!from || !to) continue
        // It begins and ends a little before the star.
        const long = Math.hypot(to[0] - from[0], to[1] - from[1]), steps = Math.max(Math.abs(to[0] - from[0]), Math.abs(to[1] - from[1]))
        for (let step = 0; step <= steps; step += 1) { const far = step / steps * long; if (far > 6 && far < long - 6) put(Math.round(from[0] + (to[0] - from[0]) * step / steps), Math.round(from[1] + (to[1] - from[1]) * step / steps), JOINED, 0.55) }
      }
    }

    if (shows.stars || shows.constellations) STARS.forEach((star, nth) => {
      // Without the others, only those that belong to a figure.
      if (!shows.stars && !JOINING.has(nth)) return
      const found = near(among(wayOf(star)), 5)
      if (!found) return
      const [x, y] = found
      if ((x - cx) ** 2 + (y - cy) ** 2 < hidden) return
      const tone = tintOf(star), shines = star.bright < 3 && hash2(nth, beat, 13) > 0.8 ? 0.75 : 1
      const { across, slant } = SHINES.find(({ least }) => star.bright < least)!
      put(x, y, star.bright < 1.7 ? GLOBE.starBright : tone, across[0])
      for (let far = 1; far < across.length; far += 1) for (const [dx, dy] of [[far, 0], [-far, 0], [0, far], [0, -far]]) put(x + dx, y + dy, far === 1 && star.bright < 0.6 ? GLOBE.starBright : tone, across[far] * shines)
      if (slant > 0) for (const [dx, dy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) put(x + dx, y + dy, tone, slant * shines)
    })

    const sun = toward(sunOverhead(at))
    const shone = near(over(sun), 48)
    if (shone) for (let dy = -44; dy <= 44; dy += 1) for (let dx = -44; dx <= 44; dx += 1) {
      const far = Math.hypot(dx, dy)
      const ray = far < 44 && (Math.abs(dx) < 2 || Math.abs(dy) < 2 || Math.abs(Math.abs(dx) - Math.abs(dy)) < 2) ? 1.6 : 0
      const dots = BAYER[((shone[1] + dy) & 3) * 4 + ((shone[0] + dx) & 3)]
      if (far < 12.4) put(shone[0] + dx, shone[1] + dy, SUN[far < 8 ? 0 : 1])
      else if (far + dots * 10 < 20 + ray * 6) put(shone[0] + dx, shone[1] + dy, SUN[2], 0.8)
      else if (far + dots * 18 < 30 + ray * 8) put(shone[0] + dx, shone[1] + dy, SUN[3], 0.5)
    }
    if (shows.planets) for (const planet of planetsAt(at)) {
      const seen = near(among(wayOf(planet)), 20)
      if (!seen) continue
      const { tone, dark, size } = PLANETS[planet.id], [x, y] = seen, wide = Math.ceil(size)
      // It does not twinkle, and has a little light around it.
      for (let dy = -wide - 4; dy <= wide + 4; dy += 1) for (let dx = -wide - 4; dx <= wide + 4; dx += 1) {
        const far = Math.hypot(dx, dy)
        if (far <= size) put(x + dx, y + dy, dx + dy > size * 0.7 || (planet.id === 'jupiter' && (dy === 1 || dy === 2 || dy === -2)) ? dark : tone)
        else if (far <= size + 3.2) put(x + dx, y + dy, tone, 0.2)
      }
      if (planet.id === 'saturn') for (let dx = -10; dx <= 10; dx += 1) { const rise = Math.round(-dx * 0.34); for (const down of [0, 1]) if (Math.abs(dx) > 4 || dx < 0) put(x + dx, y + rise + down, down ? dark : tone, 0.95) }
    }
    const moon = toward(moonOverhead(at))
    const risen = near(over(moon), 40)
    if (risen) {
      // Lit from where the sun is, seen from here.
      const lit: Way = [dot(sun, right), dot(sun, up), -dot(sun, away)]
      const size = Math.max(8, focal * 0.0145)
      for (let dy = -Math.ceil(size); dy <= size; dy += 1) for (let dx = -Math.ceil(size); dx <= size; dx += 1) {
        const [u, v] = [dx / size, -dy / size]
        const flat = u * u + v * v
        if (flat > 1) continue
        const face = u * lit[0] + v * lit[1] + Math.sqrt(1 - flat) * lit[2]
        put(risen[0] + dx, risen[1] + dy, face > 0.02 ? noise2(u * 2.3 + 5, v * 2.3 + 5, 17) > 0.6 ? MOON[1] : MOON[0] : MOON[2])
      }
    }
    return data
  }
}

/** Everything with a name that is shown, what matters most first, and where in the picture it is. */
export function namedIn(outlook: Outlook, shows: SkyShows): Named[] {
  const { among } = through(outlook)
  const found: Named[] = []
  const add = (way: Way, weight: number, what: { kind: 'planet'; id: PlanetId } | { kind: 'star'; name: string } | { kind: 'figure'; id: string; names: Constellation['names'] }) => { const spot = among(way); if (spot) found.push({ x: spot[0], y: spot[1], weight, ...what }) }
  if (shows.planets) for (const planet of planetsAt(outlook.at)) add(wayOf(planet), 100, { kind: 'planet', id: planet.id })
  if (shows.constellations) for (const { id, names, stars, middle } of FIGURES) add(middle, 20 + stars.length, { kind: 'figure', id, names })
  if (shows.stars) for (const star of STARS) if (star.name) add(wayOf(star), 10 - star.bright, { kind: 'star', name: star.name })
  return found.sort((a, b) => b.weight - a.weight)
}

/** What is meant by a spot of the picture: the nearest thing with a name, or the figure that the star there belongs to. */
export function pointedAt(outlook: Outlook, shows: SkyShows, px: number, py: number, reach: number): Named | null {
  let best: Named | null = null, least = reach
  for (const thing of namedIn(outlook, { ...shows, constellations: false })) { const far = Math.hypot(thing.x - px, thing.y - py); if (far < least) { least = far; best = thing } }
  if (best || !shows.constellations) return best
  const { among } = through(outlook)
  for (const { id, names, stars } of FIGURES) for (const star of stars) {
    const spot = among(wayOf(STARS[star])), far = spot ? Math.hypot(spot[0] - px, spot[1] - py) : Infinity
    if (far < least) { least = far; best = { kind: 'figure', id, names, x: px, y: py, weight: 0 } }
  }
  return best
}
