// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { I18nProvider } from '../../components/localization/i18n'
import type { Covered } from './covered'
import { ScenePanel } from './ScenePanel'

const VIEW = new DOMRect(0, 40, 1200, 700)
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); localStorage.clear() })

/** A panel laid out like this over a scene of 1200 by 700. */
function open(box: DOMRect, shape?: 'side' | 'talk' | 'sheet') {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) { return this.matches('[role="dialog"]') ? box : VIEW })
  const [onCover, onClose] = [vi.fn<(covered: Covered) => void>(), vi.fn()]
  render(<I18nProvider locale="english"><div><ScenePanel label="Market stall" shape={shape} onCover={onCover} onClose={onClose}><button type="button">Inside</button></ScenePanel></div></I18nProvider>)
  return { onCover, onClose }
}

it.each<[string, DOMRect, 'side' | 'talk', Covered]>([
  ['on the right', new DOMRect(860, 60, 320, 640), 'side', { left: 0, right: 340, bottom: 0 }],
  ['on the left, where the interface reads the other way', new DOMRect(20, 60, 320, 640), 'side', { left: 340, right: 0, bottom: 0 }],
  ['along the bottom of a narrow window', new DOMRect(0, 440, 1200, 300), 'side', { left: 0, right: 0, bottom: 300 }],
  ['beside somebody who was walked up to', new DOMRect(740, 420, 440, 300), 'talk', { left: 0, right: 460, bottom: 0 }],
  ['under them, in a narrow window', new DOMRect(10, 420, 1180, 300), 'talk', { left: 0, right: 0, bottom: 320 }],
])('says how much of the scene it hides: %s', (_, box, shape, covered) => {
  expect(open(box, shape).onCover).toHaveBeenLastCalledWith(covered)
})

it('covers what it covered when another page has been in front of it', () => {
  const measured: ResizeObserverCallback[] = []
  vi.stubGlobal('ResizeObserver', class { constructor(callback: ResizeObserverCallback) { measured.push(callback) } observe() {} disconnect() {} })
  const { onCover } = open(new DOMRect(860, 60, 320, 640))
  onCover.mockClear()
  vi.mocked(Element.prototype.getBoundingClientRect).mockImplementation(() => new DOMRect(0, 0, 0, 0))
  for (const callback of measured) callback([], null as unknown as ResizeObserver)
  expect(measured).toHaveLength(1)
  expect(onCover).not.toHaveBeenCalled()
})

it('can be made wider and higher, and stays like that for everything of its shape', () => {
  open(new DOMRect(740, 420, 440, 300), 'talk')
  const card = screen.getByRole('dialog', { name: 'Market stall' })
  const [height, width] = screen.getAllByRole('separator', { name: 'Resize panel' })
  expect(card).not.toHaveAttribute('data-wide')
  // It stands at the right, so its inner edge is the left one.
  fireEvent.keyDown(width, { key: 'ArrowLeft' })
  expect(card).toHaveAttribute('data-wide')
  expect(card.style.getPropertyValue('--panel-width')).toBe('456px')
  fireEvent.keyDown(height, { key: 'ArrowUp' })
  expect(card.style.getPropertyValue('--panel-height')).toBe('316px')
  cleanup()
  open(new DOMRect(740, 420, 440, 300), 'talk')
  expect(screen.getByRole('dialog').style.getPropertyValue('--panel-width')).toBe('456px')
  cleanup()
  open(new DOMRect(860, 60, 320, 640), 'side')
  expect(screen.getByRole('dialog').style.getPropertyValue('--panel-width')).toBe('')
  cleanup()
  // A page of its own is as large as it needs to be.
  open(new DOMRect(0, 0, 1200, 700), 'sheet')
  expect(screen.queryByRole('separator')).not.toBeInTheDocument()
})

it('takes the focus, and closes on Escape or a press beside it', () => {
  const { onClose } = open(new DOMRect(860, 60, 320, 640))
  expect(screen.getByRole('dialog', { name: 'Market stall' })).toHaveFocus()
  fireEvent.pointerDown(screen.getByRole('button', { name: 'Inside' }))
  expect(onClose).not.toHaveBeenCalled()
  fireEvent.pointerDown(document.body)
  expect(onClose).toHaveBeenCalledOnce()
  fireEvent.keyDown(document.body, { key: 'Escape' })
  expect(onClose).toHaveBeenCalledTimes(2)
})
