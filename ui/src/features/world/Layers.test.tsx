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

it('turns the languages, brambles, and SkellyNet on and off from the outside, each for itself, and keeps that', () => {
  const onList = vi.fn()
  render(<GlobeSwitches listed={false} onList={onList} />)
  const pressed = () => ['Languages', 'Brambles', 'SkellyNet'].map(name => screen.getByRole('button', { name }).getAttribute('aria-pressed'))
  expect(pressed()).toEqual(['false', 'true', 'true'])
  fireEvent.click(screen.getByRole('button', { name: 'Languages' }))
  expect(pressed()).toEqual(['true', 'true', 'true'])
  fireEvent.click(screen.getByRole('button', { name: 'Brambles' }))
  expect(pressed()).toEqual(['true', 'false', 'true'])
  fireEvent.click(screen.getByRole('button', { name: 'SkellyNet' }))
  expect(pressed()).toEqual(['true', 'false', 'false'])
  expect(JSON.parse(localStorage.getItem('skellyspeak:layers')!)).toMatchObject({ languages: true, brambles: false, network: false })
  fireEvent.click(screen.getByRole('button', { name: 'Language list' }))
  expect(onList).toHaveBeenCalledOnce()
})

it('goes, with its panel, where one is too close to see any of it', () => {
  const onLayers = vi.fn(), away = (gone: boolean) => <GlobeSwitches listed={false} away={gone} onList={() => {}} onLayers={onLayers} />
  const { rerender } = render(away(false)), group = screen.getByRole('group', { name: 'What the globe shows' })
  open()
  expect(screen.getByRole('dialog', { name: 'Layers' })).toBeInTheDocument()
  rerender(away(true))
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(onLayers).toHaveBeenLastCalledWith(false)
  expect(group).toHaveAttribute('inert')
  rerender(away(false))
  expect(group).not.toHaveAttribute('inert')
})

it('has a switch for the weather, the sky and the names, and says who has seen each of them', async () => {
  render(<LayersButton />)
  open()
  const on = () => Object.fromEntries(['Earth', 'Sky'].map(group => [group, within(screen.getByRole('list', { name: group })).getAllByRole('checkbox').map(box => `${box.closest('label')!.textContent}: ${(box as HTMLInputElement).checked}`)]))
  expect(on()).toEqual({ Earth: ['City names: false', 'Clouds: true', 'Lightning: true'], Sky: ['Stars: true', 'Planets: true', 'Constellations: false', 'Star names: false'] })
  fireEvent.click(screen.getByRole('checkbox', { name: 'Constellations' }))
  expect(sky().layers.constellations).toBe(true)
  fireEvent.click(within(about('Lightning')).getByRole('button', { name: 'NOAA nowCOAST' }))
  await waitFor(() => expect(openUrl).toHaveBeenCalledWith('https://nowcoast.noaa.gov'))
  expect(about('Stars')).toHaveTextContent('5,080 stars')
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
