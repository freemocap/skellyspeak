// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { CloudCover } from '../../platform/world/clouds'
import { useSkyStore } from '../../state/world/sky'
import { GlobeSwitches, LayersButton } from './Layers'

const openUrl = vi.hoisted(() => vi.fn(async () => {}))
vi.mock('@tauri-apps/plugin-opener', () => ({ openUrl }))
const sky = () => useSkyStore.getState()
const open = () => fireEvent.click(screen.getByRole('button', { name: 'Layers' }))
const about = (name: string, nth = 0) => { const tip = screen.getAllByRole('button', { name: `About: ${name}` })[nth]; fireEvent.focus(tip); return document.getElementById(tip.getAttribute('aria-describedby')!)! }

beforeEach(() => { vi.useFakeTimers({ now: new Date(2026, 5, 21, 9, 0), shouldAdvanceTime: true }); localStorage.clear(); useSkyStore.setState(useSkyStore.getInitialState(), true) })
afterEach(() => vi.useRealTimers())

const isOn = (name: string) => screen.getByRole('button', { name }).getAttribute('aria-pressed') === 'true'

it('has one switch each for the languages, the brambles and SkellyNet, which changes nothing but itself, and keeps that', () => {
  const lists = { onList: vi.fn(), onHubs: vi.fn() }
  render(<GlobeSwitches listed={false} net {...lists} />)
  const names = ['Languages', 'Brambles', 'SkellyNet'], all = () => names.map(isOn)
  expect(all()).toEqual([true, true, true])
  names.forEach((name, nth) => {
    const before = all(), rest = { ...sky().layers }
    fireEvent.click(screen.getByRole('button', { name }))
    expect(all()).toEqual(before.map((on, other) => other === nth ? !on : on))
    expect(Object.entries(sky().layers).filter(([layer, on]) => rest[layer as keyof typeof rest] !== on)).toHaveLength(1)
  })
  expect(JSON.parse(localStorage.getItem('skellyspeak:layers')!)).toMatchObject({ languages: false, brambles: false, network: false })
  // The list beside a switch opens, and switches nothing.
  fireEvent.click(screen.getByRole('button', { name: 'Language list' }))
  fireEvent.click(screen.getByRole('button', { name: 'SkellyNet hubs' }))
  expect([lists.onList, lists.onHubs].map(({ mock }) => mock.calls.length)).toEqual([1, 1])
  expect(all()).toEqual([false, false, false])
})

it('has nothing to switch SkellyNet on with while no town is on it, and no list of the towns where there is no room for one', () => {
  const { rerender } = render(<GlobeSwitches listed={false} onList={() => {}} onHubs={() => {}} />), named = () => screen.queryAllByRole('button', { name: /SkellyNet/ }).map(button => button.getAttribute('aria-label') ?? button.textContent)
  expect(named()).toEqual([])
  rerender(<GlobeSwitches listed={false} net onList={() => {}} />)
  expect(named()).toEqual(['SkellyNet'])
})

/** What a switch is called, in words or by signs. */
const calledBy = (box: HTMLElement) => { const label = box.closest('label')!; return label.textContent || label.querySelector('[role=img]')!.getAttribute('aria-label') }

it('keeps every switch for as long as there is something to see of it, however close one is', () => {
  const at = (near: boolean) => <GlobeSwitches listed={false} net near={near} onList={() => {}} onHubs={() => {}} />
  const { rerender } = render(at(false)), languages = screen.getByRole('button', { name: 'Languages' }).parentElement
  open()
  const listed = () => screen.getAllByRole('checkbox').map(calledBy)
  expect(listed()).toHaveLength(8)
  rerender(at(true))
  expect(languages).toHaveAttribute('inert')
  for (const name of ['Brambles', 'SkellyNet']) expect(screen.getByRole('button', { name }).closest('[inert]')).toBeNull()
  // The weather and the sky are not to be seen from there, but every city has its name, and signs for what there is to play.
  expect(listed()).toEqual(['City names', 'Places to play'])
  expect(screen.queryByRole('slider')).toBeNull()
  rerender(at(false))
  expect(languages).not.toHaveAttribute('inert')
})

it('has a switch for the weather, the sky and the names, and says who has seen each of them', async () => {
  render(<LayersButton />)
  open()
  const on = () => Object.fromEntries(['Earth', 'Sky'].map(group => [group, within(screen.getByRole('list', { name: group })).getAllByRole('checkbox').map(box => `${calledBy(box)}: ${(box as HTMLInputElement).checked}`)]))
  expect(on()).toEqual({ Earth: ['City names: false', 'Places to play: true', 'Clouds: true', 'Lightning: true'], Sky: ['Stars: true', 'Planets: true', 'Constellations: false', 'Star names: false'] })
  fireEvent.click(screen.getByRole('checkbox', { name: 'Constellations' }))
  expect(sky().layers.constellations).toBe(true)
  fireEvent.click(within(about('Lightning')).getByRole('button', { name: 'NOAA nowCOAST' }))
  await waitFor(() => expect(openUrl).toHaveBeenCalledWith('https://nowcoast.noaa.gov'))
  expect(about('Stars')).toHaveTextContent('5,080 stars')
  // This one shows the signs that it is for. What they stand for is said beside it, and nobody else has seen them.
  expect(screen.getByRole('checkbox', { name: 'Places to play' }).closest('label')!.querySelectorAll('canvas')).toHaveLength(3)
  expect(about('Places to play')).toHaveTextContent(/^CaféGymGarden$/)
  expect(within(about('Places to play')).queryByRole('button')).toBeNull()
})

it('tells of the weather what there is of it, and why there is none', () => {
  const cover: CloudCover = { day: '2026-06-20', width: 1, height: 1, cover: new Uint8Array(1) }
  useSkyStore.setState({ weather: { clouds: { of: '2026-06-20', seen: cover }, lightning: null }, trouble: { lightning: 'NOAA does not answer.' } })
  render(<LayersButton />)
  open()
  expect(about('Clouds')).toHaveTextContent('June 20, 2026')
  expect(about('Lightning')).toHaveTextContent('NOAA does not answer.')
  expect(screen.getByRole('checkbox', { name: 'Lightning' }).closest('label')).toHaveTextContent('!')
})

it('turns the clock and the calendar, each without the other, and back to now', () => {
  render(<LayersButton />)
  open()
  const moment = () => new Date(sky().moment!)
  expect(screen.getByRole('button', { name: 'Right now' })).toBeDisabled()
  fireEvent.change(screen.getByRole('slider', { name: 'Time of day' }), { target: { value: String(18 * 60 + 30) } })
  expect([moment().getMonth(), moment().getDate(), moment().getHours(), moment().getMinutes()]).toEqual([5, 21, 18, 30])
  // The first of March, which is day 59 of this year.
  fireEvent.change(screen.getByRole('slider', { name: 'Day of the year' }), { target: { value: '59' } })
  expect([moment().getFullYear(), moment().getMonth(), moment().getDate(), moment().getHours()]).toEqual([2026, 2, 1, 18])
  fireEvent.click(screen.getByRole('button', { name: 'Right now' }))
  expect(sky().moment).toBeNull()
})

it('puts lightning out where the clock is turned, and one press brings it back with the clock', () => {
  render(<LayersButton />)
  open()
  const lightning = () => screen.getByRole('checkbox', { name: 'Lightning' })
  fireEvent.change(screen.getByRole('slider', { name: 'Time of day' }), { target: { value: String(18 * 60 + 30) } })
  // Nobody has kept where it struck then. The switch stays one that can be pressed.
  expect(lightning()).not.toBeChecked()
  expect(lightning()).toBeEnabled()
  expect(about('Lightning')).toHaveTextContent('Last 15 minutes. Not over Europe, Africa or India.')
  fireEvent.click(lightning())
  expect(lightning()).toBeChecked()
  expect(sky().moment).toBeNull()
  // The others leave the clock alone, and so does switching it off.
  fireEvent.click(lightning())
  fireEvent.change(screen.getByRole('slider', { name: 'Time of day' }), { target: { value: '60' } })
  fireEvent.click(screen.getByRole('checkbox', { name: 'Clouds' }))
  expect(sky().moment).not.toBeNull()
})

it('leaves out the names of places where there are none', () => {
  render(<LayersButton places={false} />)
  open()
  expect(within(screen.getByRole('list', { name: 'Earth' })).queryByRole('checkbox', { name: 'Names' })).toBeNull()
})
