// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
const invoke = vi.hoisted(() => vi.fn(async () => ({})))
vi.mock('../ipc/tauri', () => ({ isTauri: true }))
vi.mock('@tauri-apps/api/core', () => ({ invoke }))
import { installInterfaceResources, noteAppMounted } from './interface-resources'
import { aboutBytes, noteRequest, takeRequests } from './requests'
import { countedResources, countsFor } from './resources'

interface Sent { event: { eventName: string; diagnostics: Record<string, unknown> & { requests: Record<string, unknown> } } }
const records = () => (invoke.mock.calls as unknown as [string, Sent][]).map(([, { event }]) => event).filter(({ eventName }) => eventName === 'interface_resources')
let undo: () => void
beforeEach(() => { vi.useFakeTimers(); invoke.mockClear(); sessionStorage.clear(); takeRequests(); undo = installInterfaceResources() })
afterEach(() => { undo(); vi.useRealTimers() })

it('makes one record a minute of everything that was asked, and none when nothing was', () => {
  vi.advanceTimersByTime(300_000)
  expect(records()).toEqual([])
  noteAppMounted()
  for (const took of [10, 30, 20]) noteRequest('get_snapshot', took, undefined, { text: 'PRIVATE' })
  noteRequest('execute_command', 5, { command: 'PRIVATE' }, null)
  vi.advanceTimersByTime(59_000)
  expect(records()).toHaveLength(0)
  vi.advanceTimersByTime(1_000)
  expect(records()).toHaveLength(1)
  expect(records()[0].diagnostics).toMatchObject({ app_mounts: 1, requests: { get_snapshot: { count: 3, median_ms: 20, longest_ms: 30, about_bytes_sent: 0 }, execute_command: { count: 1 } } })
  expect(JSON.stringify(records())).not.toContain('PRIVATE')
  vi.advanceTimersByTime(300_000)
  expect(records()).toHaveLength(1)
})

it('tells what it has when the app goes to the background, and only then', () => {
  const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
  document.dispatchEvent(new Event('visibilitychange'))
  expect(records()).toHaveLength(0)
  noteRequest('get_snapshot', 1, undefined, null)
  document.dispatchEvent(new Event('visibilitychange'))
  document.dispatchEvent(new Event('visibilitychange'))
  expect(records()).toHaveLength(1)
  visibility.mockRestore()
})

it('counts what others hold for as long as they hold it', () => {
  let size = 100
  const first = countsFor('town canvas', () => size), second = countsFor('town canvas', () => 50)
  countsFor('sprites', () => 1000)()
  expect(countedResources()).toEqual([{ name: 'town canvas', items: 2, bytes: 150 }])
  size = 10; second()
  expect(countedResources()).toEqual([{ name: 'town canvas', items: 1, bytes: 10 }])
  first()
  expect(countedResources()).toEqual([])
})

it('judges the size of something large by a part of it', () => {
  const list = Array.from({ length: 5000 }, (_, at) => ({ id: `turn-${at}`, text: 'Hola, me llamo Ana', at })), real = JSON.stringify(list).length
  expect(aboutBytes(list) / real).toBeGreaterThan(0.8)
  expect(aboutBytes(list) / real).toBeLessThan(1.25)
  expect(aboutBytes(null)).toBeLessThan(10)
})
