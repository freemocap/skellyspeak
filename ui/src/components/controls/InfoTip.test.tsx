// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { InfoTip } from './InfoTip'

it('opens supporting text in the top layer for pointer and keyboard access', () => {
  const show = vi.fn(), hide = vi.fn()
  HTMLElement.prototype.showPopover = show
  HTMLElement.prototype.hidePopover = hide
  const view = render(<InfoTip>Calculation details</InfoTip>)
  const button = screen.getByRole('button', { name: 'Information' })
  expect(show).not.toHaveBeenCalled()
  fireEvent.mouseEnter(button)
  expect(show).toHaveBeenCalledOnce()
  expect(screen.getByRole('tooltip', { hidden: true })).toHaveAttribute('popover', 'manual')
  fireEvent.mouseLeave(button)
  expect(hide).toHaveBeenCalledOnce()
  fireEvent.focus(button)
  expect(button).toHaveAttribute('aria-expanded', 'true')
  fireEvent.keyDown(button, { key: 'Escape' })
  expect(button).toHaveAttribute('aria-expanded', 'false')
  view.unmount()
  Reflect.deleteProperty(HTMLElement.prototype, 'showPopover')
  Reflect.deleteProperty(HTMLElement.prototype, 'hidePopover')
})

it('pins on click and dismisses on a second click or outside pointer', () => {
  HTMLElement.prototype.showPopover = vi.fn()
  HTMLElement.prototype.hidePopover = vi.fn()
  const view = render(<InfoTip>Assessment methods</InfoTip>)
  const button = screen.getByRole('button', { name: 'Information' })
  fireEvent.focus(button)
  fireEvent.click(button)
  fireEvent.mouseLeave(button)
  expect(button).toHaveAttribute('aria-expanded', 'true')
  fireEvent.click(button)
  expect(button).toHaveAttribute('aria-expanded', 'false')
  fireEvent.click(button)
  fireEvent.pointerDown(document.body)
  expect(button).toHaveAttribute('aria-expanded', 'false')
  view.unmount()
  Reflect.deleteProperty(HTMLElement.prototype, 'showPopover')
  Reflect.deleteProperty(HTMLElement.prototype, 'hidePopover')
})


it('uses an unclipped fixed tooltip when the WebView has no popover API', () => {
  Reflect.deleteProperty(HTMLElement.prototype, 'showPopover')
  Reflect.deleteProperty(HTMLElement.prototype, 'hidePopover')
  const view = render(<InfoTip>Calculation details</InfoTip>)
  expect(screen.queryByRole('tooltip')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Information' }))
  const tip = screen.getByRole('tooltip')
  expect(tip.parentElement).toBe(document.body)
  expect(tip).not.toHaveAttribute('popover')
  expect(tip).toBeVisible()
  fireEvent.pointerDown(document.body)
  expect(screen.queryByRole('tooltip')).toBeNull()
  view.unmount()
})

it('does what it is a button for when it is pressed, and says what that is to whoever points at it', () => {
  const press = vi.fn()
  render(<InfoTip label="Difficulty: Beginner" trigger="▂▄▆" onPress={press}>Press for details</InfoTip>)
  const button = screen.getByRole('button', { name: 'Difficulty: Beginner' })
  fireEvent.mouseEnter(button)
  expect(button).toHaveAttribute('aria-expanded', 'true')
  fireEvent.click(button)
  expect(press).toHaveBeenCalledOnce()
  expect(button).toHaveAttribute('aria-expanded', 'false')
})
