// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import { I18nProvider } from '../../components/localization/i18n'
import type { UiLang } from '../../domain/localization'
import type { TownRange } from '../../generated/contracts'
import { GameSigns, RangeFold } from './RangeFold'

beforeEach(() => { vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null) })

const RANGE: TownRange = {
  percent: 23, cleared: { done: 3, all: 9, percent: 6, most: 20 }, improvements: { done: 0, all: 14, percent: 0, most: 28 },
  places: [
    { role: 'cafe', state: 'open', percent: 10, price: null }, { role: 'gym', state: 'lot', percent: 10, price: 90 },
    { role: 'workshop', state: 'stuck', percent: 3, price: null },
  ],
}
function show(range = RANGE, locale: UiLang = 'english') {
  cleanup()
  render(<I18nProvider locale={locale}><RangeFold range={range}>Land 221 km</RangeFold></I18nProvider>)
  return document.querySelector('details')!
}

it('says in one line how much farther a town reaches, and what there is to play there', () => {
  const line = show().querySelector('summary')!
  expect(line).toHaveTextContent(/^Range ×1.23$/)
  expect(within(line).getAllByRole('img').map(sign => sign.getAttribute('aria-label'))).toEqual(['Café'])
  expect(show().open).toBe(false)
  expect(show(RANGE, 'german').querySelector('summary')).toHaveTextContent('Reichweite ×1,23')
  // In a town that has nothing yet it says that there is something to win.
  expect(show({ ...RANGE, percent: 0, places: [] }).querySelector('summary')).toHaveTextContent(/^Range ×1$/)
})

it('opens into what that is made of, and what there still is to win', () => {
  show().open = true
  const rows = screen.getAllByRole('row').map(row => [row.dataset.counts !== undefined, ...[...row.children].map(cell => cell.textContent)])
  expect(rows).toEqual([
    [true, 'Cleared', '3/9', '+6% / 20%'],
    [true, 'Café', '', '+10%'],
    // It would cost so much on the empty lot, and brambles have the other one.
    [false, 'Gym', '90', '+10%'],
    [false, 'Workshop', '', '+3%'],
    [false, 'Improvements', '0/14', '+28%'],
  ])
  expect(within(screen.getByRole('row', { name: /Workshop/ })).getByRole('img', { name: 'Brambles' })).toBeInTheDocument()
  expect(screen.getByText('Land 221 km')).toBeInTheDocument()
  // Where nothing is left to clear, nothing is said of it.
  cleanup()
  show({ ...RANGE, cleared: { done: 9, all: 9, percent: 20, most: 20 } }).open = true
  expect(screen.getAllByRole('row')[0]).toHaveTextContent('Cleared9/9+20%')
})

it('has no signs for a town without a game', () => {
  render(<I18nProvider locale="english"><GameSigns range={null} /><GameSigns range={{ ...RANGE, places: [] }} /></I18nProvider>)
  expect(screen.queryByRole('img')).toBeNull()
})
