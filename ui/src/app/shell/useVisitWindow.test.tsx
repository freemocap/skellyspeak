// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import { useRef, useState } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { I18nProvider } from '../../components/localization/i18n'
import { useVisitWindow, type Opening, type VisitWindow } from './useVisitWindow'
import { WindowGrips } from './WindowGrips'

const rect = (left: number, top: number, width: number, height: number) => new DOMRect(left, top, width, height)
let village = rect(0, 50, 1180, 776)
let card: DOMRect | null = null
let seen: VisitWindow
let set: (state: { open?: boolean; here?: boolean }) => void
const animations: { frames: Keyframe[]; onfinish: (() => void) | null; oncancel: (() => void) | null; cancel: () => void }[] = []

function Village() {
  const holder = useRef<HTMLDivElement>(null)
  const from = useRef<Opening | null>(card && { card, face: null })
  const [state, setState] = useState({ open: false, here: true })
  set = next => act(() => setState(before => ({ ...before, ...next })))
  seen = useVisitWindow({ ...state, holder, from })
  return <main><header className="town-hud"><span /></header>
    <div ref={holder} data-testid="window" onPointerDown={event => { if (event.target === event.currentTarget) seen.grab(null)(event) }}>{seen.shown && seen.movable && <WindowGrips grab={seen.grab} nudge={seen.nudge} />}</div>
  </main>
}
const element = () => screen.getByTestId('window')
/** Where the window is, in the village. */
const box = () => (['left', 'top', 'width', 'height'] as const).map(side => Math.round(Number.parseFloat(element().style[side])))
const mount = () => render(<I18nProvider locale="english"><Village /></I18nProvider>)
const drag = (from: Element, x: number, y: number) => {
  fireEvent.pointerDown(from, { button: 0, clientX: 500, clientY: 300 })
  fireEvent.pointerMove(from, { clientX: 500 + x / 2, clientY: 300 + y / 2 })
  fireEvent.pointerMove(from, { clientX: 500 + x, clientY: 300 + y })
  fireEvent.pointerUp(from, {})
}
const grip = (edge: string) => document.querySelector(`.window-grip[data-edge="${edge}"]`)!

beforeEach(() => {
  document.documentElement.dataset.motion = 'full'
  village = rect(0, 50, 1180, 776); card = null
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    if (this.tagName === 'MAIN') return village
    if (this.parentElement?.className === 'town-hud') return rect(10, 60, 200, 40)
    const at = (side: 'left' | 'top' | 'width' | 'height') => Number.parseFloat(this.style[side]) || 0
    return rect(village.left + at('left'), village.top + at('top'), at('width'), at('height'))
  })
  HTMLElement.prototype.animate = ((frames: Keyframe[]) => { const animation = { frames, onfinish: null, oncancel: null, cancel: vi.fn() }; animations.push(animation); return animation }) as unknown as typeof HTMLElement.prototype.animate
})
afterEach(() => { animations.length = 0; localStorage.clear(); delete document.documentElement.dataset.motion; Reflect.deleteProperty(HTMLElement.prototype, 'animate'); vi.restoreAllMocks() })

it('grows out of the card it was opened from, while the village makes room for it', () => {
  card = rect(780, 420, 380, 390)
  mount()
  set({ open: true })
  const [left, top, width, height] = box()
  expect(seen).toMatchObject({ shown: true, covered: { left: 0, right: village.width - left + 6, bottom: 0 } })
  expect(animations[0].frames[0]).toEqual({ left: '780px', top: '370px', width: '380px', height: '390px' })
  expect(animations[0].frames[1]).toEqual({ left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px` })
})

it('is there until it has folded away, and leaves nothing behind on the page', () => {
  mount()
  set({ open: true })
  set({ open: false })
  expect(seen.shown).toBe(true)
  act(() => animations.at(-1)!.onfinish?.())
  expect(seen).toMatchObject({ shown: false, covered: { left: 0, right: 0, bottom: 0 } })
  expect(element().style.left).toBe('')
  // Turning to the chat's own page is no folding at all.
  set({ open: true })
  const before = animations.length
  set({ open: false, here: false })
  expect(seen.shown).toBe(false)
  expect(animations).toHaveLength(before)
  expect(element().style.width).toBe('')
})

it('can be carried and pulled, and opens again where it was put', () => {
  const view = mount()
  set({ open: true })
  const start = box()
  drag(element(), -150, 40)
  // It is as high as there is room, so it only goes sideways.
  expect(box()).toEqual([start[0] - 150, start[1], start[2], start[3]])
  drag(grip('n'), 0, 200)
  drag(grip('w'), 180, 0)
  const put = box()
  expect(put).toEqual([start[0] + 30, start[1] + 200, start[2] - 180, start[3] - 200])
  view.unmount()
  mount()
  set({ open: true })
  expect(box()).toEqual(put)
})

it('does not take a press for a drag', () => {
  mount()
  set({ open: true })
  const start = box()
  drag(element(), 2, 2)
  expect(box()).toEqual(start)
  expect(localStorage.getItem('skellyspeak:talk:window')).toBeNull()
})

it('spreads over the village and back to where it was, and can be carried away from that', () => {
  mount()
  set({ open: true })
  drag(element(), -150, 0)
  const before = box()
  act(() => seen.toggle())
  expect(seen).toMatchObject({ expanded: true, roomy: true, covered: { left: 0, right: 0, bottom: 0 } })
  expect(box()[2]).toBe(village.width - 28)
  act(() => seen.toggle())
  expect(seen.expanded).toBe(false)
  expect(box()).toEqual(before)
  act(() => seen.toggle())
  drag(element(), 0, 60)
  expect(seen.expanded).toBe(false)
  expect(box()[2]).toBeLessThan(village.width - 100)
})

it('unfolds over a phone\'s whole screen, and then the village can rest', () => {
  village = rect(0, 50, 390, 780); card = rect(10, 430, 370, 390)
  mount()
  set({ open: true })
  expect(box()).toEqual([0, 0, 390, 780])
  // Nothing is laid out again on the way: the paper only shows more and more of itself.
  expect(animations[0].frames).toEqual([{ clipPath: 'inset(380px 10px 10px 10px)' }, { clipPath: 'inset(0px)' }])
  expect(seen).toMatchObject({ roomy: false, movable: false, covered: { left: 0, right: 0, bottom: 0, whole: false } })
  act(() => animations[0].onfinish?.())
  expect(seen.covered.whole).toBe(true)
  // It has nowhere to go, so a finger on its top does nothing to it.
  expect(document.querySelector('.window-grip')).toBeNull()
  drag(element(), 90, 120)
  expect(box()).toEqual([0, 0, 390, 780])
})

it('covers the bar of the app on a phone as well, unless something else stands between them', () => {
  const bar = document.body.appendChild(document.createElement('div'))
  bar.className = 'topbar'
  Object.assign(bar.style, { left: '0px', top: '-50px', width: '390px', height: '50px' })
  try {
    village = rect(0, 50, 390, 780)
    const view = mount()
    set({ open: true })
    act(() => animations.at(-1)?.onfinish?.())
    expect(box()).toEqual([0, -50, 390, 830])
    // Nothing in the bar can be reached behind it, until the talk is over.
    expect(bar).toHaveAttribute('inert')
    set({ open: false })
    act(() => animations.at(-1)?.onfinish?.())
    expect(bar).not.toHaveAttribute('inert')
    view.unmount()
    // Something that has gone wrong is written right under the bar, and has to stay in sight.
    village = rect(0, 86, 390, 744)
    Object.assign(bar.style, { top: '-86px' })
    mount()
    set({ open: true })
    expect(box()).toEqual([0, 0, 390, 744])
    expect(bar).not.toHaveAttribute('inert')
  } finally { bar.remove() }
})

it('can be made wider and narrower from the keyboard', () => {
  mount()
  set({ open: true })
  const [, , width] = box()
  const separator = screen.getByRole('separator', { name: 'Resize the conversation' })
  fireEvent.keyDown(separator, { key: 'ArrowLeft' })
  expect(box()[2]).toBe(width + 32)
  fireEvent.keyDown(separator, { key: 'ArrowRight' })
  expect(box()[2]).toBe(width)
})

it('just comes and goes when motion is reduced', () => {
  document.documentElement.dataset.motion = 'reduced'
  card = rect(780, 420, 380, 390)
  mount()
  set({ open: true })
  expect(seen.covered.right).toBeGreaterThan(0)
  set({ open: false })
  expect(seen.shown).toBe(false)
  expect(animations).toHaveLength(0)
})
