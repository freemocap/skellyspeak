import { act } from '@testing-library/react'
import { vi } from 'vitest'

/// Test fixture only: time for the world's screens. Walking, clouds and coins run on
/// Vitest's clock, which these turn by hand. Drawing is handed to the page between
/// frames by a real message, so every step also waits for a real turn.
/// Call `vi.useFakeTimers()` first.

const STEP_MS = 200
const realTurn = setImmediate

export async function pass(seconds: number): Promise<void> {
  for (let left = Math.ceil((seconds * 1000) / STEP_MS); left > 0; left -= 1) await act(async () => {
    vi.advanceTimersByTime(STEP_MS)
    await new Promise<void>(done => { realTurn(done) })
  })
}

/** Let time go by until this can be read without throwing, for half a minute at most. */
export async function until<T>(read: () => T, seconds = 30): Promise<T> {
  for (let left = seconds * 1000; ; left -= STEP_MS) {
    try { return read() } catch (error) { if (left <= 0) throw error }
    await pass(STEP_MS / 1000)
  }
}
