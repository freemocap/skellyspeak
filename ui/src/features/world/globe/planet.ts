import { LAND_KINDS, cellFor, type Atlas } from '../../../domain/world/atlas'
import { hash2, noise3, sequence } from '../../../domain/world/noise'
import { GROWN, overgrowth, overrun, type Clearing } from '../../../domain/world/overgrowth'
import { GLOBE, RAMPS, color, mix, type Color } from '../art/palette'
import type { Sprite } from '../art/pixels'

/** Paints the planet pixel by pixel into a small buffer: ground, sea, weather,
 * daylight and the lit cities of the night side. Everything here is a pure function
 * of the view and the clock, so a frame can be rendered and checked anywhere. */

export interface PlanetView {
  /** The place in the middle of the disc. */
  lat: number
  lon: number
  /** Radius in art pixels, and where the middle sits in the buffer. */
  radius: number
  cx: number
  cy: number
}

export interface Weather { width: number; height: number; cover: Uint8Array }

const RAD = Math.PI / 180
const TAU = Math.PI * 2
const OCEAN = 6
/** What the brambles look like from orbit, in the order of what is on the land. */
const OVERGROWN: readonly Color[] = [RAMPS.bramble[0], RAMPS.bramble[1], RAMPS.bramble[3], RAMPS.leaf[3], RAMPS.pink[4]]
/** Tones the ground is looked up in: every ocean depth, three per land kind, and the brambles. */
const TONES: readonly Color[] = [...GLOBE.ocean, ...LAND_KINDS.flatMap(kind => GLOBE.land[kind].map(tone => color(tone))), ...OVERGROWN]
const BRAMBLE = OCEAN + LAND_KINDS.length * 3
const NIGHT = color('0f1746')
const DUSK = color('d9715a')

/** Each daylight step from midnight to noon, precomputed for every tone. */
const LIGHT_STEPS = 6
const LIT: readonly Uint32Array[] = Array.from({ length: LIGHT_STEPS }, (_, step) => Uint32Array.from(TONES, tone => {
  if (step === 0) return mix(tone, NIGHT, 0.7)
  if (step === 1) return mix(mix(tone, NIGHT, 0.56), DUSK, 0.05)
  if (step === 2) return mix(mix(tone, NIGHT, 0.34), DUSK, 0.16)
  if (step === 3) return mix(mix(tone, NIGHT, 0.12), DUSK, 0.12)
  if (step === 4) return tone
  return mix(tone, color('fff6d8'), 0.1)
}))
const CLOUDS: readonly Uint32Array[] = Array.from({ length: LIGHT_STEPS }, (_, step) => Uint32Array.from(GLOBE.cloud, tone =>
  step === 0 ? mix(tone, NIGHT, 0.68) : step === 1 ? mix(tone, NIGHT, 0.54) : step === 2 ? mix(mix(tone, NIGHT, 0.26), DUSK, 0.3) : step === 3 ? mix(tone, DUSK, 0.2) : tone))

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(value => (value + 0.5) / 16 - 0.5)

export function brewWeather(seed: number, width = 480, height = 240): Weather {
  const cover = new Uint8Array(width * height)
  for (let y = 0; y < height; y += 1) {
    const lat = (90 - ((y + 0.5) / height) * 180) * RAD
    const level = Math.cos(lat)
    for (let x = 0; x < width; x += 1) {
      const turn = ((x + 0.5) / width) * Math.PI * 2
      const [sx, sy, sz] = [Math.cos(turn) * level * 5 + 20, Math.sin(lat) * 9 + 20, Math.sin(turn) * level * 5 + 20]
      const bank = noise3(sx, sy, sz, seed) * 0.56 + noise3(sx * 2.6, sy * 2.2, sz * 2.6, seed + 1) * 0.3 + noise3(sx * 6, sy * 5, sz * 6, seed + 2) * 0.14
      // Belts of cloud over the tropics and the temperate storm tracks.
      const belt = 0.045 * Math.cos(lat * 6)
      const thick = bank + belt
      cover[y * width + x] = thick > 0.68 ? 3 : thick > 0.635 ? 2 : thick > 0.6 ? 1 : 0
    }
  }
  return { width, height, cover }
}

/** Big cities glow at night: latitude, longitude and size. */
const CITIES: readonly (readonly [number, number, number])[] = [
  [40.7, -74, 3], [42.3, -71, 1], [41.9, -87.6, 2], [34, -118.2, 3], [37.7, -122.3, 2], [29.8, -95.4, 2], [33.7, -84.4, 1], [25.8, -80.2, 1],
  [43.7, -79.4, 1], [45.5, -73.6, 1], [47.6, -122.3, 1], [19.4, -99.1, 3], [20.7, -103.3, 1], [23.1, -82.4, 1], [14.6, -90.5, 1], [4.7, -74.1, 2],
  [10.5, -66.9, 1], [-12, -77, 2], [-33.4, -70.7, 2], [-34.6, -58.4, 3], [-23.5, -46.6, 3], [-22.9, -43.2, 2], [-13, -38.5, 1], [-8, -34.9, 1],
  [51.5, -0.1, 3], [48.9, 2.3, 3], [40.4, -3.7, 2], [41.4, 2.2, 1], [38.7, -9.1, 1], [52.4, 4.9, 2], [52.5, 13.4, 2], [48.1, 11.6, 1], [45.5, 9.2, 2],
  [41.9, 12.5, 2], [48.2, 16.4, 1], [52.2, 21, 1], [50.4, 30.5, 1], [55.8, 37.6, 3], [59.9, 30.3, 1], [59.3, 18, 1], [55.7, 12.6, 1], [53.3, -6.3, 1],
  [37.9, 23.7, 1], [41, 29, 3], [39.9, 32.9, 1], [30, 31.2, 3], [33.6, -7.6, 1], [36.8, 3.1, 1], [6.5, 3.4, 3], [5.6, -0.2, 1], [-1.3, 36.8, 1],
  [-26.2, 28, 2], [-33.9, 18.5, 1], [9, 38.7, 1], [35.7, 51.4, 2], [33.3, 44.4, 1], [24.7, 46.7, 1], [25.2, 55.3, 2], [24.9, 67, 2], [31.5, 74.3, 2],
  [28.6, 77.2, 3], [19.1, 72.9, 3], [13, 77.6, 2], [13.1, 80.3, 1], [22.6, 88.4, 2], [23.8, 90.4, 2], [13.8, 100.5, 2], [21, 105.8, 1], [10.8, 106.7, 2],
  [3.1, 101.7, 1], [1.4, 103.8, 2], [-6.2, 106.8, 3], [-7.3, 112.7, 1], [14.6, 121, 2], [22.3, 114.2, 3], [23.1, 113.3, 2], [31.2, 121.5, 3], [30.6, 104.1, 2],
  [39.9, 116.4, 3], [37.6, 127, 3], [35.2, 129.1, 1], [35.7, 139.7, 3], [34.7, 135.5, 2], [25, 121.5, 1], [-33.9, 151.2, 2], [-37.8, 145, 2], [-27.5, 153, 1], [-36.8, 174.8, 1],
]

function lightCities(atlas: Atlas): Uint8Array {
  const lights = new Uint8Array(atlas.width * atlas.height)
  CITIES.forEach(([lat, lon, size], index) => {
    const random = sequence(index * 71 + 5)
    const x = ((lon + 180) / 360) * atlas.width
    const y = ((90 - lat) / 180) * atlas.height
    for (let spark = 0; spark < 3 + size * 5; spark += 1) {
      const reach = (random() ** 1.6) * (1.2 + size * 1.5)
      const turn = random() * Math.PI * 2
      const at = Math.round(y + Math.sin(turn) * reach) * atlas.width + (Math.round(x + Math.cos(turn) * reach) + atlas.width) % atlas.width
      if (atlas.ground[at]) lights[at] = spark < 1 + size ? 2 : Math.max(lights[at], 1)
    }
  })
  return lights
}

/** Space behind the planet: two dithered blues and a field of stars. It repeats from
 * side to side, so it can slide past while the planet turns. */
export function paintSpace(width: number, height: number, seed: number): Sprite {
  const data = new Uint32Array(width * height)
  const round = width / TAU
  const across = Array.from({ length: width }, (_, x) => [Math.cos((x / width) * TAU) * round + 900, Math.sin((x / width) * TAU) * round + 900])
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
    const [u, v] = across[x]
    const haze = noise3(u / 90, y / 60 + 7, v / 90, seed) * 0.7 + noise3(u / 34, y / 24, v / 34, seed + 1) * 0.3 + BAYER[(y & 3) * 4 + (x & 3)] * 0.05
    data[y * width + x] = haze > 0.62 ? GLOBE.spaceGlow : haze > 0.5 ? mix(GLOBE.space, GLOBE.spaceGlow, 0.5) : GLOBE.space
    const star = hash2(x, y, seed + 3)
    if (star > 0.9988) data[y * width + x] = GLOBE.starBright
    else if (star > 0.9966) data[y * width + x] = GLOBE.starMid
    else if (star > 0.993) data[y * width + x] = GLOBE.starDim
  }
  return { width, height, data }
}

/** atan2 to about a tenth of a degree, which is under half an atlas cell. */
function turnOf(y: number, x: number): number {
  const ax = Math.abs(x)
  const ay = Math.abs(y)
  if (ax === 0 && ay === 0) return 0
  const a = Math.min(ax, ay) / Math.max(ax, ay)
  const s = a * a
  let r = ((-0.0464964749 * s + 0.15931422) * s - 0.327622764) * s * a + a
  if (ay > ax) r = Math.PI / 2 - r
  if (x < 0) r = Math.PI - r
  return y < 0 ? -r : r
}

const ROWS = 2048
/** Atlas row for a height on the unit sphere, so no arcsine is needed per pixel. */
const rowTable = (rows: number) => Int32Array.from({ length: ROWS + 1 }, (_, step) => Math.max(0, Math.min(rows - 1, Math.floor((90 - Math.asin((step / ROWS) * 2 - 1) / RAD) / 180 * rows))))

export interface Planet {
  paint: (target: Sprite, view: PlanetView, sun: { lat: number; lon: number }, seconds: number) => void
  /** Leaves the brambles all of the land but these clearings, and tells whether they have a place. */
  overgrow: (clearings: readonly Clearing[]) => (lat: number, lon: number) => boolean
  /** Has them come from one place, as far as they have got by any share of the time it took. */
  overrun: (from: { lat: number; lon: number }) => (share: number) => (lat: number, lon: number) => boolean
}

export function createPlanet(atlas: Atlas, weather: Weather): Planet {
  const lights = lightCities(atlas)
  const rows = rowTable(atlas.height)
  const skyRows = rowTable(weather.height)
  let grown: Uint8Array = new Uint8Array(atlas.width * atlas.height)
  const grow = (kinds: Uint8Array) => {
    grown = kinds
    return (lat: number, lon: number) => { const kind = kinds[cellFor(atlas, lat, lon)]; return kind > GROWN.free && kind <= GROWN.lit }
  }
  return {
    overgrow: clearings => grow(overgrowth(atlas, clearings)),
    overrun(from) {
      const by = overrun(atlas, from)
      return share => grow(by(share))
    },
    paint(target, view, sun, seconds) {
      const { radius, cx, cy } = view
      const { data, width, height } = target
      const sinLat = Math.sin(view.lat * RAD)
      const cosLat = Math.cos(view.lat * RAD)
      const spin = (sun.lon - view.lon) * RAD
      const sunUp = Math.sin(sun.lat * RAD)
      const sunOut = Math.cos(sun.lat * RAD) * Math.cos(spin)
      const light = { x: Math.cos(sun.lat * RAD) * Math.sin(spin), y: sunUp * cosLat - sunOut * sinLat, z: sunUp * sinLat + sunOut * cosLat }
      const drift = seconds * 0.0011
      const home = (view.lon + 180) / 360
      const rim = radius + Math.max(3, radius * 0.05)
      const top = Math.max(0, Math.floor(cy - rim))
      const bottom = Math.min(height - 1, Math.ceil(cy + rim))
      for (let py = top; py <= bottom; py += 1) {
        const y = (cy - py - 0.5) / radius
        const span = rim * rim - (y * radius) ** 2
        if (span <= 0) continue
        const half = Math.sqrt(span)
        const left = Math.max(0, Math.floor(cx - half))
        const right = Math.min(width - 1, Math.ceil(cx + half))
        for (let px = left; px <= right; px += 1) {
          const x = (px + 0.5 - cx) / radius
          const flat = x * x + y * y
          const index = py * width + px
          const dither = BAYER[(py & 3) * 4 + (px & 3)]
          if (flat >= 1) {
            // A thin shell of air, brighter where the sun reaches it.
            const out = (Math.sqrt(flat) - 1) * radius
            const lit = (x * light.x + y * light.y) * 0.8 + 0.42
            const strength = lit * (1 - out / (rim - radius)) + dither * 0.4
            if (strength > 0.12) data[index] = strength > 0.66 ? GLOBE.air[1] : strength > 0.44 ? GLOBE.air[2] : strength > 0.26 ? GLOBE.air[3] : GLOBE.air[4]
            continue
          }
          const z = Math.sqrt(1 - flat)
          const up = y * cosLat + z * sinLat
          const out = z * cosLat - y * sinLat
          const turn = turnOf(x, out) / TAU + home
          const column = Math.floor((turn - Math.floor(turn)) * atlas.width) % atlas.width
          const cell = rows[Math.round((up + 1) * 0.5 * ROWS)] * atlas.width + column
          const day = x * light.x + y * light.y + z * light.z
          const step = Math.max(0, Math.min(LIGHT_STEPS - 1, Math.floor(day * 5.2 + 2.1 + dither * 0.5)))
          const ground = atlas.ground[cell]
          const held = grown[cell]
          let tone: number
          if (held) tone = BRAMBLE + held - 1
          else if (ground) {
            // High slopes facing the sun catch it; plains drift slowly between tones.
            const high = atlas.relief[cell]
            const slope = (high - atlas.relief[cell + 1 < atlas.relief.length ? cell + 1 : cell]) * (light.x > 0 ? 1 : -1)
            tone = OCEAN + (ground - 1) * 3 + (high > 76 ? (slope > 16 ? 0 : slope < -16 ? 2 : 1) : high < 30 ? 0 : high > 47 ? 2 : 1)
          } else {
            const away = atlas.offshore[cell] + dither
            tone = away < 1.6 ? 0 : away < 4 ? 1 : away < 8 ? 2 : away < 17 ? 3 : away < 34 ? 4 : 5
            // The sun's own reflection, broken up by the swell.
            const glint = 2 * day * z - light.z
            if (glint > 0.94 + dither * 0.05 && day > 0.2) tone = Math.max(1, tone - 1)
          }
          const wind = turn + drift
          const skyColumn = Math.floor((wind - Math.floor(wind)) * weather.width) % weather.width
          const skyRow = skyRows[Math.round((up + 1) * 0.5 * ROWS)]
          const cloud = weather.cover[skyRow * weather.width + skyColumn]
          // Clouds are solid puffs with a shaded underside.
          const under = cloud === 1 && weather.cover[Math.max(0, skyRow - 2) * weather.width + skyColumn] > 1
          if (cloud > 1 || under) data[index] = CLOUDS[step][under ? 2 : cloud === 3 ? 0 : 1]
          else {
            const cast = weather.cover[Math.max(0, skyRow - 2) * weather.width + ((skyColumn + 3) % weather.width)] > 1
            data[index] = LIT[cast ? Math.max(0, step - 1) : step][tone]
            // Under the brambles no city is lit.
            if (step < 2 && lights[cell] && !held) data[index] = lights[cell] === 2 || dither > 0 ? GLOBE.cityLight : mix(GLOBE.cityLight, NIGHT, 0.45)
          }
          // Haze gathers towards the edge of the disc.
          if (z < 0.34) {
            const haze = (0.34 - z) * 2.1 * Math.max(0, day * 0.9 + 0.3) + dither * 0.14
            if (haze > 0.1) data[index] = mix(data[index], GLOBE.air[haze > 0.42 ? 0 : 1], Math.min(0.62, haze))
          }
        }
      }
    },
  }
}
