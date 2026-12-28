// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { layOut } from '../../../tests/fixtures/canvas'
import { I18nProvider } from '../../components/localization/i18n'
import { useMapPane } from './map-pane'

afterEach(() => { cleanup(); localStorage.clear() })

function Pane({ inner }: { inner: 'start' | 'end' }) {
  const { pane, grips } = useMapPane<HTMLElement>({ id: 'test-pane', inner, least: { width: 200, height: 100 } })
  return <section {...pane} aria-label="Pane">{grips}</section>
}
const show = (inner: 'start' | 'end' = 'end') => {
  const { unmount } = render(<I18nProvider locale="english"><Pane inner={inner} /></I18nProvider>)
  const pane = layOut(screen.getByRole('region', { name: 'Pane' }), { width: 300, height: 200 })
  const [top, side] = screen.getAllByRole('separator', { name: 'Resize panel' })
  return { pane, top, side, unmount }
}

it('has the size its styles give it until somebody drags it, and keeps that one', () => {
  const { pane, top, side, unmount } = show()
  expect(pane).not.toHaveAttribute('data-wide')
  expect(pane.getAttribute('style') ?? '').toBe('')
  fireEvent.keyDown(side, { key: 'ArrowRight' })
  expect(pane).toHaveAttribute('data-wide')
  expect(pane.style.getPropertyValue('--panel-width')).toBe('316px')
  expect(pane).not.toHaveAttribute('data-tall')
  // The upper edge goes up to make it higher.
  fireEvent.keyDown(top, { key: 'ArrowUp' })
  expect(pane.style.getPropertyValue('--panel-height')).toBe('216px')
  unmount()
  const again = show().pane
  expect([again.style.getPropertyValue('--panel-width'), again.style.getPropertyValue('--panel-height')]).toEqual(['316px', '216px'])
})

it('grows towards the middle, never gets too small to use, and goes back with two clicks', () => {
  const { pane, side } = show('start')
  fireEvent.keyDown(side, { key: 'ArrowLeft' })
  expect(pane.style.getPropertyValue('--panel-width')).toBe('316px')
  fireEvent.keyDown(side, { key: 'Home' })
  expect(pane.style.getPropertyValue('--panel-width')).toBe('200px')
  fireEvent.doubleClick(side)
  expect(pane).not.toHaveAttribute('data-wide')
  expect(localStorage).toHaveLength(0)
})
