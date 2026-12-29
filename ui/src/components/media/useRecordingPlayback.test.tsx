// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import { useRecordingPlayback } from './useRecordingPlayback'

const replay = vi.hoisted(() => vi.fn())
vi.mock('../../platform/audio/reading-speech', () => ({ replaySelectionAudio: replay }))
vi.mock('./useAudibleScrub', () => ({ useAudibleScrub: () => ({ start: vi.fn(), move: vi.fn(), end: vi.fn() }) }))
beforeEach(() => { replay.mockReset().mockReturnValue(new Promise(() => {})) })

const player = (fetch?: () => Promise<unknown>) => {
  const onError = vi.fn()
  return { onError, ...renderHook(({ audio, enabled }) => useRecordingPlayback({ audio, fetch, duration: 1, enabled, rate: 1, volume: 1, onError }), { initialProps: { audio: null as string | null, enabled: true } }) }
}

it('gets a recording that is not here yet and plays it once it has come', async () => {
  const fetch = vi.fn(() => Promise.resolve())
  const { result, rerender } = player(fetch)
  await act(async () => result.current.toggle())
  expect(fetch).toHaveBeenCalledOnce()
  expect(result.current).toMatchObject({ playing: false, preparing: true })
  await act(async () => rerender({ audio: 'UklGRg==', enabled: true }))
  expect(replay).toHaveBeenCalledOnce()
  expect(replay.mock.calls[0]![0]).toBe('UklGRg==')
  expect(result.current).toMatchObject({ playing: true, preparing: false })
})

it('plays nothing that nobody waits for any longer', async () => {
  const { result, rerender } = player(() => Promise.resolve())
  await act(async () => result.current.toggle())
  await act(async () => result.current.toggle())
  expect(result.current.preparing).toBe(false)
  await act(async () => rerender({ audio: 'UklGRg==', enabled: true }))
  expect(replay).not.toHaveBeenCalled()
})

it('says when a recording cannot be had, and waits no longer', async () => {
  const gone = new Error('gone')
  const { result, onError } = player(() => Promise.reject(gone))
  await act(async () => result.current.toggle())
  expect(onError).toHaveBeenCalledExactlyOnceWith(gone)
  expect(result.current.preparing).toBe(false)
})

it('has nothing to do where there is no recording to get', async () => {
  const { result } = player()
  await act(async () => result.current.toggle())
  expect(result.current).toMatchObject({ playing: false, preparing: false })
})
