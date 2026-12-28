// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { I18nProvider } from '../localization/i18n'
import { HeightsKept, Resizable } from './Resizable'

beforeEach(() => localStorage.clear())
afterEach(() => vi.restoreAllMocks())
const panels = (kept = true) => <I18nProvider locale="english"><HeightsKept value={kept}>
  <Resizable id="one" label="First" min={100}><p>one</p></Resizable><Resizable id="two" label="Second" min={50} className="own"><p>two</p></Resizable></HeightsKept></I18nProvider>
const grip = (name: string) => screen.getByRole('separator', { name })
const height = (name: string) => grip(name).parentElement!.style.getPropertyValue('--panel-height')
const onScreen = (pixels: number) => vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ height: pixels } as DOMRect)

it('is as high as its styles make it until somebody drags it, and keeps that height under its own name', () => {
  onScreen(200)
  const view = render(panels())
  expect(grip('First').parentElement).not.toHaveAttribute('data-sized')
  // Its edge is above it, so it grows when that goes up.
  fireEvent.keyDown(grip('First'), { key: 'ArrowUp' })
  expect(height('First')).toBe('216px')
  expect(height('Second')).toBe('')
  view.unmount()
  render(panels())
  expect(height('First')).toBe('216px')
  expect(grip('Second').parentElement).toHaveClass('resizable', 'own')
})

it('goes on from the height that is on the screen where there was no room for all of it', () => {
  localStorage.setItem('skellyspeak_pane_one', '500')
  onScreen(300)
  render(panels())
  fireEvent.keyDown(grip('First'), { key: 'ArrowDown' })
  expect(height('First')).toBe('284px')
})

it('leaves nothing behind where nothing may be kept', () => {
  localStorage.setItem('skellyspeak_pane_one', '500')
  onScreen(200)
  render(panels(false))
  expect(height('First')).toBe('')
  fireEvent.keyDown(grip('First'), { key: 'ArrowUp' })
  expect(height('First')).toBe('216px')
  expect(localStorage.getItem('skellyspeak_pane_one')).toBe('500')
})
