import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { whenQuiet } from './when-quiet'

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers() })

it('works once for a burst, when it is over', () => {
  const work = vi.fn(), soon = whenQuiet(work, 300)
  for (let step = 0; step < 5; step++) { soon.ask(); vi.advanceTimersByTime(200) }
  expect(work).not.toHaveBeenCalled()
  vi.advanceTimersByTime(100)
  expect(work).toHaveBeenCalledTimes(1)
  soon.ask(); vi.advanceTimersByTime(300)
  expect(work).toHaveBeenCalledTimes(2)
})

it('does not wait for ever for a burst to end, and not at all once it is stopped', () => {
  const work = vi.fn(), soon = whenQuiet(work, 300, 1000)
  for (let step = 0; step < 11; step++) { soon.ask(); vi.advanceTimersByTime(100) }
  expect(work).toHaveBeenCalledTimes(1)
  soon.stop(); vi.advanceTimersByTime(5000)
  expect(work).toHaveBeenCalledTimes(1)
})
