import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { bytesFromPng, decodeRgbPng } from '../../../tools/earth/png'
import { GH, GW, MOST_OFFSHORE, cellAt, offshoreOf, packGlobe, unpackGlobe } from './globe-grid'
import { KINDS, RAD } from './land'
import { decodeOutlines, isRiver, landIn, type Outline } from './outlines'

/// The Earth that comes with the app is the real one. These hold it against what anybody can look up.

const root = resolve(import.meta.dirname, '../../../..')
const file = (path: string) => readFileSync(resolve(root, path))
const packed = decodeRgbPng(file('ui/public/world/land.png')).rgb
const globe = unpackGlobe(packed)
const outlines = decodeOutlines(bytesFromPng(file('ui/public/world/outlines.png')))

const kindAt = (lat: number, lon: number) => { const ground = globe.ground[cellAt(lat, lon)]; return ground ? KINDS[ground - 1] : 'water' }
/** Square kilometers of the coast that goes around a point. */
function areaAround(lat: number, lon: number): number {
  const around = (one: Outline) => {
    let inside = false
    for (let nth = 0, before = one.lon.length - 1; nth < one.lon.length; before = nth, nth += 1) if (one.lat[nth] > lat !== one.lat[before] > lat && lon < (one.lon[before] - one.lon[nth]) * (lat - one.lat[nth]) / (one.lat[before] - one.lat[nth]) + one.lon[nth]) inside = !inside
    return inside
  }
  const { lon: x, lat: y } = outlines.filter(({ kind }) => kind === 0).find(around)!
  let sum = 0
  x.forEach((_, nth) => { const next = (nth + 1) % x.length; sum += ((x[nth] + x[next]) / 2 - x[0]) * (y[next] - y[nth]) * Math.cos((y[nth] + y[next]) / 2 * RAD) })
  return Math.abs(sum) * 111.2 ** 2
}

describe('the Earth', () => {
  it('has islands as large as they are', () => {
    for (const [name, lat, lon, area] of [['Iceland', 65, -18.5, 101_800], ['Great Britain', 52.5, -1.5, 209_300], ['Madagascar', -19, 46.7, 587_000], ['Sri Lanka', 7.5, 80.7, 65_600], ['Cuba', 22, -79, 105_000], ['Tasmania', -42, 146.6, 64_500], ['Honshu', 36.2, 138.5, 227_900]] as const) {
      expect(areaAround(lat, lon) / area, name).toBeGreaterThan(0.96)
      expect(areaAround(lat, lon) / area, name).toBeLessThan(1.05)
    }
  })

  it('has seas, lakes and land where they are', () => {
    const wet = (lat: number, lon: number) => landIn(outlines, { west: lon, north: lat, across: 0.02, down: 0.02, width: 1, height: 1 })[0] < 0.5
    for (const [name, lat, lon] of [['Lake Victoria', -1, 33], ['the Caspian Sea', 42, 51], ['Lake Geneva', 46.45, 6.55], ['the Red Sea', 20, 38.5], ['the Dead Sea', 31.6, 35.48], ['the Øresund', 55.75, 12.75], ['Breiðafjörður', 65.2, -23.2]] as const) expect(wet(lat, lon), name).toBe(true)
    for (const [name, lat, lon] of [['Suez', 30, 32.4], ['Panama', 8.9, -79.8], ['Singapore', 1.36, 103.82], ['Reykjavík', 64.13, -21.85], ['Malta', 35.88, 14.43], ['the South Pole', -89.9, 0]] as const) expect(wet(lat, lon), name).toBe(false)
  })

  it('has deserts, woods, ice and mountains where they are', () => {
    expect([kindAt(23, 10), kindAt(-4, -62), kindAt(64.4, -16.8), kindAt(60, 90), kindAt(48.5, 1.5), kindAt(-80, 60), kindAt(47, 68), kindAt(0, -140)])
      .toEqual(['desert', 'jungle', 'ice', 'taiga', 'temperate', 'ice', 'steppe', 'water'])
    const high = (lat: number, lon: number) => globe.relief[cellAt(lat, lon)] / 255
    expect(high(27.99, 86.92)).toBeGreaterThan(0.7)
    expect(high(46.55, 8)).toBeGreaterThan(0.6)
    expect(high(52.3, 5.5)).toBeLessThan(0.2)
  })

  it('says how far out at sea one is as the crow flies, all the way around', () => {
    const islands = [[0, 0], [60, 90], [-30, 179.9]] as const, land = new Uint8Array(GW * GH)
    for (const [lat, lon] of islands) land[cellAt(lat, lon)] = 1
    const far = offshoreOf(land), away = (lat: number, lon: number, down: number, right: number) => far[cellAt(lat + down * 0.15, lon + right * 0.15)]
    // The same in every direction, where the straight way of a king on a chessboard would say 20 for the last one.
    expect([away(0, 0, 0, 0), away(0, 0, 20, 0), away(0, 0, 0, 20), away(0, 0, 20, 20)]).toEqual([0, 20, 20, 28])
    // Halfway to the pole a degree to the east is only half as far.
    expect(Math.abs(away(60, 90, -20, 0) - 20)).toBeLessThanOrEqual(1)
    expect(away(60, 90, 0, 20)).toBe(10)
    // The world has no edge.
    expect(far[cellAt(-30, -178.6)]).toBeLessThan(11)
    expect(far[cellAt(-60, -90)]).toBe(MOST_OFFSHORE)
    // It is what comes with the app.
    const known = offshoreOf(Uint8Array.from(globe.ground, kind => kind ? 1 : 0))
    expect(Buffer.from(known).equals(Buffer.from(globe.offshore))).toBe(true)
  }, 20_000)

  it('has its rivers', () => {
    // The Nile at Khartoum, the Amazon at Manaus, the Danube at Budapest, the Mekong at Phnom Penh.
    for (const [lat, lon] of [[15.7, 32.5], [-3.2, -60], [47.5, 19.05], [11.6, 105]]) {
      const cell = cellAt(lat, lon)
      expect(Math.max(...[-GW - 1, -GW, -GW + 1, -1, 0, 1, GW - 1, GW, GW + 1].map(by => globe.river[cell + by])), `${lat}, ${lon}`).toBeGreaterThan(3)
    }
    expect(outlines.filter(isRiver).length).toBeGreaterThan(1500)
  })

  it('has every place that somebody can go to on dry land', () => {
    const places = [
      ...[...file('content/world/places-by-chance.yaml').toString().matchAll(/^ {2}- \{ id: (\S+), lat: ([-\d.]+), lon: ([-\d.]+)/gm)],
      ...[...file('content/world/cities.yaml').toString().matchAll(/^ {2}- \{ id: ([^,]+),.*? lat: ([-\d.]+), lon: ([-\d.]+)/gm)],
      ...[...file('content/world/places.yaml').toString().matchAll(/^ {2}- id: (\S+)\r?\n(?: {4}(?!lat).*\r?\n)*? {4}lat: ([-\d.]+)\r?\n {4}lon: ([-\d.]+)/gm)],
    ].map(([, id, lat, lon]) => ({ id, lat: Number(lat), lon: Number(lon) }))
    expect(places.length).toBeGreaterThan(7000)
    const areas = outlines.filter(one => !isRiver(one))
    /** On small islands of their own, or right at the edge of the ice, which no map of this scale has. */
    const islets = ['lighthouse', 'taquile', 'aogashima', 'city-tarawa', 'station-vernadsky-station', 'station-syowa-station', 'station-davis']
    // Looked at sheet by sheet: going around Eurasia once for each of thousands of places takes ten seconds.
    const SHEET = 10, FINE = 0.03, SIDE = Math.ceil(SHEET / FINE) + 4
    const sheets = new Map<string, typeof places>()
    for (const place of places) if (!islets.includes(place.id)) {
      const key = `${Math.floor(place.lat / SHEET)},${Math.floor(place.lon / SHEET)}`
      sheets.set(key, [...sheets.get(key) ?? [], place])
    }
    const wet = [...sheets].flatMap(([key, here]) => {
      const [y, x] = key.split(',').map(Number), west = x * SHEET - 2 * FINE, north = (y + 1) * SHEET + 2 * FINE
      const land = landIn(areas.filter(one => one.north > north - SIDE * FINE && one.south < north), { west, north, across: FINE, down: FINE, width: SIDE, height: SIDE })
      return here.filter(({ lat, lon }) => {
        const at = Math.floor((north - lat) / FINE) * SIDE + Math.floor((lon - west) / FINE)
        return Math.max(...[-SIDE - 1, -SIDE, -SIDE + 1, -1, 0, 1, SIDE - 1, SIDE, SIDE + 1].map(by => land[at + by])) < 0.1
      })
    })
    expect(wet.map(({ id }) => id)).toEqual([])
  })

  it('is the same after it has been packed and unpacked', () => {
    expect(packed.length).toBe(GW * GH * 3)
    expect(Buffer.from(packGlobe(globe)).equals(Buffer.from(packed))).toBe(true)
    const rgba = new Uint8ClampedArray(GW * GH * 4)
    for (let i = 0; i < GW * GH; i += 1) { rgba.set(packed.subarray(i * 3, i * 3 + 3), i * 4); rgba[i * 4 + 3] = 255 }
    const again = unpackGlobe(rgba)
    for (const part of ['ground', 'relief', 'offshore', 'river'] as const) expect(Buffer.from(again[part]).equals(Buffer.from(globe[part])), part).toBe(true)
    expect(() => unpackGlobe(new Uint8Array(7))).toThrow('Expected')
  })
})
