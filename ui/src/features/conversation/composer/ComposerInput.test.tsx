// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { expect, it, vi } from 'vitest'
import { ReadingActionsContext, ReadingScopeContext } from '../../../components/reading/ReadingContext'
import { ComposerInput } from './ComposerInput'
vi.mock('../../../platform/ipc/tauri', async original => ({ ...await original<object>(), languageFor: () => null }))
const props = () => ({input:'Hola', available:true, sending:false, recording:false, transcribing:false, autoSend:true, targetLanguage:'spanish', targetLanguageName:'Español', onInput:vi.fn(),onSend:vi.fn(),onDiscardRecording:vi.fn(),onToggleRecording:vi.fn()})
it('sends with Enter while preserving Shift+Enter and IME composition', () => {
  const input = props()
  render(<ComposerInput {...input} />)
  const field = screen.getByRole('textbox', {name:'Message'})
  fireEvent.keyDown(field, {key:'Enter',shiftKey:true})
  fireEvent.keyDown(field, {key:'Enter',isComposing:true})
  fireEvent.keyDown(field, {key:'Enter',keyCode:229})
  expect(input.onSend).not.toHaveBeenCalled()
  fireEvent.keyDown(field, {key:'Enter'})
  expect(input.onSend).toHaveBeenCalledExactlyOnceWith('Hola')
})
it.each(['sending','starting','transcribing'] as const)('blocks keyboard and form sends during %s', state => {
  const input=props()
  render(<ComposerInput {...input} {...{[state]:true}} />)
  const field=screen.getByRole('textbox', {name:'Message'})
  fireEvent.keyDown(field,{key:'Enter'})
  fireEvent.submit(field.closest('form')!)
  expect(input.onSend).not.toHaveBeenCalled()
  expect(screen.getByRole('button',{name:'Send'})).toBeDisabled()
})
it('shows the stream instead of the draft while recording, and the draft again after', () => {
  const input=props()
  const view=render(<ComposerInput {...input} recording stream={<p>Live stream</p>} />)
  expect(screen.getByText('Live stream')).toBeInTheDocument()
  expect(screen.queryByRole('textbox', {name:'Message'})).toBeNull()
  expect(screen.queryByRole('button', {name:'Send'})).toBeNull()
  view.rerender(<ComposerInput {...input} />)
  expect(screen.getByRole('textbox', {name:'Message'})).toHaveValue('Hola')
})
it('has nothing to write in until there is a transcript, and offers Chat Auto as coming soon', () => {
  const input={...props(), input:''}
  const onMode=vi.fn()
  const view=render(<ComposerInput {...input} onMode={onMode} />)
  expect(screen.queryByRole('textbox', {name:'Message'})).toBeNull()
  // How the microphone is held is a setting, and stands with the others.
  expect(screen.queryByRole('radio', {name:'Auto'})).toBeNull()
  view.rerender(<ComposerInput {...input} onMode={onMode} settingsOpen />)
  fireEvent.click(screen.getByRole('radio', {name:'Auto'}))
  expect(screen.getByText('Coming soon')).toBeInTheDocument()
  expect(onMode).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('radio', {name:'Hold to talk'}))
  expect(onMode).toHaveBeenCalledExactlyOnceWith('hold')
})
it('retains distinct stop and discard controls without submitting the draft', () => {
  const input=props()
  render(<ComposerInput {...input} recording />)
  const discard = screen.getByRole('button',{name:'Discard recording'})
  const microphone = screen.getByRole('button',{name:'Stop and send recording'})
  expect(discard.closest('.voice-face')).toBeInTheDocument()
  expect(microphone.closest('.voice-face')).toBeNull()
  fireEvent.click(discard)
  fireEvent.click(microphone)
  expect(input.onDiscardRecording).toHaveBeenCalledOnce()
  expect(input.onToggleRecording).toHaveBeenCalledOnce()
  expect(input.onSend).not.toHaveBeenCalled()
})

it('keeps recording enabled with a compact model-language warning', () => {
  const input = props()
  const warning = 'The whisper-large-v3 transcription model has no language code for Irish; output may be unreliable.'
  const view = render(<ComposerInput {...input} transcriptionWarning={warning} />)
  expect(screen.getByRole('note').textContent).toBe(warning)
  expect(screen.getByRole('button', { name: 'Record audio' })).toBeEnabled()
  fireEvent.click(screen.getByRole('button', { name: 'Record audio' }))
  expect(input.onToggleRecording).toHaveBeenCalledOnce()
  view.rerender(<ComposerInput {...input} />)
  expect(screen.queryByRole('note')).toBeNull()
})
it('puts a line in front of the learner to read aloud, and keeps it there while it listens', () => {
  const input={...props(), input:''}
  const onSendUnsaid=vi.fn()
  const view=render(<ComposerInput {...input} offered={{ text: 'Un café, por favor.', whole: true }} onSendUnsaid={onSendUnsaid} stream={<p>Live stream</p>} />)
  expect(screen.getByRole('group', {name:'Read it aloud'})).toHaveTextContent('Un café, por favor.')
  fireEvent.click(screen.getByRole('button', {name:'Send it without saying it'}))
  expect(onSendUnsaid).toHaveBeenCalledOnce()
  view.rerender(<ComposerInput {...input} recording offered={{ text: 'Un café, por favor.', whole: true }} stream={<p>Live stream</p>} />)
  expect(screen.getByText('Un café, por favor.')).toBeInTheDocument()
  expect(screen.getByText('Live stream')).toBeInTheDocument()
  // The beginning of a line is nothing to send, and is read without the mark for what is missing.
  view.rerender(<ComposerInput {...input} offered={{ text: 'Me llamo …', whole: false }} />)
  expect(screen.getByText('Me llamo')).toBeInTheDocument()
  expect(screen.queryByRole('button', {name:'Send it without saying it'})).toBeNull()
  // What the learner has said stands in its place.
  view.rerender(<ComposerInput {...props()} offered={{ text: 'Un café, por favor.', whole: true }} />)
  expect(screen.getByRole('textbox', {name:'Message'})).toHaveValue('Hola')
  expect(screen.queryByText('Un café, por favor.')).toBeNull()
})
it('has a line to read aloud as a message with its tools, which is not read out while the microphone listens', () => {
  const input={...props(), input:''}, speak=vi.fn(), onDropOffered=vi.fn()
  const offered={ text: 'Un café, por favor.', whole: true, about: { romanized: null, meaning: 'A coffee, please.' } }
  const line=(recording: boolean) => <ReadingActionsContext value={{ inspect: vi.fn(), speak, stop: vi.fn(), speaking: null }}><ReadingScopeContext value={{ language: 'spanish', variety: null, explanation: 'english', explanationVariety: null }}>
    <ComposerInput {...input} recording={recording} offered={offered} shown={{ meanings: true, sounds: false }} onDropOffered={onDropOffered} onSendUnsaid={vi.fn()} /></ReadingScopeContext></ReadingActionsContext>
  const view=render(line(false)), group=screen.getByRole('group', {name:'Read it aloud'})
  const tools=() => [...group.querySelectorAll('.message-tools button')].map(button => button.getAttribute('aria-label'))
  expect(tools()).toEqual(['Play', 'Translate', 'Words', 'Pronunciation', 'Say something else', 'Send it without saying it'])
  expect(group).toHaveTextContent('A coffee, please.')
  fireEvent.click(screen.getByRole('button', {name:'Play'}))
  expect(speak).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ text: offered.text }))
  fireEvent.click(screen.getByRole('button', {name:'Say something else'}))
  expect(onDropOffered).toHaveBeenCalledOnce()
  // Everything keeps its place, and only what would be heard with it or take the line away is out of reach.
  view.rerender(line(true))
  expect(tools()).toEqual(['Play', 'Translate', 'Words', 'Pronunciation'])
  expect(screen.getByRole('button', {name:'Play'})).toBeDisabled()
  expect(group).toHaveTextContent('A coffee, please.')
})
it('shows what could be said above the recorder and never in it, until something is there to send or to read aloud', () => {
  const input={...props(), input:''}, lead=<p>Say hola</p>
  const view=render(<ComposerInput {...input} lead={lead} />)
  expect(screen.getByText('Say hola').closest('.voice-panel')).toBeNull()
  view.rerender(<ComposerInput {...input} lead={lead} recording stream={<p>Live stream</p>} />)
  expect(screen.getByText('Say hola').closest('.voice-panel')).toBeNull()
  expect(screen.getByText('Live stream').closest('.voice-face')).not.toBeNull()
  view.rerender(<ComposerInput {...input} lead={lead} offered={{ text: 'Un té.', whole: true }} />)
  expect(screen.queryByText('Say hola')).toBeNull()
  view.rerender(<ComposerInput {...props()} lead={lead} />)
  expect(screen.queryByText('Say hola')).toBeNull()
  expect(screen.getByRole('textbox', {name:'Message'})).toHaveValue('Hola')
})

it('has the same parts in the same places at rest and while it listens: the stream in its face, and the controls under it', () => {
  const input={...props(), input:''}, controls=(own: ReactNode) => <><button type="button">Around it</button>{own}</>
  const parts=()=>[...document.querySelector('.voice-grid')!.children].map(part=>part.className)
  const view=render(<ComposerInput {...input} controls={controls} stream={<p>Live stream</p>} />)
  const atRest=parts()
  expect(atRest).toEqual(['voice-face','voice-pad','voice-controls one-row'])
  for (const recording of [true, false]) {
    view.rerender(<ComposerInput {...input} controls={controls} recording={recording} stream={<p>Live stream</p>} />)
    expect(parts()).toEqual(atRest)
    expect(screen.getByRole('button', {name:'Around it'}).closest('.one-row')).toContainElement(screen.getByRole('button', {name:'Recording settings'}))
    expect(screen.getByText('Live stream').closest('.voice-face')).not.toBeNull()
  }
})

it('points at the microphone until there is something to show, with the greeting to begin with', () => {
  const input={...props(), input:''}
  const view=render(<ComposerInput {...input} />)
  expect(document.querySelector('.voice-face .voice-prompt')).toHaveAttribute('aria-hidden','true')
  view.rerender(<ComposerInput {...input} prompt="Say hola" />)
  expect(document.querySelector('.voice-face .voice-prompt')).toHaveTextContent('Say hola')
  view.rerender(<ComposerInput {...input} prompt="Say hola" stream={<p>What was said last</p>} />)
  expect(document.querySelector('.voice-prompt')).toBeNull()
})

it('shows startup feedback, blocks repeat taps and preserves Hold release', () => {
  const input = props()
  const onHoldEnd = vi.fn()
  const { rerender } = render(<ComposerInput {...input} starting />)
  const pad = screen.getByRole('button', { name: 'Starting…' })
  expect(pad).toBeDisabled()
  expect(pad).toHaveAttribute('aria-busy', 'true')
  expect(pad.querySelector('.activity-spinner')).not.toBeNull()
  fireEvent.click(pad)
  expect(input.onToggleRecording).not.toHaveBeenCalled()
  rerender(<ComposerInput {...input} starting mode="hold" onHoldStart={vi.fn()} onHoldEnd={onHoldEnd} />)
  expect(pad).not.toBeDisabled()
  fireEvent.pointerUp(pad)
  expect(onHoldEnd).toHaveBeenCalledOnce()
})
