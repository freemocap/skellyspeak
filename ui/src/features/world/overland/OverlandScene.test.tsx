// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { bundledLanguages } from '../../../../tests/fixtures/languages'
import { answerNative } from '../../../../tests/fixtures/native'
import { createWorldStandIn } from '../../../../tests/fixtures/world'
import { I18nProvider } from '../../../components/localization/i18n'
import type { Globe } from '../../../domain/world/globe-grid'
import { loadLanguages } from '../../../platform/ipc/tauri'
import { useSkyStore, type EarthView } from '../../../state/world/sky'
import type { Looking, OverlandCallbacks, Rise } from './engine'
import OverlandScene from './OverlandScene'
import { OverlandWorld, type OverlandPlace } from './state'

vi.hoisted(() => { Object.assign(window, { __TAURI_INTERNALS__: {} }) })
/** The map itself, which only writes down what it is asked for. */
const map = vi.hoisted(() => ({ says: null as unknown, given: null as unknown, made: null as { eye: object; hero: object; [more: string]: unknown } | null, times: 0, down: false, turnBack: vi.fn(), flyGlobe: vi.fn(), zoomStep: vi.fn(), select: vi.fn(), join: vi.fn(), renew: vi.fn(), light: vi.fn(), view: vi.fn(), turnTo: vi.fn() }))
vi.mock('./engine', () => ({
  createOverlandEngine: (given: { callbacks: OverlandCallbacks }) => {
    map.given = given
    map.says = given.callbacks
    map.times += 1
    const nothing = () => {}
    return map.made = { eye: { lat: 0, lon: 0, s: 1 }, hero: {}, setActive: nothing, setStill: nothing, light: map.light, view: map.view, turnTo: map.turnTo, network: nothing, keepClear: nothing, makeRoomForCard: nothing, dispose: nothing, diving: () => map.down, turnBack: map.turnBack, flyGlobe: map.flyGlobe, zoomStep: map.zoomStep, select: map.select, join: map.join, renew: map.renew }
  },
}))
const says = () => map.says as OverlandCallbacks
const globe: Globe = { width: 1, height: 1, ground: new Uint8Array(1), relief: new Uint8Array(1), offshore: new Uint8Array(1), river: new Uint8Array(1) }
const place: OverlandPlace = { id: 'one', name: 'Oaxaca Valley', village: true, lat: 17, lon: -96.7, icon: null, known: '', who: '', gives: '', landing: false }
const world = new OverlandWorld([place])
const tongues: Parameters<typeof OverlandScene>[0]['tongues'] = { favorites: [], readIn: null, standing: () => 'none' as never, instead: () => null, talkedAt: () => null, onFavorite: vi.fn(), onChat: vi.fn() }
const looking = (whole: boolean, marble = false): Looking => ({ meter: 0.5, follow: false, far: whole || marble, above: whole || marble, whole, marble })
const see = (whole: boolean, marble = false) => act(() => says().onZoomChange(looking(whole, marble)))

function open(active = true, spoken = tongues) {
  const scene = (shown: boolean) => <I18nProvider locale="english"><OverlandScene globe={globe} outlines={new Uint8Array()} world={world} tongues={spoken} initialHero={{ lat: 0, lon: 0 }} active={shown} onEnter={vi.fn()} /></I18nProvider>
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

beforeEach(async () => {
  localStorage.clear()
  useSkyStore.setState(useSkyStore.getInitialState(), true)
  const stand = createWorldStandIn()
  answerNative((command, args) => command === 'get_snapshot' ? { languages: bundledLanguages } : stand.answer(command, args))
  await loadLanguages()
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

describe('the languages on the globe', () => {
  const spoken = { ...tongues, favorites: ['es', 'ar'], standing: (code: string) => code === 'hi' ? 'villages' as const : 'map' as const }
  /** Which languages have their color on the globe, and which of them their names. */
  const shown = () => {
    const chart = (map.view.mock.lastCall![0] as EarthView).chart
    return { glowing: (map.light.mock.lastCall![0] as { code: string }[]).map(({ code }) => code), named: chart ? chart.among && [...chart.among] : [] }
  }
  const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
  const isOn = (name: string) => screen.getByRole('button', { name }).getAttribute('aria-pressed') === 'true'
  const list = () => screen.findByRole('complementary', { name: 'Languages' })

  it('are the learner\'s own until they ask the list for more, or look at one', async () => {
    open(true, spoken)
    see(true)
    expect(shown()).toEqual({ glowing: ['es', 'ar'], named: [] })
    press('Language list')
    const atlas = await list()
    expect(within(atlas).getAllByRole('listitem')).toHaveLength(2)
    press('Supported')
    expect(shown().named).toEqual(['hi'])
    press('All')
    // Null is all of them.
    expect(shown().named).toBeNull()
    expect(within(atlas).getAllByRole('listitem').length).toBeGreaterThan(300)
    fireEvent.click(within(atlas).getByRole('button', { name: /^Icelandic/ }))
    expect(shown()).toEqual({ glowing: ['is'], named: [] })
    expect(map.turnTo).toHaveBeenCalledExactlyOnceWith('is')
    press('Close')
    expect(shown()).toEqual({ glowing: ['es', 'ar'], named: null })
  })

  it('are to be seen as long as their switch is on, which opening the list does as well', async () => {
    open(true, spoken)
    see(true)
    act(() => useSkyStore.getState().choose('all'))
    press('Languages')
    expect([isOn('Languages'), shown().named]).toEqual([false, []])
    press('Language list')
    await list()
    expect([isOn('Languages'), shown().named]).toEqual([true, null])
    // Closing it changes nothing about what one sees.
    press('Close')
    expect([isOn('Languages'), shown().named]).toEqual([true, null])
  })
})

it('shows the title, Saves, and Replay intro again when zooming back out to the whole globe', () => {
  const onSaves = vi.fn()
  const onReplay = vi.fn()
  render(
    <I18nProvider locale="english">
      <OverlandScene
        globe={globe}
        outlines={new Uint8Array()}
        world={world}
        tongues={tongues}
        initialHero={{ lat: 0, lon: 0 }}
        home={{ name: 'Oaxaca Valley', place: 'one', onBack: vi.fn() }}
        onSaves={onSaves}
        onReplay={onReplay}
        onEnter={vi.fn()}
      />
    </I18nProvider>,
  )
  // Zoom in, then zoom all the way back out to the whole globe.
  see(false)
  expect(screen.queryByRole('button', { name: 'Saves' })).not.toBeInTheDocument()
  see(true)
  expect(screen.getByRole('heading', { name: 'SkellySpeak' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Back to Oaxaca Valley' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Replay intro' })).toHaveTextContent('Replay intro')
  fireEvent.click(screen.getByRole('button', { name: 'Saves' }))
  expect(onSaves).toHaveBeenCalledOnce()

  // Clicking zoom out while the title is already visible continues zooming out instead of getting stuck.
  fireEvent.click(screen.getByRole('button', { name: 'Zoom out' }))
  expect(map.zoomStep).toHaveBeenCalledWith(-1)

  // Zooming back in from marble view does not flash the title overlay back up.
  see(false, true)
  expect(screen.queryByRole('heading', { name: 'SkellySpeak' })).not.toBeInTheDocument()
  see(true, false)
  expect(screen.queryByRole('heading', { name: 'SkellySpeak' })).not.toBeInTheDocument()
})
