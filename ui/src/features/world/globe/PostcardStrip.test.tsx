// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { bundledLanguages } from '../../../../tests/fixtures/languages'
import { answerNative } from '../../../../tests/fixtures/native'
import { createWorldStandIn, worldCatalog } from '../../../../tests/fixtures/world'
import { I18nProvider } from '../../../components/localization/i18n'
import { languageFor, loadLanguages } from '../../../platform/ipc/tauri'
import { PostcardStrip, type Destination } from './PostcardStrip'

vi.mock('./postcards', async importOriginal => ({ ...await importOriginal<typeof import('./postcards')>(), drawPostcard: () => new Promise(() => {}) }))

const villages = [...createWorldStandIn({ villages: ['kyoto-lanes'] }).snapshot.villages, ...createWorldStandIn({ villages: ['levant-hills'], asleep: true }).snapshot.villages]
let destinations: Destination[]
beforeAll(async () => {
  answerNative(() => ({ languages: bundledLanguages }))
  await loadLanguages()
  const { regions, open_languages: opened } = worldCatalog.regions
  destinations = regions.map(region => {
    const village = villages.find(village => village.regionId === region.id) ?? null
    return { region, language: languageFor(region.default_language)!, village, open: village !== null || opened.includes(region.default_language) }
  })
})
const scrolled = vi.fn()
beforeEach(() => {
  scrolled.mockClear()
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  HTMLElement.prototype.scrollBy = scrolled as never
})
afterEach(() => { vi.restoreAllMocks(); Reflect.deleteProperty(HTMLElement.prototype, 'scrollBy'); delete document.documentElement.dataset.motion })

function open(chosen: string | null = null) {
  const events = { onPoint: vi.fn(), onPick: vi.fn() }
  const strip = (chosen: string | null) => <I18nProvider locale="english"><PostcardStrip destinations={destinations} catalog={worldCatalog} now={new Date('2026-06-21T12:00:00Z')} chosen={chosen} {...events} /></I18nProvider>
  const { rerender } = render(strip(chosen))
  const row = screen.getByRole('list')
  /** A row of this length seen through a window of this width, moved along this far. */
  const at = (scrollLeft: number, { length = 3000, width = 800 } = {}) => {
    for (const [name, value] of Object.entries({ scrollLeft, scrollWidth: length, clientWidth: width })) Object.defineProperty(row, name, { configurable: true, value })
    fireEvent.scroll(row)
  }
  return { ...events, row, at, choose: (id: string) => rerender(strip(id)) }
}
const step = (name: 'Earlier places' | 'More places') => screen.getByRole('button', { name })
const card = (id: string) => screen.getByRole('list').querySelector<HTMLElement>(`[data-region="${id}"]`)!

it('names every place, what is spoken there, and how much of a village is open', () => {
  open()
  expect(card('oaxaca-valley')).toHaveTextContent('Oaxaca ValleySpanish')
  expect(card('kyoto-lanes')).toHaveTextContent('Cedar LanesJapanese · 4 of 7 places open')
  expect(card('levant-hills')).toHaveTextContent('Arabic · Asleep')
})

it('says which places are still being made, and leaves out no village that already stands', () => {
  const { onPick } = open()
  const closed = destinations.filter(destination => !destination.open).map(({ region }) => region.id)
  expect(closed).toContain('provence-village')
  for (const { region } of destinations) {
    const soon = closed.includes(region.id)
    expect(card(region.id).hasAttribute('data-closed'), region.id).toBe(soon)
    expect(/Coming soon/.test(card(region.id).textContent), region.id).toBe(soon)
  }
  fireEvent.click(card('provence-village'))
  expect(onPick).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ open: false, village: null }))
})

it('steps along the row, and stops offering to where it ends', () => {
  const { at } = open()
  at(0)
  expect(step('Earlier places')).toBeDisabled()
  fireEvent.click(step('More places'))
  expect(scrolled).toHaveBeenLastCalledWith({ left: 640, behavior: 'smooth' })
  at(1200)
  fireEvent.click(step('Earlier places'))
  expect(scrolled).toHaveBeenLastCalledWith({ left: -640, behavior: 'smooth' })
  at(2200)
  expect(step('Earlier places')).toBeEnabled()
  expect(step('More places')).toBeDisabled()
})

it('runs the other way where the interface does', () => {
  const { row, at } = open()
  row.style.direction = 'rtl'
  // Scrolling leftwards from the right-hand end counts down from nought.
  at(-1200)
  expect(step('Earlier places')).toBeEnabled()
  fireEvent.click(step('More places'))
  expect(scrolled).toHaveBeenLastCalledWith({ left: -640, behavior: 'smooth' })
  fireEvent.wheel(row, { deltaY: 100 })
  expect(scrolled).toHaveBeenLastCalledWith({ left: -100, behavior: 'auto' })
})

it('points the globe at whatever is under the pointer', () => {
  const { onPoint, onPick } = open()
  fireEvent.pointerEnter(card('kyoto-lanes'))
  expect(onPoint).toHaveBeenLastCalledWith('kyoto-lanes')
  fireEvent.pointerLeave(card('kyoto-lanes'))
  expect(onPoint).toHaveBeenLastCalledWith(null)
  fireEvent.click(card('kyoto-lanes'))
  expect(onPick).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ village: villages[0] }))
})

it('brings the card of a place chosen on the globe into view', () => {
  const { choose } = open()
  const shown = vi.spyOn(card('levant-hills'), 'scrollIntoView')
  choose('levant-hills')
  expect(card('levant-hills')).toHaveAttribute('aria-current', 'true')
  expect(shown).toHaveBeenCalledWith({ inline: 'center', block: 'nearest', behavior: 'smooth' })
})
