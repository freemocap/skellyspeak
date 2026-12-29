// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import type { ConversationSnapshot, TalkAnswered } from '../../../generated/contracts'
import { setPlaybackAllowed } from '../../../platform/audio/speech'
import { useMessageSpeech } from './useMessageSpeech'

const mocks = vi.hoisted(() => ({ hear: null as ((answer: unknown) => void) | null, invoke: vi.fn(), execute: vi.fn(), stream: vi.fn(), stop: vi.fn(), moments: vi.fn() }))
vi.mock('@tauri-apps/api/core', () => ({ invoke: mocks.invoke }))
vi.mock('../../../platform/ipc/workspace', () => ({ executeAction: mocks.execute }))
vi.mock('../../../platform/ipc/talk-answered', () => ({ onTalkAnswered: async (hear: (answer: unknown) => void) => { mocks.hear = hear; return () => { mocks.hear = null } } }))
vi.mock('../../../platform/ipc/answer-moments', () => ({ noteAnswerMoments: mocks.moments }))
vi.mock('../../../platform/diagnostics/faults', () => ({ reportFault: vi.fn(), noteFault: vi.fn() }))
vi.mock('../../../platform/audio/speech-player', () => ({ playSpeechAudio: vi.fn() }))
vi.mock('../../../platform/audio/speech-stream-player', () => ({ createSpeechStreamPlayer: mocks.stream }))

const said = { sessionId: 'session', conversationId: 'chat', messages: [{ id: 'mine', role: 'user', text: 'Hola.' }], turns: [{ id: 'turn', state: 'pending' }] } as unknown as ConversationSnapshot
const answered = { ...said, messages: [...said.messages, { id: 'answer', role: 'assistant', text: 'Buenas.' }],
  turns: [{ id: 'turn', state: 'succeeded', speech: { id: 'voice', sourceMessageId: 'answer' } }] } as unknown as ConversationSnapshot
const told: TalkAnswered = { sessionId: 'session', conversationId: 'chat', turnId: 'turn', messageId: 'answer', text: 'Buenas.', speechOperationId: 'voice' }
const chunk = { status: 'streaming', operationId: 'voice', messageId: 'answer', executionId: 'execution', sampleOffset: 0, audioBase64: 'AAAAAA==', alignment: null, delivery: null }
interface Now { snapshot: ConversationSnapshot; enabled: boolean; active: boolean; suspended: boolean; nearby: boolean }
const here: Now = { snapshot: said, enabled: true, active: true, suspended: false, nearby: false }
const listen = async (now: Partial<Now> = {}) => {
  const view = renderHook((now: Now) => useMessageSpeech(now.snapshot, 'chat', now.enabled, now.active, 1, 1, now.suspended, now.nearby), { initialProps: { ...here, ...now } })
  await waitFor(() => expect(mocks.hear).not.toBeNull())
  return view
}
const asked = () => mocks.invoke.mock.calls.filter(([command]) => command === 'read_speech_audio')

beforeEach(() => {
  vi.clearAllMocks(); setPlaybackAllowed(true)
  mocks.execute.mockResolvedValue({ entityId: null })
  mocks.invoke.mockImplementation((command: string) => command === 'read_speech_audio' && asked().length === 1 ? Promise.resolve(chunk) : new Promise(() => {}))
  mocks.stream.mockImplementation((_end, _error, _rate, _volume, observer) => {
    const handle = { append: vi.fn().mockReturnValue(2), finish: vi.fn(), stop: mocks.stop, play: vi.fn().mockResolvedValue(undefined), setRate: vi.fn(), setVolume: vi.fn() }
    observer.onReady(handle); return handle
  })
})

it('asks for the voice as soon as an answer is told, and not again when the talk brings it', async () => {
  const view = await listen()
  act(() => mocks.hear!(told))
  expect(asked()).toEqual([['read_speech_audio', { sessionId: 'session', operationId: 'voice' }]])
  expect(view.result.current).toMatchObject({ messageId: 'answer', phase: 'preparing' })
  // Its words are followed though the talk does not have them yet.
  await waitFor(() => expect(mocks.stream).toHaveBeenCalledOnce())
  expect(mocks.stream.mock.calls[0][4]).toMatchObject({ sourceText: 'Buenas.' })
  view.rerender({ ...here, snapshot: answered })
  act(() => mocks.hear!(told))
  expect(mocks.stream).toHaveBeenCalledOnce()
  expect(mocks.stop).not.toHaveBeenCalled()
})

it('still takes the voice from the talk when nothing was told', async () => {
  const view = await listen()
  view.rerender({ ...here, snapshot: answered })
  await waitFor(() => expect(mocks.stream).toHaveBeenCalledOnce())
})

it.each([
  ['nothing is read aloud', { enabled: false }, told],
  ['somebody speaks into the microphone', { suspended: true }, told],
  ['nobody looks at the talk', { active: false }, told],
  ['it belongs to another talk', {}, { ...told, conversationId: 'other' }],
  ['the workspace was opened again since', {}, { ...told, sessionId: 'before' }],
  ['it has no voice', {}, { ...told, speechOperationId: null }],
] as [string, Partial<Now>, TalkAnswered][])('leaves an answer alone while %s', async (_why, now, answer) => {
  await listen(now)
  act(() => mocks.hear!(answer))
  expect(asked()).toHaveLength(0)
})

it('says what was begun to its end when the talk closes beside them, and not from afar', async () => {
  const view = await listen({ nearby: true })
  act(() => mocks.hear!(told))
  await waitFor(() => expect(mocks.stream).toHaveBeenCalledOnce())
  view.rerender({ ...here, active: false, nearby: true })
  expect(mocks.stop).not.toHaveBeenCalled()
  expect(view.result.current.messageId).toBe('answer')
  view.rerender({ ...here, active: false, nearby: false })
  expect(mocks.stop).toHaveBeenCalledOnce()
  expect(view.result.current.messageId).toBeNull()
})

it('notes once when the voice was asked for and when it was heard', async () => {
  const view = await listen()
  act(() => mocks.hear!(told))
  await waitFor(() => expect(mocks.stream).toHaveBeenCalledOnce())
  expect(mocks.moments).not.toHaveBeenCalled()
  act(() => mocks.stream.mock.calls[0][4].onPlaying(true))
  act(() => mocks.stream.mock.calls[0][4].onPlaying(false))
  act(() => mocks.stream.mock.calls[0][4].onPlaying(true))
  act(() => view.result.current.stop())
  expect(mocks.moments).toHaveBeenCalledOnce()
  expect(mocks.moments).toHaveBeenCalledWith({ turnId: 'turn', received: expect.any(Number), asked: expect.any(Number) }, expect.any(Number))
})

it('notes a voice that was given up before it was heard', async () => {
  const view = await listen()
  act(() => mocks.hear!(told))
  act(() => view.result.current.stop())
  expect(mocks.moments).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ turnId: 'turn' }), null)
})
