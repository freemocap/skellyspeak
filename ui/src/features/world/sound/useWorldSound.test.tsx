// @vitest-environment jsdom
import { renderHook } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { createWorldStandIn, worldCatalog } from '../../../../tests/fixtures/world'
import { SILENCE } from '../../../platform/audio/world/surroundings'
import * as sound from '../../../platform/audio/world/world-sound'
import { TUNES } from './tunes'
import { useWorldSound } from './useWorldSound'

afterEach(() => { vi.restoreAllMocks() })

const NOON = new Date('2026-06-21T12:00:00Z')

it('has nothing but music over the globe', () => {
  const went = vi.spyOn(sound, 'goToPlace')
  renderHook(() => useWorldSound({ active: true, catalog: worldCatalog, village: null, now: NOON, water: 0, talking: false }))
  expect(went.mock.lastCall![0]).toEqual({ tune: TUNES.map, night: false, surroundings: SILENCE })
})

it('leaves only a gust now and then in a village that is asleep, and has it sing again once it wakes', () => {
  const went = vi.spyOn(sound, 'goToPlace')
  const [awake] = createWorldStandIn({ villages: ['oaxaca-valley'] }).snapshot.villages
  const hear = (village: typeof awake) => useWorldSound({ active: true, catalog: worldCatalog, village, now: new Date('2026-06-21T18:00:00Z'), water: 0, talking: false })
  const { rerender } = renderHook(hear, { initialProps: { ...awake, awake: false } })
  expect(went).toHaveBeenLastCalledWith(expect.objectContaining({ tune: null, surroundings: { ...SILENCE, wind: 1 } }))
  rerender(awake)
  const { tune, surroundings } = went.mock.lastCall![0]!
  expect(tune).not.toBeNull()
  expect(surroundings).toEqual({ ...SILENCE, birds: expect.anything() })
})

it('hears waves by a harbor, louder the nearer, and a brook anywhere else', () => {
  const went = vi.spyOn(sound, 'goToPlace')
  const villages = createWorldStandIn({ villages: ['andalusia-coast', 'oaxaca-valley'] }).snapshot.villages
  const [coast, valley] = ['andalusia-coast', 'oaxaca-valley'].map(id => villages.find(village => village.regionId === id)!)
  const { rerender } = renderHook(({ village, water }) => useWorldSound({ active: true, catalog: worldCatalog, village, now: NOON, water, talking: false }), { initialProps: { village: coast, water: 0 } })
  const inland = went.mock.lastCall![0]!.surroundings
  rerender({ village: coast, water: 1 })
  const shore = went.mock.lastCall![0]!.surroundings
  expect([inland.water, shore.water]).toEqual([0, 0])
  expect(inland.sea).toBeGreaterThan(0)
  expect(shore.sea).toBeGreaterThan(inland.sea)
  rerender({ village: valley, water: 0.8 })
  expect(went.mock.lastCall![0]!.surroundings).toMatchObject({ water: 0.8, sea: 0 })
})

it('shuts out what there is to hear outside behind a door, but not the music', () => {
  const went = vi.spyOn(sound, 'goToPlace')
  const [village] = createWorldStandIn({ villages: ['andalusia-coast'] }).snapshot.villages
  const { rerender } = renderHook((indoors: boolean) => useWorldSound({ active: true, catalog: worldCatalog, village, now: NOON, water: 0.8, talking: false, indoors }), { initialProps: false })
  const outside = went.mock.lastCall![0]!
  expect(outside.surroundings.birds).not.toBeNull()
  rerender(true)
  expect(went.mock.lastCall![0]).toEqual({ ...outside, surroundings: SILENCE })
})
