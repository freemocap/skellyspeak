// @vitest-environment jsdom
import { renderHook } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { ConversationSnapshot } from '../../../generated/contracts'
import { useWorldStore } from '../../../state/world/world'
import { useVillageReading } from './useVillageReading'

const refresh = vi.fn(async () => {})
beforeEach(() => { vi.useFakeTimers(); refresh.mockClear(); useWorldStore.setState({ refresh }) })
afterEach(() => { vi.useRealTimers(); useWorldStore.setState(useWorldStore.getInitialState()) })

const talk = (revision: number, ...states: string[]) => ({ revision, turns: states.map(state => ({ state })) }) as unknown as ConversationSnapshot
const here = { visiting: true, conversationId: 'talk', snapshot: talk(1, 'succeeded'), voicing: false }
function listen() {
  const view = renderHook((now: Partial<typeof here>) => useVillageReading({ ...here, ...now }), { initialProps: {} })
  expect(refresh).toHaveBeenCalledOnce()
  refresh.mockClear()
  return view
}

it('reads the village once the answer can be heard, and not while its voice is on the way', () => {
  const { rerender } = listen()
  rerender({ snapshot: talk(2, 'succeeded', 'pending') })
  rerender({ snapshot: talk(3, 'succeeded', 'succeeded'), voicing: true })
  rerender({ snapshot: talk(4, 'succeeded', 'succeeded'), voicing: true })
  vi.advanceTimersByTime(5000)
  expect(refresh).not.toHaveBeenCalled()
  rerender({ snapshot: talk(4, 'succeeded', 'succeeded') })
  expect(refresh).toHaveBeenCalledOnce()
})

it('reads it at once where nobody says anything aloud', () => {
  listen().rerender({ snapshot: talk(2, 'succeeded', 'succeeded') })
  expect(refresh).toHaveBeenCalledOnce()
})

it('reads what comes of an answer later in one go, once it rests or has gone on for long', () => {
  const { rerender } = listen()
  for (const revision of [2, 3, 4]) { rerender({ snapshot: talk(revision, 'succeeded') }); vi.advanceTimersByTime(200) }
  expect(refresh).not.toHaveBeenCalled()
  vi.advanceTimersByTime(100)
  expect(refresh).toHaveBeenCalledOnce()
  for (let revision = 5; revision < 12; revision += 1) { rerender({ snapshot: talk(revision, 'succeeded') }); vi.advanceTimersByTime(200) }
  expect(refresh).toHaveBeenCalledTimes(2)
})

it('begins anew with another talk, and leaves the village alone when nobody is in it', () => {
  const { rerender, unmount } = listen()
  rerender({ conversationId: 'another' })
  expect(refresh).toHaveBeenCalledOnce()
  rerender({ visiting: false, snapshot: talk(9, 'succeeded', 'succeeded') })
  rerender({ snapshot: talk(9, 'succeeded', 'succeeded') })
  expect(refresh).toHaveBeenCalledTimes(2)
  rerender({ snapshot: talk(10, 'succeeded', 'succeeded') })
  unmount()
  vi.advanceTimersByTime(5000)
  expect(refresh).toHaveBeenCalledTimes(2)
})
