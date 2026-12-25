// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { answerNative } from '../../../../tests/fixtures/native'
import { until } from '../../../../tests/fixtures/pace'
import { createWorkspaceStandIn } from '../../../../tests/fixtures/workspace'
import { I18nProvider } from '../../../components/localization/i18n'
import type { Command } from '../../../generated/contracts'
import { loadLanguages } from '../../../platform/ipc/tauri'
import { initStores } from '../../../state/init'
import { useOnboardingStore } from '../../../state/settings/onboarding'
import { useWorldStore } from '../../../state/world/world'
import { Beginning } from './Beginning'

vi.hoisted(() => { Object.assign(window, { __TAURI_INTERNALS__: {} }) })
vi.setConfig({ testTimeout: 30_000 })
// Painting the planet takes a while, and nothing here looks at the paint.
vi.mock('../globe/studio', async () => {
  const { buildAtlas } = await import('../../../domain/world/atlas')
  const atlas = buildAtlas(180, 90)
  return { drawPlanet: async () => ({ atlas, planet: { paint() {}, overgrow: () => () => false, overrun: () => () => () => false } }) }
})

let refused: string[] = []
beforeEach(() => {
  vi.useFakeTimers()
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  vi.spyOn(console, 'debug').mockImplementation(() => {}); vi.spyOn(console, 'info').mockImplementation(() => {})
  refused = []
  useWorldStore.setState({ catalog: null, snapshot: null, error: null })
})
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); localStorage.clear() })

async function open() {
  const workspace = createWorkspaceStandIn({ preferences: { onboarding: 'not_started', onboardingRequired: true, myLanguages: [] } })
  answerNative((command, args) => {
    const what = command === 'execute_command' ? (args as { command: Command }).command.action.kind : command
    if (refused.includes(what)) throw { code: 'storage', message: `No ${what} today.`, retryable: true }
    return workspace.answer(command, args)
  })
  await loadLanguages()
  await initStores()
  function Host() { return <I18nProvider locale={useOnboardingStore(state => state.preferences!.interfaceLocale)}><Beginning /></I18nProvider> }
  render(<Host />)
}
const press = async (name: string) => { fireEvent.click(await until(() => { const button = screen.getByRole('button', { name }); expect(button).toBeEnabled(); return button })) }

it('is told in another language as soon as one is chosen', async () => {
  await open()
  await until(() => expect(screen.getByRole('button', { name: 'Begin' })).toBeEnabled())
  const languages = screen.getByRole('combobox', { name: 'App language' })
  // Each by its own name: whoever cannot read this one finds theirs.
  expect([...languages.querySelectorAll('option')].map(option => option.textContent)).toContain('العربية')
  fireEvent.change(languages, { target: { value: 'french' } })
  await press('Commencer')
  expect(screen.getByText('Une nuit, les gens ont cessé de se comprendre.')).toBeInTheDocument()
})

it('can be skipped faster than the clouds have parted', async () => {
  // The clouds take their time here, as they do on a screen.
  const { animate } = HTMLElement.prototype
  HTMLElement.prototype.animate = (() => ({ finished: new Promise(done => { setTimeout(done, 900) }), cancel() {} })) as never
  try {
    await open()
    await press('Begin')
    expect(document.querySelector('.passage')).toHaveAttribute('data-state', 'opening')
    await press('Skip')
    await until(() => expect(useOnboardingStore.getState().preferences?.onboardingRequired).toBe(false), 5)
  } finally { HTMLElement.prototype.animate = animate }
})

it('says what went wrong when it could not be put behind them, and tries again', async () => {
  await open()
  refused = ['updateLearner']
  await press('Begin')
  await press('Skip')
  expect(await until(() => screen.getByRole('alert'))).toHaveTextContent('No updateLearner today.')
  expect(useOnboardingStore.getState().preferences?.onboardingRequired).toBe(true)
  refused = []
  await press('Try again')
  await until(() => expect(useOnboardingStore.getState().preferences?.onboardingRequired).toBe(false))
})

it('tries the language again, and not something else, when it could not be saved', async () => {
  await open()
  await until(() => expect(screen.getByRole('button', { name: 'Begin' })).toBeEnabled())
  refused = ['updateLearner']
  fireEvent.change(screen.getByRole('combobox', { name: 'App language' }), { target: { value: 'spanish' } })
  expect(await until(() => screen.getByRole('alert'))).toHaveTextContent('No updateLearner today.')
  refused = []
  await press('Try again')
  await until(() => expect(screen.getByRole('button', { name: 'Empezar' })).toBeEnabled())
  expect(useOnboardingStore.getState().preferences).toMatchObject({ interfaceLocale: 'spanish', onboardingRequired: true })
})

it('waits for a world that could not be read, and begins once it can be', async () => {
  refused = ['get_world_catalog']
  await open()
  expect(await until(() => screen.getByRole('alert'))).toHaveTextContent('No get_world_catalog today.')
  expect(screen.getByRole('button', { name: 'Begin' })).toBeDisabled()
  refused = []
  await press('Try again')
  await press('Begin')
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})
