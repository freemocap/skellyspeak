// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import type { TranscriptionInspectionResult, UnderstoodTake } from '../../../generated/contracts'
import { useSpokenTake } from './useSpokenTake'

const inspectTake = vi.hoisted(() => vi.fn())
vi.mock('../../../platform/ipc/last-take', () => ({ inspectTake }))
beforeEach(() => { inspectTake.mockReset() })

const take = (recordingId: string): UnderstoodTake => ({ recordingId, owner: { kind: 'conversation', id: 'talk' }, text: 'Hola' })
const seen = (recordingId: string) => ({ text: 'Hola', audioBase64: 'UklGRg==', diagnostics: null, inspection: { recordingId } }) as TranscriptionInspectionResult
const spoken = (first: UnderstoodTake | null) => renderHook(({ take }) => useSpokenTake(take), { initialProps: { take: first } })

it('has the words at once and asks for the sound only when somebody wants it, and only once', async () => {
  const { result, rerender } = spoken(null)
  expect(result.current).toBeNull()
  rerender({ take: take('first') })
  expect(result.current).toMatchObject({ recordingId: 'first', seen: null })
  expect(inspectTake).not.toHaveBeenCalled()
  inspectTake.mockResolvedValue(seen('first'))
  await act(async () => { await Promise.all([result.current!.look(), result.current!.look()]) })
  expect(inspectTake).toHaveBeenCalledExactlyOnceWith('first')
  expect(result.current!.seen).toEqual(seen('first'))
  await act(async () => { await result.current!.look() })
  expect(inspectTake).toHaveBeenCalledOnce()
})

it('shows nothing of a take that was followed by another one meanwhile', async () => {
  let come!: (result: TranscriptionInspectionResult) => void
  inspectTake.mockReturnValue(new Promise(resolve => { come = resolve }))
  const { result, rerender } = spoken(take('first'))
  let looking!: Promise<void>
  act(() => { looking = result.current!.look() })
  rerender({ take: take('second') })
  inspectTake.mockResolvedValue(seen('second'))
  await act(async () => { await result.current!.look() })
  await act(async () => { come(seen('first')); await looking })
  expect(result.current).toMatchObject({ recordingId: 'second', seen: seen('second') })
})

it('can be asked again after something went wrong', async () => {
  const { result } = spoken(take('first'))
  inspectTake.mockRejectedValueOnce(new Error('gone')).mockResolvedValueOnce(seen('another')).mockResolvedValue(seen('first'))
  await expect(result.current!.look()).rejects.toThrow('gone')
  await expect(result.current!.look()).rejects.toThrow('different recording')
  expect(result.current!.seen).toBeNull()
  await act(async () => { await result.current!.look() })
  expect(result.current!.seen).toEqual(seen('first'))
})
