// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import type { ConversationSnapshot } from '../../../generated/contracts'
import { useSessionStore } from '../../../state/session/session'
import { OpeningStatus } from './OpeningStatus'

it('keeps a pending bubble while native opening admission and execution arrive', () => {
  const snapshot = { opening: { kind: 'partner' }, turns: [], connection: { paused: false } } as unknown as ConversationSnapshot
  const view = render(<OpeningStatus snapshot={snapshot} onActivity={() => {}} />)
  expect(screen.getByText('Replying…')).toBeInTheDocument()
  expect(screen.queryByRole('alert')).toBeNull()
  const turn = { replacesTurnId: null, replacedBy: null, route: 'hosted', hold: null, id: 'opening', channel: 'persona_opening', state: 'pending', paused: false, operations: [], attempts: [], nativeExecutionAvailable: true }
  view.rerender(<OpeningStatus snapshot={{ ...snapshot, turns: [turn] } as ConversationSnapshot} onActivity={() => {}} />)
  expect(screen.getByText('Replying…')).toBeInTheDocument()
  view.rerender(<OpeningStatus snapshot={{ ...snapshot, turns: [{ ...turn, state: 'failed' }] } as ConversationSnapshot} onActivity={() => {}} />)
  expect(screen.getByText('Conversation opening failed.')).toBeVisible()
  expect(screen.queryByText('Replying…')).toBeNull()
})

it('says that the learner was signed out, and takes them back in', () => {
  const startHostedSignIn = vi.fn(async () => {})
  useSessionStore.setState({ signingIn: false, startHostedSignIn })
  const hold = { code: 'provider', message: 'Service HTTP 401: Your session is invalid. No automatic retry was made.', diagnostics: { response: { code: 'AUTHENTICATION_REQUIRED' } }, refusal: null }
  const turn = { replacesTurnId: null, replacedBy: null, route: 'hosted', hold, id: 'opening', channel: 'persona_opening', state: 'failed', paused: false }
  render(<OpeningStatus snapshot={{ opening: { kind: 'partner' }, turns: [turn], connection: { paused: false } } as unknown as ConversationSnapshot} onActivity={() => {}} />)
  expect(screen.getByRole('alert')).toHaveTextContent("You've been signed out")
  fireEvent.click(screen.getByRole('button', { name: 'Sign in with Google' }))
  expect(startHostedSignIn).toHaveBeenCalledOnce()
})
