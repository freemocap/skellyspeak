import { describe, expect, it } from 'vitest'
import { worldCatalog } from '../../../tests/fixtures/world'
import { LAND_KINDS, buildAtlas, cellFor, isLand, surveying } from './atlas'
import { paced } from './work'

const atlas = buildAtlas()
const kindAt = (lat: number, lon: number) => LAND_KINDS[atlas.ground[cellFor(atlas, lat, lon)] - 1] ?? 'water'

/** Inland enough that a cartoon coast still has them on dry land. */
const CITIES = {
  Delhi: [28.6, 77.2], Moscow: [55.75, 37.6], Cairo: [30, 31.1], Nairobi: [-1.3, 36.8], Lagos: [6.8, 3.5], Worcester: [-33.5, 19.5], Brasilia: [-15.8, -47.9],
  Lima: [-12, -76.5], Bogota: [4.7, -74.1], Chicago: [41.7, -88.4], Denver: [39.7, -105], Madrid: [40.4, -3.7], Paris: [48.9, 2.3], Berlin: [52.5, 13.4],
  Rome: [42, 12.8], Athens: [38.2, 23.4], Bursa: [40.2, 29.1], Tehran: [35.7, 51.4], Beijing: [40, 116.2], Seoul: [37.5, 127.3], Hanoi: [21, 105.7],
  Bangkok: [14, 100.7], Manila: [15, 120.9], Katoomba: [-33.7, 150.3], Hamilton: [-37.8, 175.3], Thingvellir: [64.3, -21.1], Anchorage: [61.6, -149],
} as const
const SEAS = {
  Atlantic: [30, -40], Pacific: [0, -140], Indian: [-15, 80], Biscay: [45, -5], North: [56, 3], Baltic: [56, 18.8], Black: [43.3, 34], Caspian: [42, 50.8],
  Red: [22, 37.8], Gulf: [27, 51], Balearic: [39.5, 5.5], Levantine: [34, 28], Adriatic: [43, 15.2], Bengal: [15, 88], Arabian: [15, 65], SouthChina: [13, 114],
  Japan: [40, 134.5], Yellow: [36, 123.5], Okhotsk: [55, 149], Hudson: [59, -86], Mexico: [25, -90], Caribbean: [15, -75], Tasman: [-38, 160], Channel: [50.1, -1],
  Irish: [53.8, -5], California: [27.5, -111.5], Davis: [65, -58], Bering: [60, -178],
} as const

describe('the map of the world', () => {
  it.each(Object.entries(CITIES))('has %s on land', (_, [lat, lon]) => expect(isLand(atlas, lat, lon)).toBe(true))
  it.each(Object.entries(SEAS))('has open water in the middle of the sea: %s', (_, [lat, lon]) => expect(isLand(atlas, lat, lon)).toBe(false))

  it('has ground under every place a village can be founded', () => {
    // Harbours stand right on the shore, so a step either way will do.
    for (const { id, coordinates: { lat, lon } } of worldCatalog.regions.regions)
      expect([[0, 0], [0.6, 0], [-0.6, 0], [0, 0.6], [0, -0.6]].some(([north, east]) => isLand(atlas, lat + north, lon + east)), id).toBe(true)
  })

  it('puts the right country in the right place', () => {
    expect(kindAt(23, 12)).toBe('desert')
    expect(kindAt(-5, -62)).toBe('jungle')
    expect(kindAt(72, -40)).toBe('ice')
    expect(kindAt(-80, 20)).toBe('ice')
    expect(['snowcap', 'rock']).toContain(kindAt(28.5, 85))
    expect(['taiga', 'tundra']).toContain(kindAt(64, 105))
  })

  it('knows how far out to sea a stretch of water is', () => {
    const offshore = (lat: number, lon: number) => atlas.offshore[cellFor(atlas, lat, lon)]
    expect(offshore(40.4, -3.7)).toBe(0)
    expect(offshore(0, -150)).toBeGreaterThan(offshore(15, -75))
    expect(offshore(15, -75)).toBeGreaterThan(0)
  })

  it('comes out the same drawn a little at a time as all at once', async () => {
    let turns = 0
    await expect(paced(surveying(180, 90), async () => { turns += 1 }, 0)).resolves.toEqual(buildAtlas(180, 90))
    expect(turns).toBeGreaterThan(5)
  })
})
