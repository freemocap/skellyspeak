// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { useCrowded } from './useCrowded'

afterEach(() => vi.unstubAllGlobals())

/** Two pictures of so many pixels, and words over them that are so wide. */
function pictures(width: () => number, ...tracks: number[][]) {
  const host = document.createElement('div')
  for (const words of tracks) {
    const track = host.appendChild(document.createElement('div'))
    track.className = 'gym-track'
    Object.defineProperty(track, 'clientWidth', { get: width })
    for (const wide of words) {
      const label = track.appendChild(Object.assign(document.createElement('span'), { className: 'timed-word' })).appendChild(document.createElement('bdi'))
      Object.defineProperty(label, 'offsetWidth', { value: wide })
    }
  }
  return { current: host }
}

it('puts the words into two rows where they would run into each other in either picture', () => {
  const [near, far] = [[0, 0.1, 0.5], [0, 0.4, 0.8]]
  const crowded = (host: ReturnType<typeof pictures>, places: number[][]) => renderHook(() => useCrowded(host, places)).result.current
  expect(crowded(pictures(() => 500, [60, 60, 60], [60, 60, 60]), [far, far])).toBe(false)
  expect(crowded(pictures(() => 500, [60, 60, 60], [60, 60, 60]), [far, near])).toBe(true)
  // The last one may be as long as it is, and a picture without words has nothing to run into.
  expect(crowded(pictures(() => 500, [60, 60, 400], []), [far, []])).toBe(false)
})

it('looks again when there is more room or less', () => {
  let [width, changed] = [1000, () => {}]
  vi.stubGlobal('ResizeObserver', class { constructor(listen: () => void) { changed = listen } observe() {} disconnect() {} })
  const host = pictures(() => width, [60, 60]), places = [[0, 0.1]]
  const { result } = renderHook(() => useCrowded(host, places))
  expect(result.current).toBe(false)
  width = 400
  act(() => changed())
  expect(result.current).toBe(true)
})
