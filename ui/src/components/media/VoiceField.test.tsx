// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import { useState, type ComponentProps } from 'react'
import { beforeEach, expect, it, vi } from 'vitest'
import { beginCapture, endCapture } from '../../platform/audio/speech'
import { createSpectrumFeed } from '../../domain/audio/spectrum-feed'
import { pressVoiceKey, VoiceField } from './VoiceField'

type Mic = ComponentProps<typeof VoiceField>['mic']
const toggleMic = vi.fn(async () => {}), cancel = vi.fn()
const mic = (now: Partial<Mic> = {}): Mic => ({ starting: false, recording: false, transcribing: false, waveSource: null, spectrum: createSpectrumFeed(), health: null, toggleMic, cancel, ...now })
function Box({ now, ...props }: { now?: Partial<Mic> } & Partial<ComponentProps<typeof VoiceField>>) {
  const [text, setText] = useState('Why')
  return <VoiceField mic={mic(now)} label="Say your question" {...props}><textarea aria-label="Question" value={text} onChange={event => setText(event.target.value)} /></VoiceField>
}
const key = () => document.querySelector<HTMLButtonElement>('.voice-key')!
beforeEach(() => { toggleMic.mockClear(); cancel.mockClear() })

it('has the picture of what is said in the place of the box, until the words are there', () => {
  const view = render(<Box />)
  expect(screen.getByRole('textbox')).toBeVisible()
  expect(document.querySelector('.live-recording')).toBeNull()
  expect(key()).toHaveAccessibleName('Say your question')
  fireEvent.click(key())
  expect(toggleMic).toHaveBeenCalledOnce()

  view.rerender(<Box now={{ recording: true }} />)
  expect(screen.queryByRole('textbox')).toBeNull()
  expect(document.querySelector('.voice-face .live-recording')).toBeInTheDocument()
  expect(key()).toHaveAccessibleName('Stop and transcribe recording')
  expect(key()).toHaveAttribute('aria-pressed', 'true')
  fireEvent.click(screen.getByRole('button', { name: 'Discard recording' }))
  expect(cancel).toHaveBeenCalledOnce()

  view.rerender(<Box now={{ transcribing: true }} />)
  expect(document.querySelector('.voice-face .live-recording')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Discard recording' })).toBeNull()
  expect(key()).toBeDisabled()
  expect(screen.getByRole('status')).toHaveTextContent('Transcribing…')

  view.rerender(<Box />)
  expect(screen.getByRole('textbox')).toBeVisible()
  expect(screen.getByRole('textbox')).toHaveValue('Why')
  expect(screen.getByRole('status')).toBeEmptyDOMElement()
})

it('says when what is said goes off at once, and when nothing is heard', () => {
  render(<Box sends now={{ recording: true, health: { signal: 'quiet', level: 0, detected: false } }} />)
  expect(key()).toHaveAccessibleName('Stop and send recording')
  expect(screen.getByRole('status')).toHaveTextContent('No sound: check mute, or move closer')
})

it('waits while another recorder has the microphone, and can always stop its own', () => {
  const view = render(<Box />)
  let other!: object
  act(() => { other = beginCapture() })
  expect(key()).toBeDisabled()
  act(() => endCapture(other))
  expect(key()).toBeEnabled()
  view.rerender(<Box disabled />)
  expect(key()).toBeDisabled()
  // The box can become unusable while somebody is still speaking into it.
  view.rerender(<Box disabled now={{ recording: true }} />)
  expect(key()).toBeEnabled()
})

it('is what the shortcut is for while it is written in or spoken into', () => {
  const view = render(<><Box /><button type="button">Elsewhere</button></>)
  const elsewhere = screen.getByRole('button', { name: 'Elsewhere' })
  expect(pressVoiceKey(elsewhere)).toBe(false)
  expect(pressVoiceKey(null)).toBe(false)
  expect(toggleMic).not.toHaveBeenCalled()
  const box = screen.getByRole('textbox')
  box.focus()
  expect(pressVoiceKey(box)).toBe(true)
  expect(toggleMic).toHaveBeenCalledTimes(1)
  // The box is out of sight now, and the shortcut ends what it began.
  view.rerender(<><Box now={{ recording: true }} /><button type="button">Elsewhere</button></>)
  elsewhere.focus()
  expect(pressVoiceKey(elsewhere)).toBe(true)
  expect(toggleMic).toHaveBeenCalledTimes(2)
  // Whoever began in the box goes on writing there.
  view.rerender(<><Box /><button type="button">Elsewhere</button></>)
  expect(screen.getByRole('textbox')).toHaveFocus()
})
