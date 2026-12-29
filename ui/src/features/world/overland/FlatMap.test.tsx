// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { I18nProvider } from '../../../components/localization/i18n'
import { onSheet } from '../../../domain/world/flat'
import { GH, GW, type Globe } from '../../../domain/world/globe-grid'
import type { HeldLand } from '../../../generated/contracts'
import { getHeldLand } from '../../../platform/ipc/world'
import { useSkyStore } from '../../../state/world/sky'
import { FlatMap } from './FlatMap'
import { FlatPainter } from './flat-painter'

vi.mock('../../../platform/ipc/world', () => ({ getHeldLand: vi.fn() }))
vi.setConfig({ testTimeout: 20_000 })

const [WIDTH, HEIGHT] = [1000, 487], NOW = new Date('2026-12-28T12:00:00Z')
const globe: Globe = { width: GW, height: GH, ground: new Uint8Array(GW * GH).fill(4), relief: new Uint8Array(GW * GH), offshore: new Uint8Array(GW * GH), river: new Uint8Array(GW * GH) }
const day = (off: number) => new Date(NOW.getTime() + off * 86_400_000).toISOString()
const [MADRID, CAIRO] = [{ lat: 40.4, lon: -3.7 }, { lat: 30, lon: 31.2 }]
const held: HeldLand[] = [{ placeId: 'madrid', ...MADRID, reachKm: 180, from: day(-10), until: day(8) }, { placeId: 'cairo', ...CAIRO, reachKm: 180, from: day(-2), until: null }]
const NAMES: Record<string, string> = { es: 'Spanish', ar: 'Arabic', eu: 'Basque' }

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, shouldAdvanceTime: true })
  localStorage.clear()
  useSkyStore.setState(useSkyStore.getInitialState(), true)
  vi.mocked(getHeldLand).mockReset().mockResolvedValue(held)
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(WIDTH)
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(HEIGHT)
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, width: WIDTH, height: HEIGHT, right: WIDTH, bottom: HEIGHT } as DOMRect)
})
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks() })

async function open(among: ReadonlySet<string> | null = new Set(['es', 'ar', 'eu'])) {
  const events = { onGo: vi.fn(), onClose: vi.fn() }, show = vi.spyOn(FlatPainter.prototype, 'show'), lay = vi.spyOn(FlatPainter.prototype, 'lay')
  const called = (code: string, own: string) => ({ name: NAMES[code] ?? own, own, supported: code !== 'eu' })
  const page = render(<I18nProvider locale="english"><FlatMap globe={globe} own={['es']} among={among} called={called} {...events} /></I18nProvider>)
  await act(async () => { await vi.advanceTimersByTimeAsync(10) })
  return { ...events, ...page, show, lay }
}
const table = () => within(screen.getByRole('table')).getAllByRole('row').slice(1).map(row => row.textContent!.replaceAll('\u200e', ''))
const sheet = () => screen.getByRole('img', { name: 'World map' }).parentElement!
const over = (at: { lat: number; lon: number }) => { const { x, y } = onSheet(at); return { clientX: x * WIDTH, clientY: y * HEIGHT } }
const names = () => [...document.querySelectorAll<HTMLElement>('.flat-names > b')].filter(name => !name.hidden).map(name => name.firstChild!.textContent)

it('says how much of the land of every language is clear today, and how much is left in 30 days if nobody is talked with', async () => {
  await open()
  const [world, first, second, last] = table()
  expect(world).toMatch(/^World<0\.1%<0\.1%$/)
  // Of the two circles only the one around Madrid is taken back, and nobody has been to the Basques.
  expect([first, second].sort()).toEqual([expect.stringMatching(/^Arabic[\d.]+%[\d.]+%$/), expect.stringMatching(/^Spanish[\d.]+%0%$/)])
  expect(last).toBe('Basque0%0%')
  expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('World')
  expect(screen.getByText(/^2\d\dK of 5\d\dM km²$/)).toBeInTheDocument()
})

it('shows one language alone, chosen in the table or on the map, and all of them again', async () => {
  const { show } = await open()
  expect(new Set(names())).toEqual(new Set(['Spanish', 'Arabic', 'Basque']))
  fireEvent.click(screen.getByRole('button', { name: 'Arabic' }))
  expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('Arabic')
  expect(new Set(names())).toEqual(new Set(['Arabic']))
  fireEvent.click(sheet(), over(MADRID))
  expect(screen.getByRole('button', { name: 'Spanish' })).toHaveAttribute('aria-pressed', 'true')
  fireEvent.click(sheet(), over(MADRID))
  expect(screen.getByRole('button', { name: 'World' })).toHaveAttribute('aria-pressed', 'true')
  expect(show.mock.lastCall![0]).toHaveLength(2)
})

it('goes along the days: the map shows what was clear then, and today again afterwards', async () => {
  const { show } = await open(), days = screen.getByRole('slider', { name: 'Cleared' }), shown = () => show.mock.lastCall![0].map(one => (one as HeldLand).placeId)
  expect(shown()).toEqual(['madrid', 'cairo'])
  fireEvent.pointerMove(days, { clientX: 0 })
  expect(shown()).toEqual([])
  expect(days).toHaveAttribute('aria-valuetext', 'Nov 28: 0%')
  fireEvent.pointerMove(days, { clientX: WIDTH })
  expect(shown()).toEqual(['cairo'])
  fireEvent.pointerLeave(days)
  expect(shown()).toEqual(['madrid', 'cairo'])
  fireEvent.keyDown(days, { key: 'Home' })
  fireEvent.keyDown(days, { key: 'ArrowRight' })
  expect(days).toHaveAttribute('aria-valuenow', '-29')
  fireEvent.blur(days)
  expect(days).toHaveAttribute('aria-valuenow', '0')
})

it('names what people speak under the hand, and goes to the globe there after two presses', async () => {
  const { onGo, onClose } = await open()
  fireEvent.pointerMove(sheet(), { ...over(MADRID), pointerType: 'mouse' })
  expect(screen.getByText(/^★ Spanish/)).toHaveClass('overland-tip')
  fireEvent.pointerLeave(sheet())
  fireEvent.doubleClick(sheet(), over(CAIRO))
  expect(onGo).toHaveBeenCalledOnce()
  expect(onGo.mock.lastCall![0].lat).toBeCloseTo(CAIRO.lat, 3)
  expect(onGo.mock.lastCall![0].lon).toBeCloseTo(CAIRO.lon, 3)
  fireEvent.click(screen.getByRole('button', { name: 'Globe' }))
  fireEvent.keyDown(document, { key: 'Escape' })
  expect(onClose).toHaveBeenCalledTimes(2)
})

it('says why there are no numbers, and asks again', async () => {
  vi.mocked(getHeldLand).mockRejectedValueOnce({ code: 'storage', message: 'The workspace is busy.', retryable: true })
  await open()
  expect(screen.getByRole('alert')).toHaveTextContent('Couldn’t load the numbers: The workspace is busy.')
  expect(table()[0]).toBe('World0%0%')
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
  await act(async () => { await vi.advanceTimersByTimeAsync(10) })
  expect(screen.queryByRole('alert')).toBeNull()
  expect(table()[0]).toMatch(/^World<0\.1%/)
})

it('has every language there is, but none that no land is left for', async () => {
  await open(null)
  expect(table().length).toBeGreaterThan(300)
  expect(table().some(row => row.includes('NaN'))).toBe(false)
})
