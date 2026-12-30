// @vitest-environment jsdom
import { renderHook, waitFor } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import type { ListeningStatus } from '../../generated/contracts'
import { useClipPreview } from './useClipPreview'

const native = vi.hoisted(() => ({ invoke: vi.fn() }))
vi.mock('../../platform/ipc/native', () => ({ invoke: native.invoke }))
beforeEach(() => { native.invoke.mockReset().mockImplementation(async (_: string, { takeId }: { takeId: string }) => ({ of: takeId })) })

const status = (recordingId: string, ...takes: string[]) => ({ recordingId, takes: takes.map((id, nth) => ({ recordingId: id, number: nth + 1 })) }) as unknown as ListeningStatus

it('shows what was just said, and never under another line than the one it was said for', async () => {
  const { result, rerender } = renderHook(({ owner, now }: { owner: string; now: ListeningStatus | null }) => useClipPreview(owner, now), { initialProps: { owner: 'el pan', now: status('one', 'first') } })
  await waitFor(() => expect(result.current.preview?.recordingId).toBe('first'))
  // The next line comes, and the recorder still shows what was said before.
  rerender({ owner: 'la mesa', now: status('one', 'first') })
  await new Promise(done => setTimeout(done, 20))
  expect(result.current.preview).toBeNull()
  rerender({ owner: 'la mesa', now: status('two', 'second') })
  await waitFor(() => expect(result.current.preview?.recordingId).toBe('second'))
})
