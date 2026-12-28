// @vitest-environment jsdom
import { expect, it, vi } from 'vitest'
const mocks = vi.hoisted(() => ({ native: vi.fn(async () => ({ answer: 'private-answer' })), record: vi.fn() }))
vi.mock('@tauri-apps/api/core', () => ({ invoke: mocks.native }))
vi.mock('../diagnostics/log', () => ({ logDiagnostic: mocks.record, logDebug: mocks.record, logError: mocks.record, logInfo: mocks.record, logWarn: mocks.record }))
import { takeRequests } from '../diagnostics/requests'
import { invoke } from './tauri'

it('counts requests by their commands, without a record for each and without credential or conversation values', async () => {
  await invoke('save_settings', { settings: { openrouter_key: 'private-key', hosted_token: 'private-token' } })
  await invoke('guided_turn', { message: 'private-conversation' })
  await invoke('guided_turn', { message: 'private-conversation' })
  expect(mocks.record).not.toHaveBeenCalled()
  const counted = takeRequests(), logged = JSON.stringify(counted)
  expect(counted).toMatchObject({ save_settings: { count: 1 }, guided_turn: { count: 2 } })
  expect(counted.guided_turn.about_bytes_received).toBeGreaterThan(20)
  expect(takeRequests()).toEqual({})
  expect(logged).not.toContain('private-answer')
  expect(logged).not.toContain('private-key')
  expect(logged).not.toContain('private-token')
  expect(logged).not.toContain('private-conversation')
})
