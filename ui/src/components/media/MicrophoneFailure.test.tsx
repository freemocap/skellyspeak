// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { AiRetryContext } from '../feedback/AiRetry'
import { MicrophoneFailure } from './MicrophoneFailure'

const shown = (failure: unknown, retry = false) => {
  const does = { onRecordAgain: vi.fn(), onUseDefault: vi.fn(), onSignIn: vi.fn() }
  render(<MicrophoneFailure failure={failure} busy={false} {...does} onRetry={retry ? async () => {} : undefined} />)
  return does
}

it('offers the system microphone when the chosen one is gone', () => {
  const { onUseDefault } = shown({ code: 'provider', message: 'The microphone "Microphone (Yeti X)" is not connected. Pick another one in Settings, or choose System default.' })
  expect(screen.getByRole('alert')).toHaveTextContent("That microphone isn't connected")
  fireEvent.click(screen.getByRole('button', { name: "Use the system's microphone" }))
  expect(onUseDefault).toHaveBeenCalledOnce()
})

it('offers signing in again when that is what ran out, whether or not a take was kept', () => {
  const { onSignIn } = shown({ code: 'provider', message: 'Service HTTP 401: Your session is invalid.', diagnostics: { response: { code: 'AUTHENTICATION_REQUIRED' } } }, true)
  expect(screen.getByRole('alert')).toHaveTextContent("You've been signed out")
  fireEvent.click(screen.getByRole('button', { name: 'Sign in with Google' }))
  expect(onSignIn).toHaveBeenCalledOnce()
})

it('has nothing to send again unless a take was kept, whatever can be tried again around it', () => {
  const again = vi.fn()
  render(<AiRetryContext value={again}><MicrophoneFailure failure={new Error('The microphone would not start.')} busy={false} onRecordAgain={vi.fn()} onUseDefault={vi.fn()} onSignIn={vi.fn()} /></AiRetryContext>)
  expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull()
  expect(screen.getByRole('button', { name: 'Record again' })).toBeEnabled()
})

it('otherwise offers another try', () => {
  const { onRecordAgain } = shown(new Error('The microphone would not start.'))
  expect(screen.getByRole('alert')).toHaveTextContent('The microphone would not start.')
  fireEvent.click(screen.getByRole('button', { name: 'Record again' }))
  expect(onRecordAgain).toHaveBeenCalledOnce()
})
