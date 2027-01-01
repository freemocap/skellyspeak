// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import type { ConversationSnapshot, RecordingOwner, Snapshot } from '../../../generated/contracts'
import { microphoneHeld } from '../../../platform/audio/speech'
import { useSettingsStore } from '../../../state/settings/settings'
import type { Settings } from '../../../types'
import { PracticeContext } from '../session/PracticeContext'
import { CoachAnalysisPanel } from './CoachAnalysisPanel'
import { FeedbackContextForm } from './FeedbackContextForm'

const backend = vi.hoisted(() => ({ read: vi.fn(), execute: vi.fn(), watch: vi.fn() }))
const invoke = vi.hoisted(() => vi.fn())
vi.mock('@tauri-apps/api/core', () => ({ invoke }))
vi.mock('../../../platform/diagnostics/faults', () => ({ reportFault: vi.fn(), noteFault: vi.fn() }))
vi.mock('../../../platform/ipc/tauri', () => ({ isTauri: true }))
vi.mock('../../../platform/ipc/workspace', () => ({ readWorkspace: backend.read, executeAction: backend.execute, watchConversation: backend.watch, nativeError: (error: unknown) => String(error) }))
vi.mock('../../../domain/input/back', () => ({ openOverlay: () => () => {} }))
vi.mock('../progress/ConversationMap', () => ({ ConversationMap: () => null }))

const coach: RecordingOwner = { kind: 'coach', id: 'chat-1' }
/** What the microphone picks up, and what is understood of it. */
let sound: number[], understood: string | Error
const asked = (command: string) => invoke.mock.calls.filter(([name]) => name === command).map(([, args]) => args as Record<string, unknown>)
beforeEach(() => {
  vi.resetAllMocks()
  sound = [0.2, -0.2]; understood = 'Why is it tengo hambre?'
  let takes = 0
  invoke.mockImplementation(async (command: string, args?: { recordingId: string }) => {
    switch (command) {
      case 'mic_start': return { recordingId: `take-${++takes}`, samplesPerSecond: 689 }
      case 'mic_wave': return sound
      case 'mic_spectrogram': return null
      case 'mic_cancel': return
      case 'mic_transcribe': case 'mic_retry_transcription':
        if (understood instanceof Error) throw understood
        return { recordingId: args!.recordingId, owner: coach, text: understood }
      default: throw new Error(`Unexpected native command: ${command}`)
    }
  })
  const snapshot = { conversationId: 'chat-1', sessionId: 'session', revision: 7, contentRevision: '7', coachMessages: [], turns: [], messages: [], revisionSuffixCounts: [], hasOlder: false } as unknown as ConversationSnapshot
  backend.watch.mockResolvedValueOnce(snapshot).mockImplementation(() => new Promise(() => {}))
  backend.read.mockResolvedValue({ sessionId: 'session', conversations: [{ id: 'chat-1', archived: false, revision: 19 }] } as unknown as Snapshot)
  backend.execute.mockResolvedValue({ revision: 20 })
})
const autoSend = (auto_send: boolean) => useSettingsStore.setState({ settings: { auto_send } as Settings })
const panel = (props: Partial<Parameters<typeof CoachAnalysisPanel>[0]> = {}) => <CoachAnalysisPanel chatId="chat-1" targetLanguageName="Spanish" conversationBusy={false} tab="coaching" onTab={vi.fn()} draftQuestion="" onDraftConsumed={vi.fn()} pinnedTurn={null} nativeLanguageName="English" showRomanization={false} rtl={false} {...props} />
const ready = async () => { await waitFor(() => expect(screen.getByRole('button', { name: 'Say your question' })).toBeEnabled()) }
const say = async (key = 'Say your question', stop = 'Stop and transcribe recording') => {
  fireEvent.click(screen.getByRole('button', { name: key }))
  const live = await screen.findByRole('button', { name: stop })
  await waitFor(() => expect(asked('mic_wave').length).toBeGreaterThan(0))
  fireEvent.click(live)
  await waitFor(() => expect(microphoneHeld()).toBe(false))
}
const box = () => screen.getByLabelText<HTMLTextAreaElement>('Message your coach')

it('puts a spoken question into the box, to be read before it is sent', async () => {
  autoSend(false)
  render(panel()); await ready()
  fireEvent.change(box(), { target: { value: 'Tell me: ' } })
  await say()
  expect(asked('mic_start')).toEqual([{ owner: coach }])
  expect(box()).toBeVisible()
  expect(box()).toHaveValue('Tell me: Why is it tengo hambre?')
  expect(backend.execute).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Send to coach' }))
  await waitFor(() => expect(backend.execute).toHaveBeenCalledWith(expect.anything(), { kind: 'askCoach', conversationId: 'chat-1', text: 'Tell me: Why is it tengo hambre?', expectedRevision: 19 }))
})

it('asks at once where what is said is sent at once, and keeps the question if that fails', async () => {
  autoSend(true)
  render(panel()); await ready()
  await say(undefined, 'Stop and send recording')
  await waitFor(() => expect(backend.execute).toHaveBeenCalledExactlyOnceWith(expect.anything(), { kind: 'askCoach', conversationId: 'chat-1', text: 'Why is it tengo hambre?', expectedRevision: 19 }))
  await waitFor(() => expect(box()).toHaveValue(''))
  backend.execute.mockRejectedValue(new Error('Admission held'))
  await ready()
  await say(undefined, 'Stop and send recording')
  expect(await screen.findByText(/Admission held/)).toBeVisible()
  expect(box()).toHaveValue('Why is it tengo hambre?')
})

it('does not send what a recognizer makes of a silent recording, and says that nothing was heard', async () => {
  autoSend(true)
  const clock = vi.spyOn(performance, 'now')
  let now = 0
  clock.mockImplementation(() => now += 400)
  sound = [0, 0]; understood = 'Thank you.'
  render(panel()); await ready()
  await say(undefined, 'Stop and send recording')
  expect(box()).toHaveValue('Thank you.')
  expect(screen.getByText('Nothing heard')).toBeVisible()
  expect(backend.execute).not.toHaveBeenCalled()
  // Whoever goes on to write has seen it.
  fireEvent.change(box(), { target: { value: 'Why?' } })
  expect(screen.queryByText('Nothing heard')).toBeNull()
  clock.mockRestore()
})

it('says that nothing was heard when there were no words, until the next try', async () => {
  autoSend(false)
  understood = '  '
  render(panel()); await ready()
  await say()
  expect(screen.getByText('Nothing heard')).toBeVisible()
  expect(box()).toHaveValue('')
  understood = 'What is tengo?'
  await say()
  expect(screen.queryByText('Nothing heard')).toBeNull()
  expect(box()).toHaveValue('What is tengo?')
})

it('says why a question was not understood, and sends the same sound again', async () => {
  autoSend(false)
  understood = new Error('The service is unavailable.')
  render(panel()); await ready()
  await say()
  expect(screen.getByRole('alert')).toHaveTextContent('The service is unavailable.')
  understood = 'What is tengo?'
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
  await waitFor(() => expect(box()).toHaveValue('What is tengo?'))
  expect(asked('mic_retry_transcription')).toEqual([{ recordingId: 'take-1' }])
  expect(screen.queryByRole('alert')).toBeNull()
})

it.each([['the coach is put away', { visible: false }], ['somebody turns to their progress', { tab: 'progress' as const }], ['it is another talk', { chatId: 'chat-2' }]])('lets go of the microphone when %s', async (_, props) => {
  const view = render(panel()); await ready()
  fireEvent.click(screen.getByRole('button', { name: 'Say your question' }))
  await screen.findByRole('button', { name: 'Stop and transcribe recording' })
  view.rerender(panel(props))
  await waitFor(() => expect(asked('mic_cancel')).toEqual([{ recordingId: 'take-1' }]))
  await waitFor(() => expect(microphoneHeld()).toBe(false))
  expect(asked('mic_transcribe')).toEqual([])
})

it('takes what a message was meant to say as it is said, and has it checked with all of it', async () => {
  const onSubmit = vi.fn(async () => {})
  const place = { chatId: 'chat-1', selectionVersion: 0, selected: null, select: () => {} }
  render(<PracticeContext value={place}><FeedbackContextForm saved="It was yesterday." reviewing={false} onSubmit={onSubmit} /></PracticeContext>)
  understood = 'I meant my brother.'
  const check = screen.getByRole('button', { name: 'Reassess with context' })
  fireEvent.click(screen.getByRole('button', { name: 'Say what you meant' }))
  await screen.findByRole('button', { name: 'Stop and transcribe recording' })
  // What is still being said belongs to it.
  expect(check).toBeDisabled()
  fireEvent.submit(check.closest('form')!)
  expect(onSubmit).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Stop and transcribe recording' }))
  await waitFor(() => expect(screen.getByRole('textbox', { name: 'Add context' })).toHaveValue('It was yesterday. I meant my brother.'))
  expect(asked('mic_start')).toEqual([{ owner: coach }])
  await waitFor(() => expect(check).toBeEnabled())
  await act(async () => { fireEvent.click(check) })
  expect(onSubmit).toHaveBeenCalledExactlyOnceWith('It was yesterday. I meant my brother.')
})
