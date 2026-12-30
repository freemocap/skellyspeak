import { expect, it } from 'vitest'
import { worldCatalog } from '../../../../tests/fixtures/world'
import { kmTo, KM } from '../../../domain/world/land'
import type { CitySize } from '../art/cityscape'
import { moveApart } from './apart'
import { placesIn } from './kept-land'
import { projectOverlandWorld } from './project'
import { whereIs } from './state'

const place = (lat: number, lon: number, size: CitySize) => ({ lat, lon, size })

it('leaves everything where it is that has room', () => {
  const places = [place(31.2, 121.5, 5), place(48.86, 2.35, 5), place(-33.9, 151.2, 3), place(0, 179.9, 2), place(0, -170, 2)]
  expect(moveApart(places)).toEqual(places)
})

it('lets the smaller make room for the larger, and never by far', () => {
  // The mouth of the Pearl River: one of the most crowded places there are.
  const crowd = [place(23.13, 113.26, 5), place(22.54, 114.06, 5), place(22.32, 114.17, 4), place(23.02, 113.75, 4), place(22.52, 113.38, 2), place(22.27, 113.57, 2), place(23.02, 113.12, 3)]
  const drawn = moveApart(crowd)
  expect(drawn[0]).toEqual(crowd[0])
  drawn.forEach((one, nth) => {
    expect(one.size).toBeLessThanOrEqual(crowd[nth].size)
    expect(kmTo(one, crowd[nth])).toBeLessThan(6.2 * KM)
  })
  // No two of them stand in one spot.
  drawn.forEach((one, nth) => drawn.slice(nth + 1).forEach(other => expect(kmTo(one, other)).toBeGreaterThan(KM)))
})

it('moves nothing when somebody hears of places', () => {
  const [now, all] = [new Date('2026-06-21T18:00:00Z'), worldCatalog.places]
  const about = (known: typeof all) => projectOverlandWorld(all, worldCatalog.regions.regions, {
    paceDays: 7, rings: [],
    places: known.map(({ id, name, lat, lon, kind, icon, knownFor, who, landing }) => ({ id, name, lat, lon, kind, icon, knownFor, who, landing, gives: '', tale: null, status: 'caught', free: false, heart: false, order: 0, reachKm: 0, done: 0, castTotal: 0, languages: [], told: null, range: null, lostAt: null, villageId: null })),
  }, now)
  const before = about([]), after = about(all.filter((_, nth) => nth % 7 === 3).reverse())
  expect(after.spots[0].place.id).not.toBe(before.spots[0].place.id)
  for (const { place } of after.spots) expect(place).toMatchObject({ lat: before.get(place.id)!.place.lat, lon: before.get(place.id)!.place.lon })
  expect(placesIn(after.spots)).toBe(placesIn(before.spots))
})

it('keeps in mind where a place really is, for its land, its light and its languages', () => {
  const world = projectOverlandWorld(worldCatalog.places, worldCatalog.regions.regions, { paceDays: 7, rings: [], places: [] }, new Date('2026-06-21T18:00:00Z'))
  const moved = world.spots.filter(({ place }) => place.truly)
  expect(moved.length).toBeGreaterThan(10)
  const known = new Map(worldCatalog.places.map(entry => [entry.id, entry]))
  for (const { place } of world.spots) {
    const { lat, lon } = known.get(place.id)!
    expect(whereIs(place)).toMatchObject({ lat, lon })
  }
})
