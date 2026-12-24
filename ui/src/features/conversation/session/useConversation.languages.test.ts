// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { answerNative, type NativeStandIn } from '../../../../tests/fixtures/native'
import { createWorkspaceStandIn, type WorkspaceStandIn } from '../../../../tests/fixtures/workspace'
import { createWorldStandIn } from '../../../../tests/fixtures/world'
import type { OpenNpcConversationResult } from '../../../generated/contracts'
import type { Settings } from '../../../types'

const fault = vi.hoisted(() => vi.fn())
vi.mock('../../../platform/diagnostics/faults', () => ({ reportFault: fault }))
import { useConversation } from './useConversation'

/** Settings as they follow the last used conversation: its language, explained in English. */
const speaking = (target_language: string) => ({ target_language, native_language: 'english' }) as Settings

let workspace: WorkspaceStandIn
let native: NativeStandIn
let spanish: string
let japanese: string
beforeEach(() => {
  fault.mockReset()
  workspace = createWorkspaceStandIn({ world: createWorldStandIn({ villages: ['kyoto-lanes'] }) })
  native = answerNative(workspace.answer)
  spanish = workspace.snapshot.conversations[0].id
  japanese = (workspace.answer('open_npc_conversation', { villageId: 'village-1', npcId: 'village-1:shopkeeper' }) as OpenNpcConversationResult).conversationId
})
const open = () => renderHook(({ settings }) => useConversation({ settings, setHistoryOpen: () => {}, resetView: () => {} }), { initialProps: { settings: speaking('spanish') } })

describe('walking into a chat in another language', () => {
  it('stays in it when the settings catch up', async () => {
    const { result, rerender } = open()
    await waitFor(() => expect(result.current.currentChatId).toBe(spanish))
    await act(async () => { await result.current.openChat(japanese) })
    const shown: (string | null)[] = []
    rerender({ settings: speaking('japanese') })
    shown.push(result.current.currentChatId)
    await waitFor(() => expect(result.current.chats.map(chat => chat.id)).toEqual([japanese]))
    shown.push(result.current.currentChatId)
    // Not even for a moment does it fall back to nothing, or to the chat before.
    expect(shown).toEqual([japanese, japanese])
    expect(fault).not.toHaveBeenCalled()
  })

  it('is not pulled back out by the directory still being read', async () => {
    const release = native.hold('get_snapshot')
    const { result } = open()
    await waitFor(() => expect(native.asked('get_snapshot')).toHaveLength(1))
    await act(async () => { await result.current.openChat(japanese) })
    await act(async () => { release() })
    expect(result.current.currentChatId).toBe(japanese)
  })
})

it('turns to the last chat in a language chosen from the settings', async () => {
  const { result, rerender } = open()
  await waitFor(() => expect(result.current.currentChatId).toBe(spanish))
  rerender({ settings: speaking('japanese') })
  expect(result.current.currentChatId).toBeNull()
  await waitFor(() => expect(result.current.currentChatId).toBe(japanese))
})
