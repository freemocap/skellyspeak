// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import { answerNative, type NativeStandIn } from '../../../../tests/fixtures/native'
import { createWorkspaceStandIn, type WorkspaceStandIn } from '../../../../tests/fixtures/workspace'
import type { Command } from '../../../generated/contracts'
import type { Settings } from '../../../types'

vi.mock('../../../platform/diagnostics/faults', () => ({ reportFault: vi.fn() }))
import { useConversation } from './useConversation'

const CHANGED = 'Conversation changed. Refresh before sending.'
let workspace: WorkspaceStandIn
let native: NativeStandIn
beforeEach(() => {
  workspace = createWorkspaceStandIn()
  native = answerNative(workspace.answer)
})
const settings = { target_language: 'spanish', native_language: 'english' } as Settings
async function open() {
  const { result } = renderHook(() => useConversation({ settings, setHistoryOpen: () => {}, resetView: () => {} }))
  await waitFor(() => expect(result.current.currentChatId).not.toBeNull())
  return result
}
const sent = () => native.asked('execute_command').map(args => (args as { command: Command }).command).filter(({ action }) => action.kind === 'sendMessage')
const said = (id: string) => workspace.chat(id).messages.filter(message => message.role === 'user').map(message => message.text)

it('sends again what a result arriving at the same moment kept back', async () => {
  const chat = await open()
  native.refuse('execute_command', CHANGED, { code: 'conflict', times: 2, because: () => workspace.work(chat.current.currentChatId!) })
  await act(async () => { await chat.current.sendMessage('Me llamo Ana') })
  expect(said(chat.current.currentChatId!)).toEqual(['Me llamo Ana'])
  const attempts = sent()
  expect(attempts).toHaveLength(3)
  // Each attempt is a delivery of its own, so none can be mistaken for one already made.
  expect(new Set(attempts.map(attempt => attempt.actionId)).size).toBe(3)
})

it('gives up on a chat that never stops changing', async () => {
  const chat = await open()
  native.refuse('execute_command', CHANGED, { code: 'conflict', times: 9, because: () => workspace.work(chat.current.currentChatId!) })
  await expect(chat.current.sendMessage('Me llamo Ana')).rejects.toMatchObject({ code: 'conflict', message: CHANGED })
  expect(sent()).toHaveLength(4)
  expect(said(chat.current.currentChatId!)).toEqual([])
})

it('goes by what was read last, without another read before it', async () => {
  const chat = await open()
  const reads = native.asked('get_snapshot').length
  await act(async () => { await chat.current.sendMessage('Me llamo Ana') })
  expect(sent()).toHaveLength(1)
  expect(native.asked('get_snapshot')).toHaveLength(reads)
})

it('never repeats a message that failed for another reason', async () => {
  const chat = await open()
  native.refuse('execute_command', CHANGED, { code: 'conflict' })
  await expect(chat.current.sendMessage('Me llamo Ana')).rejects.toMatchObject({ code: 'conflict' })
  expect(sent()).toHaveLength(1)
  native.refuse('execute_command', 'The outcome is unknown.', { code: 'unknown_outcome' })
  await expect(chat.current.sendMessage('Me llamo Ana')).rejects.toMatchObject({ code: 'unknown_outcome' })
  expect(sent()).toHaveLength(2)
})
