import { afterEach, describe, expect, it, vi } from 'vitest'
import { drained, paced } from './work'

afterEach(() => vi.restoreAllMocks())

function* counting(steps: number, each: () => void = () => {}): Generator<void, string, void> {
  for (let step = 0; step < steps; step += 1) { each(); yield }
  return 'done'
}

describe('long jobs in short turns', () => {
  it('lets the page breathe whenever a turn has run over its budget', async () => {
    let clock = 0
    vi.spyOn(performance, 'now').mockImplementation(() => clock)
    const breathe = vi.fn(async () => { clock += 100 })
    await expect(paced(counting(10, () => { clock += 3 }), breathe, 8)).resolves.toBe('done')
    // Three steps of 3 ms go over 8 ms, so it paused after the third, sixth and ninth.
    expect(breathe).toHaveBeenCalledTimes(3)
  })

  it('gives the same answer straight through, and passes on a failure', async () => {
    expect(drained(counting(5))).toBe('done')
    const failing = counting(3, () => { throw new Error('out of paint') })
    await expect(paced(failing, async () => {})).rejects.toThrow('out of paint')
  })
})
