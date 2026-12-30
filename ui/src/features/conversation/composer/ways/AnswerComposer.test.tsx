// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { useRef, useState, type ReactNode } from 'react'
import { beforeEach, expect, it, vi } from 'vitest'
import { ANSWER_LINES } from '../../../../../tests/fixtures/answer-lines'
import { wordsAt } from '../../../../../tests/fixtures/words-to-build'
import { answersIn, type AnswerLinesView } from '../../../../domain/conversation/answer-lines'
import { unreportedInput, type InputEvidence } from '../../../../domain/learning/evidence/skills'
import type { LanguageSupport } from '../../../../generated/contracts'
import type { LanguageInfo } from '../../../../platform/ipc/tauri'
import { useAnswerWaysStore } from '../../../../state/settings/answer-ways'
import { useLineHelpStore, useShownHelp } from '../../../../state/settings/line-help'
import { HelpSwitches } from '../../../../components/reading/HelpSwitches'
import { AnswerComposer } from './AnswerComposer'
import { AnswerSwitch } from './AnswerSwitch'
import { useAnswering } from './useAnswering'

const native = vi.hoisted(() => ({ execute: vi.fn(), microphones: vi.fn() }))
vi.mock('../../../../platform/ipc/workspace', async original => ({ ...await original<object>(), readWorkspace: async () => ({ sessionId: 'session' }), executeAction: native.execute }))
vi.mock('../../../../platform/audio/microphones', () => ({ listMicrophones: native.microphones }))

const NO_FORMS = { state: null, error: null }
const NOTHING: AnswerLinesView = { picked: { lines: null, state: null, error: null }, built: { lines: null, state: null, error: null, forms: NO_FORMS } }
const THERE: AnswerLinesView = { picked: { lines: ANSWER_LINES.spanish.pick, state: 'succeeded', error: null }, built: { lines: ANSWER_LINES.spanish.build, state: 'succeeded', error: null, forms: { state: 'succeeded', error: null } } }
const language = (hears: LanguageSupport['hears'] = 'well') => ({ code: 'spanish', transcriptionLanguage: 'es', support: { level: 'full', hears, hearsWith: 'whisper-large-v3', heard: [], speaksWith: 'eleven_v4_turbo', writes: 'listed' } }) as unknown as LanguageInfo
const MICROPHONE = { source: 'native', devices: [{ id: 'one', label: 'One', isDefault: true, channels: 1, sampleRate: 48_000, unavailable: null }] }

const submit = vi.fn<(text: string, evidence: InputEvidence) => void>()
const seen: { take?: (text: string, whole: boolean) => void; made?: (text: string) => InputEvidence; evidence?: { current: InputEvidence } } = {}
function Answer({ message = { id: 'one', lines: NOTHING }, hears, greeting = null, busy = false, editing = false }: { message?: { id: string; lines: AnswerLinesView } | null; hears?: LanguageSupport['hears']; greeting?: { text: string; romanized: null } | null; busy?: boolean; editing?: boolean }) {
  const [input, setInput] = useState('')
  const shown = useShownHelp({ meanings: false, sounds: false })
  const unfolded = useLineHelpStore(state => state.ideas)
  const evidence = useRef<InputEvidence>(unreportedInput())
  const answering = useAnswering({ language: language(hears), device: null, recording: false, editing, evidence, onInput: setInput, field: () => document.querySelector('textarea'), about: message?.id ?? '', ideas: unfolded ? answersIn(message?.lines).map(({ text }) => text) : [], submit })
  Object.assign(seen, { take: answering.take, made: answering.made, evidence })
  const controls = (own?: ReactNode) => <><AnswerSwitch here={{ ...answering.here, way: answering.way }} saying={answering.saying} onChoose={answering.choose} /><HelpSwitches shown={shown} onShow={useLineHelpStore.getState().show} letters={false} />{own}</>
  return <AnswerComposer answering={answering} message={message} greeting={greeting} script={{ lang: 'es', dir: 'ltr' }} shown={shown} busy={busy} active lead={written => <>{written}<p>What could be said</p></>} controls={controls}
    voice={{ input, available: true, sending: busy, recording: false, transcribing: false, autoSend: false, targetLanguageName: 'Español', onInput: setInput, onSend: text => submit(text, answering.made(text)), onDiscardRecording: vi.fn(), onToggleRecording: vi.fn() }} />
}
const choose = (way: 'said' | 'typed' | 'built' | 'picked') => act(() => useAnswerWaysStore.getState().choose(way))
beforeEach(() => { localStorage.clear(); useLineHelpStore.setState({ ideas: false }); submit.mockReset(); native.execute.mockReset().mockResolvedValue({}); native.microphones.mockReset().mockResolvedValue(MICROPHONE) })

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
  expect(document.querySelector('.build-line')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Send this line' })).toBeDisabled()
})

it('has the same row of controls under it whichever way is in use, and what could be said above it', async () => {
  render(<Answer message={{ id: 'one', lines: THERE }} />)
  await act(async () => {})
  for (const way of ['said', 'typed', 'built', 'picked'] as const) {
    choose(way)
    expect(screen.getByText('What could be said').closest('.composer-ideas'), way).not.toBeNull()
    expect(screen.getByText('What could be said').closest('.voice-panel'), way).toBeNull()
    const [row] = document.querySelectorAll('.voice-controls.one-row')
    expect(row).toContainElement(screen.getByRole('radiogroup', { name: 'How to answer' }))
    expect(row).toContainElement(screen.getByRole('button', { name: 'Meanings' }))
    // Only words to build with bring ideas of their own.
    expect(Boolean(screen.queryByRole('button', { name: 'Ideas' })), way).toBe(way === 'built')
  }
})

const unfold = (ideas = true) => act(() => useLineHelpStore.getState().show({ ideas }))
const PICK = { kind: 'requestAnswerLines', messageId: 'one', lines: 'pick', again: false }
const [COFFEE, CHOCOLATE] = ['Un café americano, por favor.', 'Prefiero un chocolate bien caliente.']

it('has whole answers among the ideas of whoever talks or writes, and has them written once', async () => {
  const view = render(<Answer />)
  await act(async () => {})
  expect(native.execute).not.toHaveBeenCalled()
  unfold()
  await waitFor(() => expect(native.execute).toHaveBeenCalledExactlyOnceWith({ sessionId: 'session' }, PICK))
  const ideas = () => screen.getByRole('list', { name: 'Suggested replies' })
  expect(ideas()).toHaveTextContent('Writing reply ideas…')
  expect(ideas().closest('.composer-ideas')).toContainElement(screen.getByText('What could be said'))
  view.rerender(<Answer message={{ id: 'one', lines: THERE }} />)
  // Only those that answer. Whoever picks has the others as well, and finds all of them there already.
  for (const way of ['said', 'typed'] as const) {
    choose(way)
    expect(within(ideas()).getAllByRole('button', { name: /^Say: / }).map(key => key.getAttribute('aria-label')), way).toEqual([`Say: ${COFFEE}`, `Say: ${CHOCOLATE}`])
  }
  choose('picked')
  expect(screen.queryByRole('list', { name: 'Suggested replies' })).toBeNull()
  expect(within(screen.getByRole('list', { name: 'Lines to pick from' })).getAllByRole('listitem')).toHaveLength(4)
  choose('said')
  unfold(false)
  expect(screen.queryByRole('list', { name: 'Suggested replies' })).toBeNull()
  // While their answer is on its way there is nothing to say yet.
  unfold()
  view.rerender(<Answer message={{ id: 'one', lines: THERE }} busy />)
  expect(screen.queryByRole('list', { name: 'Suggested replies' })).toBeNull()
  expect(native.execute).toHaveBeenCalledOnce()
})

it('puts such an answer in front of whoever talks, and into the message of whoever writes', async () => {
  unfold()
  const open = { text: 'Me llamo …', romanized: null, meaning: 'My name is …', answers: true, instead: null }
  render(<Answer message={{ id: 'one', lines: { ...THERE, picked: { ...THERE.picked, lines: { lines: [...THERE.picked.lines!.lines, open] } } } }} />)
  await act(async () => {})
  fireEvent.click(screen.getByRole('button', { name: `Say: ${COFFEE}` }))
  const line = screen.getByRole('group', { name: 'Read it aloud' })
  expect(line).toHaveTextContent(COFFEE)
  expect(screen.queryByRole('list', { name: 'Suggested replies' })).toBeNull()
  fireEvent.click(within(line).getByRole('button', { name: 'Say something else' }))
  // What only they know is theirs to say.
  fireEvent.click(screen.getByRole('button', { name: 'Say: Me llamo …' }))
  expect(screen.getByRole('group', { name: 'Read it aloud' })).toHaveTextContent('Me llamo')
  expect(screen.queryByRole('button', { name: 'Send it without saying it' })).toBeNull()
  choose('typed')
  fireEvent.click(screen.getByRole('button', { name: `Say: ${CHOCOLATE}` }))
  expect(screen.getByRole('textbox', { name: 'Message' })).toHaveValue(CHOCOLATE)
})

it('knows an idea again when it is said without being taken, however it was heard', async () => {
  render(<Answer message={{ id: 'one', lines: THERE }} />)
  await act(async () => {})
  const heard = (text: string) => { seen.evidence!.current = { ...unreportedInput(), modality: 'speech_transcript' }; return seen.made!(text) }
  // Folded up they show nothing, and so nobody can have read them there.
  expect(heard('Un café americano por favor')).toMatchObject({ way: 'said', suggestion: false, scaffold: false })
  unfold()
  expect(heard('un cafe americano por favo')).toMatchObject({ way: 'said', suggestion: true, scaffold: false })
  expect(heard('Quiero ver el mar.')).toMatchObject({ way: 'said', suggestion: false, scaffold: false })
  seen.evidence!.current = unreportedInput()
  expect(seen.made!('Prefiero un chocolate bien caliente')).toMatchObject({ way: 'typed', suggestion: true })
})

it('says so when no answers came about, beside what else could be said', async () => {
  unfold()
  render(<Answer message={{ id: 'one', lines: { ...NOTHING, picked: { lines: null, state: 'failed', error: '{"message":"Requested assistance did not complete."}' } } }} />)
  await act(async () => {})
  expect(native.execute).not.toHaveBeenCalled()
  expect(screen.getByText("Couldn't load the replies")).toBeInTheDocument()
  expect(screen.getByText('What could be said')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
  await waitFor(() => expect(native.execute).toHaveBeenCalledExactlyOnceWith({ sessionId: 'session' }, { ...PICK, again: true }))
})

it('can be dragged higher in every way, each of which keeps a height of its own, and so can the ideas above it', async () => {
  render(<Answer message={{ id: 'one', lines: THERE }} />)
  await act(async () => {})
  const grip = () => screen.getByRole('separator', { name: 'Resize the answer' }), panel = () => grip().parentElement!
  const heights: Record<string, string> = {}
  for (const [nth, way] of (['said', 'typed', 'built', 'picked'] as const).entries()) {
    choose(way)
    expect(panel(), way).not.toHaveAttribute('data-sized')
    expect(panel().querySelector('.voice-panel'), way).toBeInTheDocument()
    fireEvent.keyDown(grip(), { key: 'Home' })
    for (let step = 0; step <= nth; step++) fireEvent.keyDown(grip(), { key: 'ArrowUp' })
    expect(panel(), way).toHaveAttribute('data-sized')
    heights[way] = panel().style.getPropertyValue('--panel-height')
  }
  expect(new Set(Object.values(heights)).size).toBe(4)
  // Coming back to one of them it is as high as it was left.
  for (const way of ['typed', 'built'] as const) { choose(way); expect(panel().style.getPropertyValue('--panel-height'), way).toBe(heights[way]) }
  expect(localStorage.getItem('skellyspeak_pane_chat-typed')).toBe(String(parseInt(heights.typed)))
  // A double press puts it back.
  fireEvent.doubleClick(grip())
  expect(panel()).not.toHaveAttribute('data-sized')
  const ideas = screen.getByRole('separator', { name: 'Resize the ideas' })
  expect(ideas.parentElement).toContainElement(screen.getByText('What could be said'))
  fireEvent.keyDown(ideas, { key: 'End' })
  expect(ideas.parentElement).toHaveAttribute('data-sized')
})

it('has ideas for the words behind its key, and forgets the one that was chosen when something else was said', async () => {
  choose('built')
  const view = render(<Answer message={{ id: 'one', lines: THERE }} />)
  await act(async () => {})
  const key = screen.getByRole('button', { name: 'Ideas' })
  expect(key).toHaveAttribute('aria-expanded', 'false')
  expect(screen.queryByRole('group', { name: 'Ideas' })).toBeNull()
  fireEvent.click(key)
  const ideas = screen.getByRole('group', { name: 'Ideas' })
  // They stand with everything else that could be said, over the words and not in their place.
  expect(ideas.closest('.composer-ideas')).toContainElement(screen.getByText('What could be said'))
  expect(screen.getByRole('group', { name: 'Words to build with' })).toBeInTheDocument()
  fireEvent.click(within(ideas).getByRole('button', { name: 'With milk, please' }))
  expect(screen.getByRole('group', { name: 'Your line' })).toHaveTextContent('With milk, please')
  view.rerender(<Answer message={{ id: 'two', lines: THERE }} />)
  expect(screen.getByRole('group', { name: 'Your line' })).not.toHaveTextContent('With milk, please')
})

it('has the missing forms written once more, and leaves the words where they are', async () => {
  const { first } = wordsAt(ANSWER_LINES.spanish.build, 'beginner')
  choose('built')
  render(<Answer message={{ id: 'one', lines: { ...THERE, built: { lines: first, state: 'succeeded', error: null, forms: { state: 'failed', error: '{}' } } } }} />)
  await act(async () => {})
  expect(native.execute).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Add pan' }))
  fireEvent.click(within(screen.getByRole('group', { name: 'Your line' })).getByRole('button', { name: 'pan' }))
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
  await waitFor(() => expect(native.execute).toHaveBeenCalledExactlyOnceWith({ sessionId: 'session' }, { kind: 'requestAnswerLines', messageId: 'one', lines: 'build', again: true }))
  expect(screen.getByRole('button', { name: 'Send this line' })).toBeEnabled()
})

it('begins a new line when other words lie there', async () => {
  const words = ANSWER_LINES.spanish.build, answer = (lines: typeof words) => <Answer message={{ id: 'one', lines: { ...THERE, built: { ...THERE.built, lines } } }} />
  choose('built')
  const view = render(answer(words))
  await act(async () => {})
  fireEvent.click(screen.getByRole('button', { name: 'Add qué' }))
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
  expect(screen.getByText("Couldn't load the replies")).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
  await waitFor(() => expect(native.execute).toHaveBeenCalledExactlyOnceWith({ sessionId: 'session' }, { kind: 'requestAnswerLines', messageId: 'one', lines: 'pick', again: true }))
})

it('keeps with every message how it was made', async () => {
  choose('picked')
  const view = render(<Answer message={{ id: 'one', lines: THERE }} />)
  await act(async () => {})
  fireEvent.click(screen.getByRole('button', { name: /^Say: Es café/ }))
  fireEvent.click(screen.getByRole('button', { name: /^Say: Un café/ }))
  expect(submit).toHaveBeenLastCalledWith('Un café americano, por favor.', { modality: 'text', suggestion: true, scaffold: false, revision: false, way: 'picked', missed: 1 })
  choose('built')
  fireEvent.click(screen.getByRole('button', { name: 'Add chocolate' }))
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
  fireEvent.click(screen.getByRole('button', { name: /^Say: Me llamo/ }))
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
  fireEvent.click(screen.getByRole('button', { name: 'Say: ¡Hola!' }))
  expect(submit).toHaveBeenCalledExactlyOnceWith('¡Hola!', expect.objectContaining({ way: 'picked' }))
  expect(native.execute).not.toHaveBeenCalled()
  view.rerender(<Answer message={{ id: 'one', lines: THERE }} />)
  expect(screen.queryByText('A coffee, please.')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Meanings' }))
  expect(screen.getByText('A coffee, please.')).toBeInTheDocument()
})
