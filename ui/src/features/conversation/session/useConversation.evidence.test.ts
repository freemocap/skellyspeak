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
    workspace.work(id, where)
    await waitFor(() => expect(result.current.snapshot!.revision).toBe(workspace.chat(id).revision))
  }
  // Once for the language, and once for the conversation on screen.
  await waitFor(() => expect(reads()).toBe(2))

  await act(async () => { await result.current.sendMessage('Me llamo Ana') })
  await waitFor(() => expect(result.current.snapshot!.turns[0].state).toBe('succeeded'))
  // The message, its answer, and what it was good for.
  await waitFor(() => expect(reads()).toBe(5))
  for (let step = 0; step < 20; step++) await work()
  expect(reads()).toBe(5)
  // Somebody the learner has just walked away from can still be thinking about what was said.
  await work('elsewhere')
  await waitFor(() => expect(reads()).toBe(6))
})
