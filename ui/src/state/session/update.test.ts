// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from 'vitest'
import { reportFault } from '../../platform/diagnostics/faults'
import { checkForUpdate, type InstallableUpdate, type UpdateCheck } from '../../platform/updates/updater'
import { ANSWER_HOLDS_MS, forgetUpdates, useUpdateStore } from './update'

vi.mock('../../platform/updates/updater', () => ({ checkForUpdate: vi.fn(), restartIntoUpdate: vi.fn(), runningApp: vi.fn() }))
vi.mock('../../platform/diagnostics/faults', () => ({ reportFault: vi.fn() }))
vi.mock('../../platform/diagnostics/log', () => ({ logInfo: vi.fn() }))

const NONE: UpdateCheck = { kind: 'current', currentVersion: '5.3.1', channel: 'install' }
const newer = (version: string, install: InstallableUpdate['install'] = async () => {}): UpdateCheck => ({ kind: 'install', channel: 'install', version, currentVersion: '5.3.1', notes: '', install })
const store = () => useUpdateStore.getState()
beforeEach(() => {
  vi.resetAllMocks()
  vi.useFakeTimers({ now: 0 })
  forgetUpdates()
})

it('says by itself only that there is something new, and answers whoever asks', async () => {
  vi.mocked(checkForUpdate).mockResolvedValue(NONE)
  await store().check(false)
  expect(store()).toMatchObject({ stage: 'idle', running: { version: '5.3.1', channel: 'install' } })
  await store().check(true)
  expect(store().stage).toBe('none')
})

it('answers somebody who asks while it is asking by itself', async () => {
  let answer = (_: UpdateCheck) => {}
  vi.mocked(checkForUpdate).mockReturnValue(new Promise(done => { answer = done }))
  const first = store().check(false)
  await store().check(true)
  answer(NONE)
  await first
  expect(store().stage).toBe('none')
  expect(checkForUpdate).toHaveBeenCalledOnce()
})

it('asks again when its answer is old, and not before', async () => {
  vi.mocked(checkForUpdate).mockResolvedValue(NONE)
  await store().check(false)
  vi.setSystemTime(ANSWER_HOLDS_MS - 1)
  await store().check(false)
  expect(checkForUpdate).toHaveBeenCalledOnce()
  vi.mocked(checkForUpdate).mockResolvedValue(newer('5.4.0'))
  vi.setSystemTime(ANSWER_HOLDS_MS)
  await store().check(false)
  expect(store()).toMatchObject({ stage: 'offered', offer: { version: '5.4.0' } })
})

it('does not come back with a version that was put off, unless it is asked for or there is a newer one', async () => {
  vi.mocked(checkForUpdate).mockResolvedValue(newer('5.4.0'))
  await store().check(false)
  store().dismiss()
  vi.setSystemTime(ANSWER_HOLDS_MS)
  await store().check(false)
  expect(store().stage).toBe('idle')
  await store().check(true)
  expect(store().stage).toBe('offered')
  store().dismiss()
  vi.mocked(checkForUpdate).mockResolvedValue(newer('5.4.1'))
  vi.setSystemTime(3 * ANSWER_HOLDS_MS)
  await store().check(false)
  expect(store()).toMatchObject({ stage: 'offered', offer: { version: '5.4.1' } })
})

it('reports a check that reaches nobody, once by itself and every time to whoever asks', async () => {
  vi.mocked(checkForUpdate).mockRejectedValue(new Error('offline'))
  await store().check(false)
  expect(reportFault).toHaveBeenCalledExactlyOnceWith('Checking for updates', expect.any(Error))
  // Nothing was answered, so the next look asks again.
  await store().check(false)
  expect(checkForUpdate).toHaveBeenCalledTimes(2)
  expect(reportFault).toHaveBeenCalledOnce()
  await store().check(true)
  expect(reportFault).toHaveBeenCalledTimes(2)
  expect(store().stage).toBe('idle')
})

it('shows how much has arrived, and offers it again where the installation fails', async () => {
  const seen: (number | null)[] = []
  vi.mocked(checkForUpdate).mockResolvedValue(newer('5.4.0', async arrived => {
    arrived?.(25, 100); seen.push(store().arrived)
    arrived?.(30, null); seen.push(store().arrived)
  }))
  await store().check(false)
  await store().take()
  expect(seen).toEqual([0.25, null])
  expect(store().stage).toBe('installed')
  // What waits for a start is not looked for again.
  await store().check(true)
  expect(checkForUpdate).toHaveBeenCalledOnce()

  forgetUpdates()
  vi.mocked(checkForUpdate).mockResolvedValue(newer('5.4.0', async () => { throw new Error('signature') }))
  await store().check(false)
  await store().take()
  expect(store().stage).toBe('offered')
  expect(reportFault).toHaveBeenCalledWith('Installing update', expect.any(Error))
})
