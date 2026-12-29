// @vitest-environment jsdom
import { renderHook } from '@testing-library/react'
import { act } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { CloudCover } from '../../platform/world/clouds'
import { useEarthView, useSkyStore } from './sky'

const load = vi.hoisted(() => ({ loadClouds: vi.fn(), loadThunder: vi.fn() }))
vi.mock('../../platform/world/clouds', async original => ({ ...await original<object>(), loadClouds: load.loadClouds }))
vi.mock('../../platform/world/weather', async original => ({ ...await original<object>(), loadThunder: load.loadThunder }))
const cover = (day: string): CloudCover => ({ day, width: 1, height: 1, cover: new Uint8Array(1) })
const sky = () => useSkyStore.getState()
const NOW = Date.UTC(2026, 11, 26, 18)
beforeEach(() => {
  vi.useFakeTimers({ now: NOW })
  localStorage.clear()
  load.loadClouds.mockReset().mockImplementation(async (day: string) => cover(day))
  load.loadThunder.mockReset().mockResolvedValue([])
  useSkyStore.setState(useSkyStore.getInitialState(), true)
})
afterEach(() => vi.useRealTimers())

it('begins with the learner\'s own languages in color, and with what somebody has chosen before', async () => {
  expect([sky().layers.languages, sky().among]).toEqual([true, 'mine'])
  localStorage.setItem('skellyspeak:layers', JSON.stringify({ languages: false, names: true, gone: true }))
  localStorage.setItem('skellyspeak:among', 'supported')
  vi.resetModules()
  const { useSkyStore: later } = await import('./sky')
  expect(later.getState().layers).toMatchObject({ languages: false, names: true, brambles: true })
  expect(later.getState().layers).not.toHaveProperty('gone')
  expect(later.getState().among).toBe('supported')
})

it('carries over what somebody saw before the switches meant what they say', async () => {
  const later = async () => { vi.resetModules(); return (await import('./sky')).useSkyStore }
  // Up to 5.6.0 the learner's own languages were in color although the switch was off, and brambles were off on the globe alone.
  localStorage.setItem('skellyspeak:layers', JSON.stringify({ languages: false, brambles: false, network: false, names: true }))
  let store = await later()
  expect(store.getState()).toMatchObject({ among: 'mine', layers: { languages: true, brambles: true, network: false, names: true } })
  // On, it showed all there are.
  localStorage.setItem('skellyspeak:layers', JSON.stringify({ languages: true, brambles: true }))
  store = await later()
  expect(store.getState()).toMatchObject({ among: 'all', layers: { languages: true, brambles: true } })
  // Whatever is pressed from now on stays, the one as well as the other.
  store.getState().choose('supported'); store = await later()
  expect(store.getState()).toMatchObject({ among: 'supported', layers: { languages: true } })
  store.getState().show('languages', false); store.getState().show('brambles', false); store = await later()
  expect(store.getState()).toMatchObject({ among: 'supported', layers: { languages: false, brambles: false } })
  localStorage.removeItem('skellyspeak:among'); localStorage.setItem('skellyspeak:layers', '{')
  expect((await later()).getState()).toMatchObject({ among: 'mine', layers: { languages: true, brambles: true, names: false } })
})

it('brings the weather of the day that is looked at, and each of it once', async () => {
  sky().goTo(Date.UTC(2026, 6, 4, 12))
  await sky().bring(); await sky().bring()
  expect(load.loadClouds).toHaveBeenCalledExactlyOnceWith('2026-07-04')
  // Nobody has kept where lightning struck then.
  expect(load.loadThunder).not.toHaveBeenCalled()
  expect(sky().weather.clouds?.seen.day).toBe('2026-07-04')
})

it('asks again for what goes on right now, but not all the time', async () => {
  await sky().bring(); await sky().bring()
  expect(load.loadThunder).toHaveBeenCalledOnce()
  vi.setSystemTime(NOW + 11 * 60_000)
  await sky().bring()
  expect(load.loadThunder).toHaveBeenCalledTimes(2)
  // The satellite needs a whole day for its picture.
  expect(load.loadClouds).toHaveBeenCalledOnce()
})

it('does not put the clouds of one day over another that was turned to meanwhile', async () => {
  let come!: (found: CloudCover) => void
  load.loadClouds.mockImplementationOnce(() => new Promise(done => { come = done }))
  sky().goTo(Date.UTC(2026, 6, 4, 12))
  const first = sky().bring()
  sky().goTo(Date.UTC(2026, 6, 5, 12))
  await sky().bring()
  come(cover('2026-07-04')); await first
  expect(sky().weather.clouds?.seen.day).toBe('2026-07-05')
})

it('says why something is not there, and does not ask for what is switched off', async () => {
  load.loadClouds.mockRejectedValue(new Error('NASA does not answer.'))
  await sky().bring()
  expect(sky().weather.clouds).toBeNull()
  expect(sky().trouble.clouds).toBe('NASA does not answer.')
  sky().show('clouds', false)
  load.loadClouds.mockClear()
  await sky().bring()
  expect(load.loadClouds).not.toHaveBeenCalled()
  expect(JSON.parse(localStorage.getItem('skellyspeak:layers')!)).toMatchObject({ clouds: false, lightning: true })
})

it('shows only what is switched on, and lightning only right now', async () => {
  const { result } = renderHook(() => useEarthView())
  await act(async () => { await vi.advanceTimersByTimeAsync(1) })
  expect(result.current.clouds?.day).toBe('2026-12-25')
  const thunder = [{ x: 1, y: 0, z: 0, often: 1 }]
  act(() => useSkyStore.setState(({ weather }) => ({ weather: { ...weather, lightning: { of: 'now', seen: thunder } } })))
  expect(result.current.lightning).toBe(thunder)
  act(() => sky().goTo(Date.UTC(2026, 6, 4, 12)))
  expect(result.current.lightning).toEqual([])
})
