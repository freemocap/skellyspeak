// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useRef, useState } from 'react'
import { beforeEach, expect, it, vi } from 'vitest'
import { ANSWER_LINES } from '../../../../../tests/fixtures/answer-lines'
import { wordsAt } from '../../../../../tests/fixtures/words-to-build'
import type { AnswerLinesView } from '../../../../domain/conversation/answer-lines'
import { unreportedInput, type InputEvidence } from '../../../../domain/learning/evidence/skills'
import type { LanguageSupport } from '../../../../generated/contracts'
import type { LanguageInfo } from '../../../../platform/ipc/tauri'
import { useAnswerWaysStore } from '../../../../state/settings/answer-ways'
import { AnswerComposer } from './AnswerComposer'
import { AnswerSwitch } from './AnswerSwitch'
import { useAnswering } from './useAnswering'

const native = vi.hoisted(() => ({ execute: vi.fn(), microphones: vi.fn() }))
vi.mock('../../../../platform/ipc/workspace', async original => ({ ...await original<object>(), readWorkspace: async () => ({ sessionId: 'session' }), executeAction: native.execute }))
vi.mock('../../../../platform/audio/microphones', () => ({ listMicrophones: native.microphones }))

const NO_FORMS = { state: null, error: null }
const NOTHING: AnswerLinesView = { picked: { lines: null, state: null, error: null }, built: { lines: null, state: null, error: null, forms: NO_FORMS } }
const THERE: AnswerLinesView = { picked: { lines: ANSWER_LINES.spanish.pick, state: 'succeeded', error: null }, built: { lines: ANSWER_LINES.spanish.build, state: 'succeeded', error: null, forms: { state: 'succeeded', error: null } } }
const language = (hears: LanguageSupport['hears'] = 'well') => ({ code: 'spanish', transcriptionLanguage: 'es', support: { level: 'full', hears, misheard: 5, speaks: true, writes: true } }) as unknown as LanguageInfo
const MICROPHONE = { source: 'native', devices: [{ id: 'one', label: 'One', isDefault: true, channels: 1, sampleRate: 48_000, unavailable: null }] }

const submit = vi.fn<(text: string, evidence: InputEvidence) => void>()
const seen: { take?: (text: string, whole: boolean) => void; made?: (text: string) => InputEvidence; evidence?: { current: InputEvidence } } = {}
function Answer({ message = { id: 'one', lines: NOTHING }, hears, greeting = null, busy = false, editing = false }: { message?: { id: string; lines: AnswerLinesView } | null; hears?: LanguageSupport['hears']; greeting?: { text: string; romanized: null } | null; busy?: boolean; editing?: boolean }) {
  const [input, setInput] = useState('')
  const evidence = useRef<InputEvidence>(unreportedInput())
  const answering = useAnswering({ language: language(hears), device: null, recording: false, editing, evidence, onInput: setInput, field: () => document.querySelector('textarea'), about: message?.id ?? '', submit })
  Object.assign(seen, { take: answering.take, made: answering.made, evidence })
  return <><AnswerSwitch here={{ ...answering.here, way: answering.way }} saying={answering.saying} onChoose={answering.choose} /><AnswerComposer answering={answering} message={message} greeting={greeting} script={{ lang: 'es', dir: 'ltr', latin: false }} easy={false} pays={null} busy={busy} active
    voice={{ input, available: true, sending: busy, recording: false, transcribing: false, autoSend: false, targetLanguageName: 'Español', onInput: setInput, onSend: text => submit(text, answering.made(text)), onDiscardRecording: vi.fn(), onToggleRecording: vi.fn() }} /></>
}
const choose = (way: 'said' | 'typed' | 'built' | 'picked') => act(() => useAnswerWaysStore.getState().choose(way))
beforeEach(() => { localStorage.clear(); submit.mockReset(); native.execute.mockReset().mockResolvedValue({}); native.microphones.mockReset().mockResolvedValue(MICROPHONE) })

it('asks for lines once for each message, and only for somebody who wants them', async () => {
  const view = render(<Answer />)
  await act(async () => {})
  expect(native.execute).not.toHaveBeenCalled()
  choose('picked')
  await waitFor(() => expect(native.execute).toHaveBeenCalledExactlyOnceWith({ sessionId: 'session' }, { kind: 'requestAnswerLines', messageId: 'one', lines: 'pick', again: false }))
  expect(screen.getByText('Writing your lines…')).toBeInTheDocument()
  view.rerender(<Answer message={{ id: 'one', lines: { ...NOTHING, picked: { lines: null, state: 'running', error: null } } }} />)
  // Nothing is asked for while their answer is on its way, and then for the new message.
  view.rerender(<Answer busy />)
  view.rerender(<Answer message={{ id: 'two', lines: NOTHING }} />)
  await waitFor(() => expect(native.execute).toHaveBeenCalledTimes(2))
  expect(native.execute.mock.lastCall![1]).toMatchObject({ messageId: 'two' })
  choose('built')
  await waitFor(() => expect(native.execute.mock.lastCall![1]).toMatchObject({ messageId: 'two', lines: 'build' }))
  expect(screen.getByText('Choosing your words…')).toBeInTheDocument()
  // The line lies there already, and nothing can be sent yet.
  expect(screen.getByText('Press words, in the order you would say them')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Send this line' })).toBeDisabled()
})

it('has the missing forms written once more, and leaves the words where they are', async () => {
  const { first } = wordsAt(ANSWER_LINES.spanish.build, 'beginner')
  choose('built')
  render(<Answer message={{ id: 'one', lines: { ...THERE, built: { lines: first, state: 'succeeded', error: null, forms: { state: 'failed', error: '{}' } } } }} />)
  await act(async () => {})
  expect(native.execute).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: /^pan$/ }))
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
  await waitFor(() => expect(native.execute).toHaveBeenCalledExactlyOnceWith({ sessionId: 'session' }, { kind: 'requestAnswerLines', messageId: 'one', lines: 'build', again: true }))
  expect(screen.getByRole('button', { name: 'Send this line' })).toBeEnabled()
})

it('begins a new line when other words lie there', async () => {
  const words = ANSWER_LINES.spanish.build, answer = (lines: typeof words) => <Answer message={{ id: 'one', lines: { ...THERE, built: { ...THERE.built, lines } } }} />
  choose('built')
  const view = render(answer(words))
  await act(async () => {})
  fireEvent.click(screen.getByRole('button', { name: /^qué$/ }))
  expect(screen.getByRole('button', { name: 'Send this line' })).toBeEnabled()
  // The same words with more of their forms leave it as it is.
  view.rerender(answer({ ...words, words: words.words.map(word => ({ ...word })) }))
  expect(screen.getByRole('button', { name: 'Send this line' })).toBeEnabled()
  view.rerender(answer({ ...words, words: words.words.slice(0, 5) }))
  expect(screen.getByRole('button', { name: 'Send this line' })).toBeDisabled()
})

it('says so when none came about, and writes others when that is asked for', async () => {
  choose('picked')
  render(<Answer message={{ id: 'one', lines: { ...NOTHING, picked: { lines: null, state: 'failed', error: '{"message":"Requested assistance did not complete."}' } } }} />)
  await act(async () => {})
  expect(native.execute).not.toHaveBeenCalled()
  expect(screen.getByText('No lines came')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
  await waitFor(() => expect(native.execute).toHaveBeenCalledExactlyOnceWith({ sessionId: 'session' }, { kind: 'requestAnswerLines', messageId: 'one', lines: 'pick', again: true }))
})

it('keeps with every message how it was made', async () => {
  choose('picked')
  const view = render(<Answer message={{ id: 'one', lines: THERE }} />)
  await act(async () => {})
  fireEvent.click(screen.getByRole('button', { name: /^Es café/ }))
  fireEvent.click(screen.getByRole('button', { name: /^Un café/ }))
  expect(submit).toHaveBeenLastCalledWith('Un café americano, por favor.', { modality: 'text', suggestion: true, scaffold: false, revision: false, way: 'picked', missed: 1 })
  choose('built')
  fireEvent.click(screen.getByRole('button', { name: /^chocolate/ }))
  fireEvent.click(screen.getByRole('button', { name: 'Send this line' }))
  expect(submit).toHaveBeenLastCalledWith('Chocolate.', { modality: 'text', suggestion: false, scaffold: true, revision: false, way: 'built' })
  choose('typed')
  fireEvent.change(screen.getByRole('textbox', { name: 'Message' }), { target: { value: 'Un té.' } })
  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
  expect(submit).toHaveBeenLastCalledWith('Un té.', { modality: 'text', suggestion: false, scaffold: false, revision: false, way: 'typed' })
  view.unmount()
})

it('gives a line to whoever talks to read aloud, to whoever writes to go on with, and says it for whoever picks', async () => {
  render(<Answer message={{ id: 'one', lines: THERE }} />)
  await act(async () => {})
  act(() => seen.take!('Un café.', true))
  expect(screen.getByText('Un café.').closest('.voice-offered')).not.toBeNull()
  // Said, it is theirs, though the words were given to them. Unsaid, it is a line they have picked.
  seen.evidence!.current = { ...unreportedInput(), modality: 'speech_transcript' }
  expect(seen.made!('Un café')).toMatchObject({ modality: 'speech_transcript', way: 'said', suggestion: true })
  fireEvent.click(screen.getByRole('button', { name: 'Send it without saying it' }))
  expect(submit).toHaveBeenLastCalledWith('Un café.', expect.objectContaining({ modality: 'text', way: 'picked' }))
  expect(screen.queryByText('Un café.')).toBeNull()

  seen.evidence!.current = unreportedInput()
  choose('typed')
  act(() => seen.take!('Un té.', true))
  expect(screen.getByRole('textbox', { name: 'Message' })).toHaveValue('Un té.')
  // Sent as it is, there is nothing of their own in it.
  expect(seen.made!('Un té.')).toMatchObject({ way: 'picked', suggestion: true })
  expect(seen.made!('Un té con leche.')).toMatchObject({ way: 'typed', suggestion: true })

  submit.mockReset()
  choose('built')
  act(() => seen.take!('¡Adiós!', true))
  expect(submit).toHaveBeenCalledExactlyOnceWith('¡Adiós!', expect.objectContaining({ way: 'picked' }))
  // The beginning of a line is to be finished in writing.
  act(() => seen.take!('Me llamo …', false))
  expect(screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Message' }).value).toContain('Me llamo ')
})

it('goes over to writing where a line leaves something open', async () => {
  choose('picked')
  const open = { text: 'Me llamo …', romanized: null, meaning: 'My name is …', answers: true, instead: null }
  render(<Answer message={{ id: 'one', lines: { ...THERE, picked: { ...THERE.picked, lines: { lines: [open] } } } }} />)
  await act(async () => {})
  fireEvent.click(screen.getByRole('button', { name: /^Me llamo/ }))
  expect(submit).not.toHaveBeenCalled()
  expect(screen.getByRole('textbox', { name: 'Message' })).toHaveValue('Me llamo ')
  expect(seen.made!('Me llamo Ana')).toMatchObject({ way: 'typed', scaffold: true })
})

it('begins with writing where there is no microphone, and says what else there is', async () => {
  native.microphones.mockResolvedValue({ source: 'native', devices: [] })
  render(<Answer />)
  await waitFor(() => expect(screen.getByRole('textbox', { name: 'Message' })).toBeInTheDocument())
  fireEvent.click(screen.getByRole('radio', { name: 'Say it' }))
  expect(screen.getByText('There is no microphone here')).toBeInTheDocument()
  expect(screen.getByRole('textbox', { name: 'Message' })).toBeInTheDocument()
})

it('does not begin with a microphone that mostly mishears the language', async () => {
  const view = render(<Answer hears="poorly" />)
  await act(async () => {})
  expect(screen.getByRole('textbox', { name: 'Message' })).toBeInTheDocument()
  fireEvent.click(screen.getByRole('radio', { name: 'Say it' }))
  expect(screen.getByRole('button', { name: 'Record audio' })).toBeInTheDocument()
  view.rerender(<Answer hears="no" />)
  expect(screen.queryByRole('button', { name: 'Record audio' })).toBeNull()
})

it('puts an earlier message right in words, whichever way is in use', async () => {
  choose('picked')
  const view = render(<Answer message={{ id: 'one', lines: THERE }} editing />)
  await act(async () => {})
  expect(screen.getByRole('textbox', { name: 'Message' })).toBeInTheDocument()
  view.rerender(<Answer message={{ id: 'one', lines: THERE }} />)
  expect(screen.getByRole('list', { name: 'Lines to pick from' })).toBeInTheDocument()
})

it('has a greeting to begin with, and says what the lines mean when that is asked for', async () => {
  choose('picked')
  const view = render(<Answer message={null} greeting={{ text: '¡Hola!', romanized: null }} />)
  await act(async () => {})
  fireEvent.click(screen.getByRole('button', { name: '¡Hola!' }))
  expect(submit).toHaveBeenCalledExactlyOnceWith('¡Hola!', expect.objectContaining({ way: 'picked' }))
  expect(native.execute).not.toHaveBeenCalled()
  view.rerender(<Answer message={{ id: 'one', lines: THERE }} />)
  expect(screen.queryByText('A coffee, please.')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'What they mean' }))
  expect(screen.getByText('A coffee, please.')).toBeInTheDocument()
})
