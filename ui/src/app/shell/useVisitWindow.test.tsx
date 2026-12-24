// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { useVisitWindow } from './useVisitWindow'

const box = (left: number, top: number, width: number, height: number) => new DOMRect(left, top, width, height)
const VILLAGE = box(0, 50, 1000, 700)
const animations: { frames: Keyframe[]; onfinish: (() => void) | null; oncancel: (() => void) | null; cancel: () => void }[] = []

/** A window `at` some place over the village, grown out of a card. */
function mount(at: DOMRect, card: DOMRect | null = box(700, 500, 300, 250)) {
  const [village, holder] = [document.createElement('div'), document.createElement('div')]
  village.append(holder)
  village.getBoundingClientRect = () => VILLAGE
  holder.getBoundingClientRect = () => at
  holder.animate = ((frames: Keyframe[]) => { const animation = { frames, onfinish: null, oncancel: null, cancel: vi.fn() }; animations.push(animation); return animation }) as unknown as typeof holder.animate
  const [element, from] = [{ current: holder }, { current: card }]
  return renderHook(({ open }) => useVisitWindow(open, element, from), { initialProps: { open: false } })
}
beforeEach(() => { document.documentElement.dataset.motion = 'full' })
afterEach(() => { animations.length = 0; delete document.documentElement.dataset.motion })

it('grows out of the card it was opened from, and then says what it hides', () => {
  const { result, rerender } = mount(box(560, 100, 440, 650))
  expect(result.current).toEqual({ shown: false, covered: { left: 0, right: 0, bottom: 0 } })
  rerender({ open: true })
  expect(result.current.shown).toBe(true)
  expect(animations[0].frames[0]).toMatchObject({ top: '450px', right: '0px', bottom: '0px', left: '700px' })
  expect(animations[0].frames[1]).toMatchObject({ top: '50px', right: '0px', bottom: '0px', left: '560px' })
  act(() => animations[0].onfinish?.())
  expect(result.current.covered).toEqual({ left: 0, right: 440, bottom: 0 })
})

it('hides the foot of the village where there is no room beside it', () => {
  const { result, rerender } = mount(box(10, 300, 980, 440), null)
  rerender({ open: true })
  expect(result.current.covered).toEqual({ left: 0, right: 0, bottom: 450 })
})

it('is there until it has folded away', () => {
  const { result, rerender } = mount(box(560, 100, 440, 650), null)
  rerender({ open: true })
  rerender({ open: false })
  expect(result.current.shown).toBe(true)
  act(() => animations.at(-1)!.onfinish?.())
  expect(result.current).toEqual({ shown: false, covered: { left: 0, right: 0, bottom: 0 } })
})

it('comes back at once when it is wanted again while folding', () => {
  const { result, rerender } = mount(box(560, 100, 440, 650), null)
  rerender({ open: true })
  rerender({ open: false })
  const folding = animations.at(-1)!
  rerender({ open: true })
  expect(folding.cancel).toHaveBeenCalled()
  expect(result.current).toEqual({ shown: true, covered: { left: 0, right: 440, bottom: 0 } })
})

it('just comes and goes when motion is reduced', () => {
  document.documentElement.dataset.motion = 'reduced'
  const { result, rerender } = mount(box(560, 100, 440, 650))
  rerender({ open: true })
  expect(result.current).toEqual({ shown: true, covered: { left: 0, right: 440, bottom: 0 } })
  rerender({ open: false })
  expect(result.current.shown).toBe(false)
  expect(animations).toHaveLength(0)
})
