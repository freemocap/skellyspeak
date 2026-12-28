// @vitest-environment jsdom
import { mockWindows } from '@tauri-apps/api/mocks'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { answerNative, type NativeStandIn } from '../../tests/fixtures/native'
import { until } from '../../tests/fixtures/pace'
import { createWorkspaceStandIn, type WorkspaceOptions } from '../../tests/fixtures/workspace'
import { createWorldStandIn } from '../../tests/fixtures/world'
import { GH, GW } from '../domain/world/globe-grid'
import { loadLanguages } from '../platform/ipc/tauri'
import { initStores } from '../state/init'
import { useNavigationStore } from '../state/navigation/navigation'
import { forgetUpdates } from '../state/session/update'
import App from './App'

/// A published app that is older than the newest release, from its first screen on.

vi.hoisted(() => { Object.assign(window, { __TAURI_INTERNALS__: {} }) })
vi.setConfig({ testTimeout: 60_000 })
vi.mock('../features/world/overland/project', async importOriginal => ({
  ...await importOriginal<typeof import('../features/world/overland/project')>(),
  loadOverlandGlobe: async () => ({ globe: { ground: new Uint8Array(GW * GH).fill(4), height: new Uint8Array(GW * GH).fill(20), river: new Uint8Array(GW * GH) }, packed: { land: new Uint8Array(GW * GH * 3), outlines: new Uint8Array([0]) } }),
}))

const PACKAGE = 'https://github.com/freemocap/skellyspeak/releases/download/v5.4.0/SkellySpeak_5.4.0_arm64-v8a.apk'
let native: NativeStandIn
let newest: string
beforeEach(() => {
  newest = '5.4.0'
  forgetUpdates()
  vi.useFakeTimers()
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  vi.spyOn(console, 'debug').mockImplementation(() => {})
  vi.spyOn(console, 'info').mockImplementation(() => {})
  mockWindows('main')
})
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); localStorage.clear() })

async function start(options: WorkspaceOptions) {
  const workspace = createWorkspaceStandIn({ pace: 400, ...options })
  native = answerNative((command, args) => command === 'get_update_channel' ? 'download'
    : command === 'plugin:app|version' ? '5.3.1'
    : command === 'latest_github_release' ? { version: newest, url: PACKAGE, notes: '' }
    : command === 'plugin:opener|open_url' ? null
    : workspace.answer(command, args))
  await loadLanguages()
  await initStores()
  render(<App />)
}
const news = (version: string) => until(() => screen.getByText(`Version ${version} is available`).closest<HTMLElement>('.update-bar')!)

it('offers it on the first screen of somebody new, which says what is running', async () => {
  await start({ preferences: { onboarding: 'not_started', onboardingRequired: true, myLanguages: [] } })
  await until(() => screen.getByRole('button', { name: 'Begin' }))
  fireEvent.click(within(await news('5.4.0')).getByRole('button', { name: 'Update now' }))
  await until(() => expect(native.asked('plugin:opener|open_url')).toMatchObject([{ url: PACKAGE }]))
  expect(within(document.querySelector<HTMLElement>('.opening-foot')!).getByRole('button', { name: 'v5.3.1' })).toBeInTheDocument()
})

it('offers it to somebody who comes back, until they put it off', async () => {
  useNavigationStore.getState().arrive()
  await start({ language: 'spanish', world: createWorldStandIn({ villages: ['oaxaca-valley'], tiers: { welcome: 1 } }) })
  const bar = await news('5.4.0')
  expect(within(document.querySelector<HTMLElement>('.overland-welcome')!).getByRole('button', { name: 'v5.3.1' })).toBeInTheDocument()
  fireEvent.click(within(bar).getByRole('button', { name: 'Later' }))
  expect(document.querySelector('.update-bar')).toBeNull()
})

it('answers whoever asks in Settings right there, where nothing lies over it', async () => {
  newest = '5.3.1'
  await start({ language: 'spanish', world: createWorldStandIn({ villages: ['oaxaca-valley'], tiers: { welcome: 1 } }) })
  await until(() => expect(native.asked('latest_github_release')).toHaveLength(1))
  expect(document.querySelector('.update-bar')).toBeNull()
  useNavigationStore.getState().showOverlay('settings')
  const settings = await until(() => screen.getByRole('dialog', { name: 'Settings' }))
  fireEvent.click(within(settings).getByRole('button', { name: 'v5.3.1' }))
  await until(() => expect(within(settings).getByRole('status', { name: '' })).toHaveTextContent('5.3.1 is the newest version'))
})
