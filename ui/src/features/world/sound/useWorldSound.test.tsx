// @vitest-environment jsdom
import { renderHook } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { createWorldStandIn, worldCatalog } from '../../../../tests/fixtures/world'
import * as sound from '../../../platform/audio/world/world-sound'
import { useWorldSound } from './useWorldSound'

afterEach(() => { vi.restoreAllMocks() })

it('leaves only the wind in a village that is asleep, and has it sing again once it wakes', () => {
  const went = vi.spyOn(sound, 'goToPlace')
  const [awake] = createWorldStandIn({ villages: ['oaxaca-valley'] }).snapshot.villages
  const hear = (village: typeof awake) => useWorldSound({ active: true, catalog: worldCatalog, village, now: new Date('2026-06-21T18:00:00Z'), water: 0, talking: false })
  const { rerender } = renderHook(hear, { initialProps: { ...awake, awake: false } })
  expect(went).toHaveBeenLastCalledWith(expect.objectContaining({ tune: null, surroundings: expect.objectContaining({ birds: null }) }))
  const { surroundings: { wind } } = went.mock.lastCall![0]!
  rerender(awake)
  const { tune, surroundings } = went.mock.lastCall![0]!
  expect(tune).not.toBeNull()
  expect(surroundings.birds).not.toBeNull()
  expect(surroundings.wind).toBeLessThan(wind)
})

it('shuts most of what there is to hear outside behind a door, but not the music', () => {
  const went = vi.spyOn(sound, 'goToPlace')
  const [village] = createWorldStandIn({ villages: ['andalusia-coast'] }).snapshot.villages
  const { rerender } = renderHook((indoors: boolean) => useWorldSound({ active: true, catalog: worldCatalog, village, now: new Date('2026-06-21T12:00:00Z'), water: 0.8, talking: false, indoors }), { initialProps: false })
  const outside = went.mock.lastCall![0]!
  rerender(true)
  const { tune, surroundings } = went.mock.lastCall![0]!
  expect(tune).toBe(outside.tune)
  expect(surroundings).toMatchObject({ water: 0, sea: 0, birds: null })
  expect(surroundings.wind).toBeLessThan(outside.surroundings.wind)
})
