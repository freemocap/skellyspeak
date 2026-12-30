// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { ended, orGone, useInsist, usePresence } from './going'

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { cleanup(); vi.useRealTimers(); document.body.replaceChildren() })
const signal = () => new AbortController().signal
const turn = async (ms = 0) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms) }) }

it('tries everything again that did not work, for a single press', async () => {
  const { result } = renderHook(() => useInsist('Test')), { insist } = result.current
  const tries = [0, 0], work = (nth: number) => async () => { tries[nth] += 1; if (tries[nth] === 1) throw new Error(`no ${nth}`); return nth }
  const both = Promise.all([insist(work(0), signal()), insist(work(1), signal())])
  await turn()
  expect(result.current.trouble?.error).toEqual(new Error('no 1'))
  act(() => { result.current.trouble!.retry() })
  await turn()
  await expect(both).resolves.toEqual([0, 1])
  expect(tries).toEqual([2, 2])
  expect(result.current.trouble).toBeNull()
})

it('does not try again what is over for good', async () => {
  const { result } = renderHook(() => useInsist('Test')), over = { code: 'conflict', message: 'That round is over.' }
  await expect(result.current.insist(async () => { throw over }, signal())).rejects.toBe(over)
  expect(ended(over)).toBe(true)
  expect([ended(null), ended(new Error('no')), ended({ ...over, diagnostics: { response: { code: 'busy' } } })]).toEqual([false, false, false])
  expect(result.current.trouble).toBeNull()
})

it('waits for whoever is on another page, reads the card of a word, or has a page open over the game', async () => {
  const { result, rerender } = renderHook(({ active }) => usePresence(active), { initialProps: { active: true } }), present = result.current
  const back = () => { const done = vi.fn(); void present.back(signal()).then(done); return done }
  const once = back()
  await turn()
  expect(once).toHaveBeenCalled()
  const dialog = document.createElement('dialog')
  const away: [() => void, () => void][] = [
    [() => rerender({ active: false }), () => rerender({ active: true })],
    [() => present.reads(true), () => present.reads(false)],
    [() => { dialog.setAttribute('open', ''); document.body.append(dialog) }, () => dialog.remove()],
  ]
  for (const [goes, comes] of away) {
    goes()
    const done = back()
    await turn(5000)
    expect(present.here()).toBe(false); expect(done).not.toHaveBeenCalled()
    comes()
    await turn(100)
    expect(present.here()).toBe(true); expect(done).toHaveBeenCalled()
  }
  expect(result.current).toBe(present)
})

it('waits no longer for something that takes long once somebody goes on without it', async () => {
  const own = new AbortController(), never = orGone(new Promise(() => {}), own.signal)
  own.abort(new DOMException('', 'AbortError'))
  await expect(never).rejects.toMatchObject({ name: 'AbortError' })
  await expect(orGone(Promise.resolve(3), signal())).resolves.toBe(3)
  await expect(orGone(Promise.reject(new Error('gone wrong')), signal())).rejects.toThrow('gone wrong')
})
