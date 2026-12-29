// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createWorldStandIn, worldCatalog } from '../../../tests/fixtures/world'
import { useSkyStore } from '../../state/world/sky'
import { useWorldStore } from '../../state/world/world'
import type { OverlandEngine } from './overland/engine'
import type { OverlandSpot } from './overland/state'
import { useSights } from './useSights'

/** What was drawn, in that order, and how to have it finished. */
const drawing = vi.hoisted(() => ({ list: [] as { id: string; done: () => void }[], places: null as unknown, forget: vi.fn(), broken: false }))
vi.mock('./town/studio', () => ({
  sceneryPlan: (village: { regionId: string }, _catalog: unknown, _now: Date, places: unknown) => { drawing.places = places; return village.regionId },
  drawVillage: (id: string) => drawing.broken ? Promise.reject(new Error('no canvas')) : new Promise(done => { drawing.list.push({ id, done: () => done(id) }) }),
  forgetVillages: drawing.forget,
}))
vi.mock('./town/portrait', () => ({ portraitOf: async (place: string, at: { lat: number; lon: number }, scenery: string) => ({ place, at, scenery }) }))
const faults = vi.hoisted(() => vi.fn())
vi.mock('../../platform/diagnostics/faults', () => ({ reportFault: faults }))

const { snapshot } = createWorldStandIn({ villages: worldCatalog.regions.regions.slice(0, 3).map(({ id }) => id) })
const spot = (id: string) => ({ place: { id } }) as OverlandSpot
const [FIRST, SECOND, THIRD] = snapshot.villages.map(({ regionId }) => regionId)
let known: Set<string>
let diving: boolean
const map = { portray: vi.fn(({ place }: { place: string }) => { known.add(place) }), portrays: (id: string) => known.has(id), diving: () => diving, forget: vi.fn() }
const ref = { current: map as unknown as OverlandEngine }
const open = () => renderHook(() => useSights(ref, () => new Date('2026-07-01T12:00:00Z'))).result.current
const settle = () => act(async () => { for (let n = 0; n < 6; n += 1) await Promise.resolve() })

beforeEach(() => { vi.useFakeTimers(); localStorage.clear(); useSkyStore.setState(useSkyStore.getInitialState(), true); drawing.list = []; drawing.broken = false; known = new Set(); diving = false; useWorldStore.setState({ snapshot, catalog: worldCatalog }) })
afterEach(() => { vi.useRealTimers(); vi.clearAllMocks() })

it('draws the places that somebody is close to before they go there, one after the other', async () => {
  const { prepare } = open()
  prepare([spot(FIRST), spot(SECOND), spot(THIRD)])
  await settle()
  expect(drawing.list.map(({ id }) => id)).toEqual([FIRST])
  drawing.list[0].done()
  await settle()
  expect(map.portray).toHaveBeenCalledWith(expect.objectContaining({ place: FIRST }))
  // The brambles around it are where they are on the map.
  expect(drawing.places).toBe(snapshot.overland.places)
  expect(drawing.list.map(({ id }) => id)).toEqual([FIRST, SECOND])
  drawing.list[1].done()
  await settle()
  // Two are enough: they are large.
  expect(drawing.list).toHaveLength(2)
})

it('knows no village where nobody has been yet, and draws none that is there already', async () => {
  known.add(FIRST)
  const { prepare } = open()
  prepare([spot('somewhere-new'), spot(FIRST)])
  await settle()
  expect(drawing.list).toEqual([])
})

it('turns to whatever they are close to by now', async () => {
  const { prepare } = open()
  prepare([spot(FIRST), spot(SECOND)])
  await settle()
  prepare([spot(THIRD)])
  drawing.list[0].done()
  await settle()
  expect(drawing.list.map(({ id }) => id)).toEqual([FIRST, THIRD])
})

it('leaves the map alone once they are on the way down', async () => {
  const { prepare } = open()
  prepare([spot(FIRST), spot(SECOND)])
  await settle()
  diving = true
  drawing.list[0].done()
  await settle()
  expect(map.portray).not.toHaveBeenCalled()
  expect(drawing.list).toHaveLength(1)
})

it('gives all of them up some time after the last one is out of sight', async () => {
  const { prepare } = open()
  prepare([])
  await vi.advanceTimersByTimeAsync(10_000)
  prepare([spot('somewhere-new')])
  await vi.advanceTimersByTimeAsync(30_000)
  expect(map.forget).not.toHaveBeenCalled()
  prepare([])
  await vi.advanceTimersByTimeAsync(21_000)
  expect(map.forget).toHaveBeenCalledOnce()
  expect(drawing.forget).toHaveBeenCalledOnce()
})

it('draws them in the land that the map shows, and anew once somebody wants to see that without brambles', async () => {
  map.forget.mockImplementation(() => known.clear())
  const { prepare } = open()
  prepare([spot(FIRST)])
  await settle()
  drawing.list[0].done()
  await settle()
  expect([drawing.places, known.has(FIRST)]).toEqual([snapshot.overland.places, true])
  act(() => useSkyStore.getState().show('brambles', false))
  await settle()
  expect(map.forget).toHaveBeenCalledOnce()
  expect([drawing.places, drawing.list.map(({ id }) => id)]).toEqual([null, [FIRST, FIRST]])
  // One that was begun before that is not the one that is wanted now.
  act(() => useSkyStore.getState().show('brambles', true))
  await settle()
  drawing.list[1].done()
  await settle()
  expect(map.portray).toHaveBeenCalledOnce()
  expect([drawing.places, drawing.list]).toEqual([snapshot.overland.places, expect.objectContaining({ length: 3 })])
})

it('reports what went wrong, and tries again the next time', async () => {
  drawing.broken = true
  const { prepare } = open()
  prepare([spot(FIRST)])
  await settle()
  expect(faults).toHaveBeenCalledOnce()
  drawing.broken = false
  prepare([spot(FIRST)])
  await settle()
  expect(drawing.list.map(({ id }) => id)).toEqual([FIRST])
})

it('draws the village that they leave as it was when they left', async () => {
  const { portray } = open(), scenery = { drawn: 'already' } as never
  await expect(portray(snapshot.villages[0], scenery)).resolves.toMatchObject({ place: FIRST, scenery })
  expect(drawing.list).toEqual([])
})
