// @vitest-environment jsdom
import { act, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { I18nProvider } from '../../../components/localization/i18n'
import type { OverlandPlaceView, OverlandSnapshot } from '../../../generated/contracts'
import { Won, wonSince } from './Won'

beforeEach(() => { vi.useFakeTimers(); vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null) })
afterEach(() => { vi.useRealTimers() })

const place = (id: string, reachKm: number, more: Partial<OverlandPlaceView> = {}): OverlandPlaceView => ({
  id, name: id, kind: 'village', lat: 0, lon: 0, knownFor: '', icon: null, who: '', gives: '', tale: null, landing: false, status: reachKm > 0 ? 'free' : 'landing', free: reachKm > 0, heart: false, order: 0,
  reachKm, done: 0, castTotal: 0, villageId: null, range: null, lostAt: null, told: null, languages: [], ...more,
})
const map = (...places: OverlandPlaceView[]): OverlandSnapshot => ({ places, rings: [], paceDays: 0 })

it('finds the town that has won most, and counts what has come to light', () => {
  const before = map(place('Copán', 180), place('Flores', 180), place('Ruin', 0, { kind: 'sight' }), place('Told', 0, { status: 'told' }))
  const now = map(place('Copán', 198), place('Flores', 184), place('Ruin', 0, { kind: 'sight', status: 'caught' }), place('Told', 0, { status: 'told' }), place('Cave', 0, { status: 'caught' }))
  expect(wonSince(before, now)).toEqual({ town: 'Copán', km: 18, places: 2 })
  expect(wonSince(now, now)).toBeNull()
  // Nothing is won where the brambles come back.
  expect(wonSince(now, before)).toBeNull()
})

it('leaves a town alone that is only just free, and a camp', () => {
  const first = map(place('Copán', 75, { heart: true, free: false }), place('flag', 45, { kind: 'flag' }))
  expect(wonSince(first, map(place('Copán', 180, { heart: true }), place('flag', 75, { kind: 'flag' })))).toBeNull()
})

it('says so in passing', () => {
  const onDone = vi.fn()
  render(<I18nProvider locale="english"><Won land={{ town: 'Copán', km: 18, places: 1 }} onDone={onDone} /></I18nProvider>)
  expect(screen.getByRole('status')).toHaveTextContent('CopánFrees 18 km more land, 1 new place')
  act(() => { vi.advanceTimersByTime(6000) })
  expect(onDone).not.toHaveBeenCalled()
  act(() => { vi.advanceTimersByTime(2000) })
  expect(onDone).toHaveBeenCalledOnce()
})
