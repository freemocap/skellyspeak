// @vitest-environment jsdom
import { mockWindows } from '@tauri-apps/api/mocks'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createMicrophoneStandIn } from '../../../tests/fixtures/microphone'
import { answerNative, type NativeStandIn } from '../../../tests/fixtures/native'
import { until } from '../../../tests/fixtures/pace'
import { createWorkspaceStandIn, type WorkspaceStandIn } from '../../../tests/fixtures/workspace'
import recordings from '../../../tools/spectrogram-fixture.json'
import { I18nProvider } from '../../components/localization/i18n'
import type { AudioInspection, Command } from '../../generated/contracts'
import { loadLanguages } from '../../platform/ipc/tauri'
import { initStores } from '../../state/init'
import { useSettingsStore } from '../../state/settings/settings'
import ConversationPage from './ConversationPage'

/// A chat and its coach as they are, each with its own recorder, on one microphone.

vi.hoisted(() => { Object.assign(window, { __TAURI_INTERNALS__: {} }) })
let workspace: WorkspaceStandIn, native: NativeStandIn
beforeEach(async () => {
  vi.useFakeTimers()
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  vi.spyOn(console, 'debug').mockImplementation(() => {})
  vi.spyOn(console, 'info').mockImplementation(() => {})
  mockWindows('main')
  workspace = createWorkspaceStandIn({ pace: 200 })
  const microphone = createMicrophoneStandIn((recordings as unknown as AudioInspection[])[0], 'Hola', owner => owner.kind === 'coach' ? { seen: (recordings as unknown as AudioInspection[])[0], text: 'Why hola?' } : null)
  native = answerNative((command, args) => { const answer = microphone.answer(command, args); return answer === undefined ? workspace.answer(command, args) : answer })
  await loadLanguages(); await initStores()
  render(<I18nProvider locale="english"><ConversationPage active nativePicker={null} mobileSurface="chat" /></I18nProvider>)
  fireEvent.click(await until(() => { const start = document.querySelector('.start-conversation-button')!; expect(start).toBeEnabled(); return start }))
  await until(() => { expect(pad()).toBeEnabled(); expect(key('Say your question')).toBeEnabled() })
})
afterEach(async () => {
  cleanup(); vi.useRealTimers()
  workspace.close(); await new Promise<void>(done => { setImmediate(done) })
  vi.restoreAllMocks(); localStorage.clear()
})
const coach = () => document.querySelector<HTMLElement>('.break')!
const pad = () => document.querySelector<HTMLButtonElement>('.voice-pad')!
const key = (name: string) => within(coach()).getByRole('button', { name })
const box = () => within(coach()).getByRole<HTMLTextAreaElement>('textbox', { name: 'Message your coach' })
const owners = () => native.asked('mic_start').map(asked => (asked as { owner: { kind: string } }).owner.kind)
const shortcut = (from: Element = document.body) => {
  const keys = useSettingsStore.getState().settings!.shortcuts.mic.split('+')
  fireEvent.keyDown(from, { key: keys.at(-1)!, ctrlKey: keys.includes('ctrl'), altKey: keys.includes('alt'), shiftKey: keys.includes('shift'), metaKey: keys.includes('meta') })
}

it('has one microphone for the chat and the coach, and the shortcut is for whoever is spoken to', async () => {
  fireEvent.click(key('Say your question'))
  await until(() => key('Stop and transcribe recording'))
  expect(owners()).toEqual(['coach'])
  expect(pad()).toBeDisabled()
  // Nobody talks into it.
  for (const play of screen.getAllByRole('button', { name: 'Play' })) expect(play).toBeDisabled()
  shortcut()
  await until(() => expect(box()).toHaveValue('Why hola?'))
  expect(owners()).toEqual(['coach'])
  expect(pad()).toBeEnabled()

  // The other way round, and whoever writes to the coach begins to speak to the coach.
  shortcut()
  await until(() => expect(pad()).toHaveAttribute('data-live', 'true'))
  expect(owners()).toEqual(['coach', 'conversation'])
  expect(key('Say your question')).toBeDisabled()
  fireEvent.click(pad())
  await until(() => expect(key('Say your question')).toBeEnabled())
  box().focus()
  shortcut(box())
  await until(() => key('Stop and transcribe recording'))
  expect(owners()).toEqual(['coach', 'conversation', 'coach'])

  // Folded away, the coach does not listen any more.
  fireEvent.click(key('Close coach'))
  await until(() => expect(native.asked('mic_cancel')).toHaveLength(1))
  await until(() => expect(pad()).toBeEnabled())
  expect(workspace.snapshot.conversations).toHaveLength(1)
  expect((native.asked('execute_command') as { command: Command }[]).some(({ command }) => command.action.kind === 'askCoach')).toBe(false)
})
