// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { answerNative } from '../../../../tests/fixtures/native'
import { createWorldStandIn } from '../../../../tests/fixtures/world'
import { I18nProvider } from '../../../components/localization/i18n'
import type { Globe } from '../../../domain/world/globe-grid'
import type { Looking, OverlandCallbacks, Rise } from './engine'
import OverlandScene from './OverlandScene'
import { OverlandWorld, type OverlandPlace } from './state'

vi.hoisted(() => { Object.assign(window, { __TAURI_INTERNALS__: {} }) })
/** The map itself, which only writes down what it is asked for. */
const map = vi.hoisted(() => ({ says: null as unknown, given: null as unknown, made: null as { eye: object; hero: object; [more: string]: unknown } | null, times: 0, down: false, turnBack: vi.fn(), flyGlobe: vi.fn(), select: vi.fn(), join: vi.fn(), renew: vi.fn() }))
vi.mock('./engine', () => ({
  createOverlandEngine: (given: { callbacks: OverlandCallbacks }) => {
    map.given = given
    map.says = given.callbacks
    map.times += 1
    const nothing = () => {}
    return map.made = { eye: { lat: 0, lon: 0, s: 1 }, hero: {}, setActive: nothing, setStill: nothing, light: nothing, view: nothing, network: nothing, keepClear: nothing, makeRoomForCard: nothing, dispose: nothing, diving: () => map.down, turnBack: map.turnBack, flyGlobe: map.flyGlobe, select: map.select, join: map.join, renew: map.renew }
  },
}))
const says = () => map.says as OverlandCallbacks
const globe: Globe = { width: 1, height: 1, ground: new Uint8Array(1), relief: new Uint8Array(1), offshore: new Uint8Array(1), river: new Uint8Array(1) }
const place: OverlandPlace = { id: 'one', name: 'Oaxaca Valley', village: true, lat: 17, lon: -96.7, icon: null, known: '', who: '', gives: '', landing: false }
const world = new OverlandWorld([place])
const tongues = { favorites: [], readIn: null, standing: () => 'none' as never, instead: () => null, talkedAt: () => null, onFavorite: vi.fn(), onChat: vi.fn() }
const looking = (whole: boolean): Looking => ({ meter: 0.5, follow: false, far: whole, above: whole, whole })
const see = (whole: boolean) => act(() => says().onZoomChange(looking(whole)))

function open(active = true) {
  const scene = (shown: boolean) => <I18nProvider locale="english"><OverlandScene globe={globe} outlines={new Uint8Array()} world={world} tongues={tongues} initialHero={{ lat: 0, lon: 0 }} active={shown} onEnter={vi.fn()} /></I18nProvider>
  const { rerender } = render(scene(active))
  return { show: (shown: boolean) => rerender(scene(shown)) }
}
/** The back button of a phone. Says whether anything has taken it: if nothing does, it leads out of the app. */
async function back(): Promise<boolean> {
  if (!(history.state as { skellyspeak?: number } | null)?.skellyspeak) return false
  const gone = new Promise(done => window.addEventListener('popstate', done, { once: true }))
  await act(async () => { history.back(); await gone })
  return true
}

beforeEach(() => {
  const stand = createWorldStandIn()
  answerNative((command, args) => stand.answer(command, args))
  Object.assign(map, { down: false, times: 0 })
  // It has been made for the world that it is told of.
  map.renew.mockReturnValue(false)
  map.select.mockImplementation((spot: unknown) => act(() => says().onSelect(spot as null)))
})
afterEach(async () => { cleanup(); await waitFor(() => expect((history.state as { skellyspeak?: number } | null)?.skellyspeak).toBeUndefined()); vi.clearAllMocks() })

it('leads from close by to the whole globe, and only from there out of the app', async () => {
  open()
  expect(await back()).toBe(false)
  see(false)
  expect(await back()).toBe(true)
  expect(map.flyGlobe).toHaveBeenCalledOnce()
  // Whoever presses it again on the way there still stays.
  expect(await back()).toBe(true)
  expect(map.flyGlobe).toHaveBeenCalledTimes(2)
  see(true)
  await waitFor(async () => expect(await back()).toBe(false))
})

it('puts away what lies over the map first', async () => {
  open()
  see(false)
  act(() => says().onSelect(world.spots[0]))
  expect(screen.getByRole('region', { name: 'Oaxaca Valley' })).toBeInTheDocument()
  expect(await back()).toBe(true)
  expect(map.select).toHaveBeenCalledExactlyOnceWith(null)
  expect(screen.queryByRole('region', { name: 'Oaxaca Valley' })).not.toBeInTheDocument()
  expect(map.flyGlobe).not.toHaveBeenCalled()
  expect(await back()).toBe(true)
  expect(map.flyGlobe).toHaveBeenCalledOnce()
})

it('turns whoever is on the way down into a village around', async () => {
  open()
  map.down = true
  act(() => says().onDive!(true))
  expect(await back()).toBe(true)
  expect(map.turnBack).toHaveBeenCalledOnce()
  expect(map.flyGlobe).not.toHaveBeenCalled()
})

it('is left to other pages while this one is not to be seen', async () => {
  const { show } = open()
  see(false)
  show(false)
  await waitFor(async () => expect(await back()).toBe(false))
  expect(map.flyGlobe).not.toHaveBeenCalled()
})
it('goes on when something about its places changes, and says what has become of the one that is open', () => {
  /** A town joins, and in the middle of that somebody buys something that sets more land free. */
  const onReady = vi.fn(), scene = (now: OverlandWorld) => <I18nProvider locale="english"><OverlandScene globe={globe} outlines={new Uint8Array()} world={now} tongues={tongues} initialHero={{ lat: 0, lon: 0 }} joined="somewhere" onEnter={vi.fn()} onReady={onReady} /></I18nProvider>
  map.renew.mockImplementation(now => now !== world)
  const { rerender } = render(scene(world))
  act(() => says().onSelect(world.spots[0]))
  const freed = new OverlandWorld([{ ...place, known: 'a valley of weavers' }])
  map.select.mockImplementation((spot: unknown) => says().onSelect(spot as null))
  rerender(scene(freed))
  expect(map.renew).toHaveBeenLastCalledWith(freed)
  expect(screen.getByRole('region', { name: 'Oaxaca Valley' })).toHaveTextContent('A valley of weavers.')
  // Nothing of it begins anew: the map, what is happening on it, and the way in.
  expect([map.times, map.join.mock.calls.length, onReady.mock.calls.length]).toEqual([1, 1, 1])
})
it('stays where it is when there are other places under it, and says what has become of the same one', () => {
  /** Somebody has come up out of the village, and hears of one more. */
  const rise = {} as Rise, onReady = vi.fn(), scene = (now: OverlandWorld) => <I18nProvider locale="english"><OverlandScene globe={globe} outlines={new Uint8Array()} world={now} tongues={tongues} initialHero={{ lat: 0, lon: 0 }} rise={rise} onEnter={vi.fn()} onReady={onReady} /></I18nProvider>
  const { rerender } = render(scene(world))
  expect(map.given).toMatchObject({ world, initialHero: { lat: 0, lon: 0 }, initialEye: undefined, rise })
  act(() => { says().onDive!(false); says().onSelect(world.spots[0]) })
  Object.assign(map.made!.eye, { lat: 17, lon: -96, s: 12 })
  Object.assign(map.made!.hero, { lat: 16.9, lon: -96.5 })
  const freed = new OverlandWorld([{ ...place, known: 'a valley of weavers' }, { ...place, id: 'two', name: 'Mitla', lat: 16.9 }])
  // It is asked in the middle of `rerender`, which waits for what comes of it.
  map.select.mockImplementation((spot: unknown) => says().onSelect(spot as null))
  rerender(scene(freed))
  // He does not come up a second time, and nobody is told once more that there is a map now.
  expect(map.given).toMatchObject({ world: freed, initialHero: { lat: 16.9, lon: -96.5 }, initialEye: { lat: 17, lon: -96, s: 12 }, rise: null })
  expect(onReady).toHaveBeenCalledOnce()
  expect(map.select).toHaveBeenCalledExactlyOnceWith(freed.spots[0])
  expect(screen.getByRole('region', { name: 'Oaxaca Valley' })).toHaveTextContent('A valley of weavers.')
})
