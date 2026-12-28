// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { answerNative } from '../../../../tests/fixtures/native'
import { createWorkspaceStandIn } from '../../../../tests/fixtures/workspace'
import { useSkillEvidenceStore } from '../../../state/learning/skill-evidence'
import type { Settings } from '../../../types'

vi.mock('../../../platform/diagnostics/faults', () => ({ reportFault: vi.fn() }))
import { useConversation } from './useConversation'

const settings = { target_language: 'spanish', native_language: 'english' } as Settings

it('reads the evidence again when something was learned, and not whenever the conversation changes', async () => {
  const workspace = createWorkspaceStandIn()
  const native = answerNative(workspace.answer)
  const reads = () => native.asked('get_skill_evidence').length
  useSkillEvidenceStore.getState().load('spanish', 0)
  const { result } = renderHook(() => useConversation({ settings, setHistoryOpen: () => {}, resetView: () => {} }))
  await waitFor(() => expect(result.current.snapshot).not.toBeNull())
  const id = result.current.currentChatId!
  const work = async (where?: 'elsewhere') => {
    await act(async () => { workspace.work(id, where); await new Promise(done => setTimeout(done)) })
    expect(result.current.snapshot!.revision).toBe(workspace.chat(id).revision)
  }
  // Once for the language. The conversation that is opened teaches nothing yet.
  await waitFor(() => expect(reads()).toBe(1))

  await act(async () => { await result.current.sendMessage('Me llamo Ana') })
  await waitFor(() => expect(result.current.snapshot!.turns[0].state).toBe('succeeded'))
  // Once more for all that came of the message, when it has gone quiet.
  await waitFor(() => expect(reads()).toBe(2), { timeout: 3000 })
  for (let step = 0; step < 20; step++) await work()
  await new Promise(done => setTimeout(done, 900))
  expect(reads()).toBe(2)
  // Somebody the learner has just walked away from can still be thinking about what was said.
  await work('elsewhere')
  await waitFor(() => expect(reads()).toBe(3), { timeout: 3000 })
})
