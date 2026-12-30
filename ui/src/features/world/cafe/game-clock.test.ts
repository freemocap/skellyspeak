import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createGameClock } from './game-clock'

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers() })

const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms)

it('has whoever waits wait for as much longer as it stood still', async () => {
  const clock = createGameClock(), over = vi.fn(), signal = new AbortController().signal, began = clock.now()
  void clock.wait(1000, signal).then(over)
  await pass(600)
  clock.hold(true)
  await pass(5000)
  expect(over).not.toHaveBeenCalled()
  expect(clock.now() - began).toBe(600)
  clock.hold(false)
  await pass(399)
  expect(over).not.toHaveBeenCalled()
  await pass(1)
  expect(over).toHaveBeenCalledOnce()
  expect(clock.now() - began).toBe(1000)
})

it('lets nothing begin while it stands still, however short', async () => {
  const clock = createGameClock(), over = vi.fn(), signal = new AbortController().signal
  clock.hold(true)
  void clock.wait(0, signal).then(over)
  await pass(300)
  expect(over).not.toHaveBeenCalled()
  // Whoever says it twice means the same.
  clock.hold(true)
  clock.hold(false)
  await pass(0)
  expect(over).toHaveBeenCalledOnce()
})

it.each([[true], [false]])('ends for whoever leaves, standing still or not: %s', async still => {
  const clock = createGameClock(), left = new AbortController(), gone = vi.fn()
  clock.hold(still)
  clock.wait(1000, left.signal).catch(gone)
  await pass(100)
  left.abort(new DOMException('', 'AbortError'))
  await pass(0)
  expect(gone).toHaveBeenCalledOnce()
})
