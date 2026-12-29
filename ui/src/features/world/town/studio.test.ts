import { expect, it } from 'vitest'
import { createWorldStandIn, worldCatalog } from '../../../../tests/fixtures/world'
import { planKey, sceneryPlan } from './studio'

const [village] = createWorldStandIn({ villages: ['hoi-an-lanterns'] }).snapshot.villages
const JULY = new Date('2026-07-01T12:00:00Z')
const HERE = { lat: village.globeLat, lon: village.globeLon }
const plan = (land?: string, places: Parameters<typeof sceneryPlan>[3] = null) => sceneryPlan({ ...village, flavor: land === undefined ? {} : { land } }, worldCatalog, JULY, places)

it('knows which land a village lies in, if the village does', () => {
  expect(plan('savanna').around?.kind).toBe('savanna')
  // From before there was a world around them, and on an island that the map does not know.
  expect(plan().around?.kind).toBeNull()
  expect(plan('sea').around?.kind).toBeNull()
})

it('has snow wherever that lies all year', () => {
  expect(plan('temperate').snowy).toBe(false)
  expect([plan('ice').snowy, plan('snowcap').snowy]).toEqual([true, true])
})

it('is another picture once the land around has been freed, and the same whatever becomes free elsewhere', () => {
  const [free, closed] = [plan('jungle', [{ ...HERE, reachKm: 180 }]), plan('jungle', [])]
  expect(free.around?.free).toBeNull()
  expect(closed.around!.free!.every(spot => spot < 0)).toBe(true)
  expect(planKey(closed)).not.toBe(planKey(free))
  expect(planKey(plan('jungle', [{ ...HERE, reachKm: 180 }, { lat: HERE.lat - 40, lon: HERE.lon, reachKm: 240 }]))).toBe(planKey(free))
})
