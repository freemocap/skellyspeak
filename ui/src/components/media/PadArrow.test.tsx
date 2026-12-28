// @vitest-environment jsdom
import { act, render } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { PadArrow } from './PadArrow'

const usual = window.devicePixelRatio
afterEach(() => { window.devicePixelRatio = usual; vi.restoreAllMocks() })
/** What is drawn, in pixels of the screen. */
function drawn() {
  const svg = document.querySelector('svg')!, strokes = svg.querySelectorAll('path')
  const [, , long, tall] = svg.getAttribute('viewBox')!.split(' ').map(Number), thick = Number(svg.getAttribute('stroke-width'))
  const [end, tip, ...head] = [...strokes[0].getAttribute('d')!.matchAll(/[MLH]([\d.]+)(?: ([\d.]+))?/g)].map(([, x, y]) => [Number(x), y === undefined ? null : Number(y)] as const)
  return { strokes: strokes.length, long, tall, thick, end, tip, head, high: parseFloat(svg.style.height) }
}

it.each([1, 1.1, 1.25, 1.5, 2, 2.6])('is one stroke with its head in the middle of its line, on whole pixels where one has %s of them', ratio => {
  window.devicePixelRatio = ratio
  render(<PadArrow />)
  const { strokes, long, tall, thick, end, tip, head, high } = drawn(), middle = end[1]!
  expect(strokes).toBe(1)
  // Both edges of the line lie between two pixels of the screen, and as much is above it as below.
  for (const size of [tall, thick, middle - thick / 2, middle + thick / 2]) expect(Number.isInteger(size)).toBe(true)
  expect(middle).toBe(tall / 2)
  expect(high * ratio).toBeCloseTo(tall)
  // The head is the same above and below the line, and its point is where the line ends.
  const [above, point, below] = head
  expect(point).toEqual([tip[0], middle])
  expect([above[0], middle - above[1]!]).toEqual([below[0], below[1]! - middle])
  expect(tip[0] - above[0]).toBe(middle - above[1]!)
  // All of it is inside of its own picture.
  expect(above[1]! - thick).toBeGreaterThanOrEqual(0)
  expect(tip[0] + thick).toBeLessThanOrEqual(long)
})

it('is drawn anew when the window goes to a screen with other pixels', () => {
  let tell = () => {}
  vi.spyOn(window, 'matchMedia').mockImplementation(query => ({ matches: true, media: query, addEventListener: (_: string, change: () => void) => { tell = change }, removeEventListener: vi.fn() }) as unknown as MediaQueryList)
  window.devicePixelRatio = 1
  render(<PadArrow />)
  const { thick } = drawn()
  window.devicePixelRatio = 2
  act(() => tell())
  expect(drawn().thick).toBe(2 * thick)
})
